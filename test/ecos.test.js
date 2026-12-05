const os = require('node:os');
const path = require('node:path');
process.env.DB_PATH = path.join(os.tmpdir(), `ecos-test-${process.pid}-${Date.now()}.sqlite`);
process.env.ANTHROPIC_API_KEY = '';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const server = require('../src/server');
const { montarPrompt } = require('../src/providers/llm');

let porta;
function req(metodo, rota, body = null, token = null) {
  return new Promise((resolve, reject) => {
    const payload = body ? JSON.stringify(body) : null;
    const headers = {};
    if (payload) {
      headers['Content-Type'] = 'application/json';
      headers['Content-Length'] = Buffer.byteLength(payload);
    }
    if (token) headers['Authorization'] = `Bearer ${token}`;
    const r = http.request({ hostname: '127.0.0.1', port: porta, path: rota, method: metodo, headers }, res => {
      let data = '';
      res.on('data', c => { data += c; });
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: data ? JSON.parse(data) : null }));
    });
    r.on('error', reject);
    if (payload) r.write(payload);
    r.end();
  });
}
const login = async (email, senha = '123456') => (await req('POST', '/api/auth/login', { email, senha })).body.token;
const AUDIO = Buffer.from('audio-de-teste').toString('base64');

test.before(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  porta = server.address().port;
});
test.after(() => server.close());

test('Fluxo completo: login, planos, voz com consentimento, PIN, conversa e esquecimento', async () => {
  assert.equal((await req('GET', '/api/idosos')).status, 401);
  const token = await login('familia@ecos.com.br');

  const free = await req('POST', '/api/idosos', { nome: 'Seu Geraldo', idade: 82, enteQuerido: 'Dona Lourdes', parentesco: 'Esposa', plano: 'freemium' }, token);
  assert.equal(free.status, 201);
  const id = free.body.id;
  const pin = free.body.codigo_acesso;
  assert.match(pin, /^\d{4}$/);

  const voz = { nomeArquivo: 'voz.mp3', conteudoBase64: AUDIO, consentimentoLgpd: true };
  assert.equal((await req('POST', `/api/idosos/${id}/voz`, voz, token)).status, 403, 'freemium nao clona voz');

  const up = await req('PATCH', `/api/idosos/${id}/plano`, { plano: 'premium' }, token);
  assert.equal(up.body.plano, 'premium');
  assert.equal((await req('PATCH', `/api/idosos/${id}/plano`, { plano: 'b2b' }, token)).status, 400, 'familiar nao assume plano B2B');

  assert.equal((await req('POST', `/api/idosos/${id}/voz`, { ...voz, consentimentoLgpd: false }, token)).status, 400);
  assert.equal((await req('POST', `/api/idosos/${id}/voz`, { nomeArquivo: 'x.mp3', consentimentoLgpd: true }, token)).status, 400, 'exige o conteudo do arquivo');
  const ok = await req('POST', `/api/idosos/${id}/voz`, { ...voz, tipoMidia: 'video' }, token);
  assert.equal(ok.status, 201);

  const acesso = await req('POST', '/api/idoso/acesso', { codigoAcesso: pin });
  assert.equal(acesso.status, 200);
  assert.equal(acesso.body.idoso.vozClonadaAtiva, true);
  const tokenIdoso = acesso.body.token;

  const mem = await req('POST', `/api/idosos/${id}/memorias`, { titulo: 'Viagem para Piranhas', conteudo: 'Passeamos de catamarã pelo Rio São Francisco.' }, token);
  assert.equal(mem.status, 201);

  assert.equal((await req('POST', `/api/idosos/${id}/conversar`, { falaIdoso: 'Cadê a Lourdes?' })).status, 401, 'conversa exige token do idoso');
  const conversa = await req('POST', `/api/idosos/${id}/conversar`, { falaIdoso: 'Cadê a Lourdes? Estou com saudade.' }, tokenIdoso);
  assert.equal(conversa.status, 200);
  assert.equal(conversa.body.vozClonadaAtiva, true);
  assert.equal(conversa.body.emocaoDetectada, 'desorientacao');
  assert.ok(conversa.body.textoResposta.includes('Viagem para Piranhas'));

  const sessoes = await req('GET', `/api/idosos/${id}/sessoes`, null, token);
  assert.equal(sessoes.body.length, 1);

  assert.equal((await req('DELETE', `/api/idosos/${id}/esquecimento`, null, token)).status, 200);
  assert.equal((await req('GET', `/api/idosos/${id}/memorias`, null, token)).status, 404);
});

test('Isolamento: outro usuario nao acessa nem apaga dados alheios', async () => {
  const dono = await login('familia@ecos.com.br');
  const outro = await req('POST', '/api/auth/cadastro', { nome: 'Intruso', email: 'intruso@teste.com', senha: 'segredo1' });
  assert.equal(outro.status, 201);
  const tk = outro.body.token;

  // Dona Helena (id 1) pertence a familia@ecos.com.br
  for (const [m, rota] of [
    ['GET', '/api/idosos/1/memorias'], ['GET', '/api/idosos/1/sessoes'], ['GET', '/api/idosos/1/parentes'],
    ['DELETE', '/api/idosos/1/memorias/1'], ['DELETE', '/api/idosos/1/esquecimento'], ['PATCH', '/api/idosos/1/plano']
  ]) {
    const r = await req(m, rota, m === 'PATCH' ? { plano: 'freemium' } : null, tk);
    assert.equal(r.status, 404, `${m} ${rota} deveria ser negado`);
  }
  assert.equal((await req('GET', '/api/idosos/1/memorias', null, dono)).status, 200, 'dono continua com acesso');

  // token de um idoso nao conversa em nome de outro
  const t2 = (await req('POST', '/api/idoso/acesso', { codigoAcesso: '3040' })).body.token;
  assert.equal((await req('POST', '/api/idosos/1/conversar', { falaIdoso: 'oi' }, t2)).status, 403);
});

test('Regras do plano gratuito, B2B e arvore familiar', async () => {
  const token = await login('familia@ecos.com.br');
  const r = await req('POST', '/api/idosos', { nome: 'Dona Lia', idade: 70, enteQuerido: 'Seu Zé', parentesco: 'Esposo', plano: 'freemium' }, token);
  const id = r.body.id;
  for (let i = 1; i <= 5; i++) {
    assert.equal((await req('POST', `/api/idosos/${id}/memorias`, { titulo: `M${i}`, conteudo: 'texto' }, token)).status, 201);
  }
  assert.equal((await req('POST', `/api/idosos/${id}/memorias`, { titulo: 'M6', conteudo: 'texto' }, token)).status, 403);

  assert.equal((await req('POST', '/api/idosos', { nome: 'X', idade: 20, enteQuerido: 'Y', parentesco: 'Z' }, token)).status, 400, 'idade fora de 50-120');

  const p = await req('POST', `/api/idosos/${id}/parentes`, { nome: 'Carla', parentesco: 'Filha' }, token);
  assert.equal(p.status, 201);
  assert.equal((await req('GET', `/api/idosos/${id}/parentes`, null, token)).body.length, 1);
  assert.equal((await req('DELETE', `/api/idosos/${id}/parentes/${p.body.id}`, null, token)).status, 200);

  // limite mensal de minutos (15 min = 900 s de fala sintetizada)
  const db = require('../src/db');
  db.prepare("INSERT INTO sessoes_voz (idoso_id, fala_idoso, resposta_ia, duracao_segundos) VALUES (?, 'a', 'b', 900)").run(id);
  const tkIdoso = (await req('POST', '/api/idoso/acesso', { codigoAcesso: r.body.codigo_acesso })).body.token;
  const bloqueio = await req('POST', `/api/idosos/${id}/conversar`, { falaIdoso: 'oi' }, tkIdoso);
  assert.equal(bloqueio.status, 403);

  // B2B: plano fixo e limite de 15 residentes
  const b2b = await login('clinica@ecos.com.br');
  const novo = await req('POST', '/api/idosos', { nome: 'Residente 2', idade: 80, enteQuerido: 'A', parentesco: 'B', plano: 'premium' }, b2b);
  assert.equal(novo.body.plano, 'b2b');
  for (let i = 3; i <= 15; i++) await req('POST', '/api/idosos', { nome: `Residente ${i}`, idade: 80, enteQuerido: 'A', parentesco: 'B' }, b2b);
  assert.equal((await req('POST', '/api/idosos', { nome: 'Residente 16', idade: 80, enteQuerido: 'A', parentesco: 'B' }, b2b)).status, 403);
});

test('Seguranca: senha com salt, criptografia GCM, prompt dinamico e cabecalhos', async () => {
  const db = require('../src/db');
  const { criptografar, descriptografar } = require('../src/cripto');
  assert.ok(db.prepare("SELECT senha_hash FROM familiares WHERE email='intruso@teste.com'").get().senha_hash.startsWith('scrypt$'));
  const c = criptografar('segredo afetivo');
  assert.ok(c.startsWith('v2:'));
  assert.equal(descriptografar(c), 'segredo afetivo');
  assert.throws(() => descriptografar(c.slice(0, -2) + '00'), 'adulteracao deve ser detectada');

  const { system, usuario } = montarPrompt({
    nomeIdoso: 'Helena', enteQuerido: 'Antônio', parentesco: 'Esposo', falaIdoso: 'cadê ele?', emocao: 'desorientacao',
    memorias: [{ titulo: 'Rosas', conteudo: 'regador azul' }], parentes: [{ nome: 'Carla', parentesco: 'Filha', falecido: false }], historico: []
  });
  assert.match(system, /Antônio/);
  assert.match(usuario, /Rosas/);
  assert.match(usuario, /Carla/);

  const estatico = await new Promise(r => http.get({ port: porta, host: '127.0.0.1', path: '/../src/config.js' }, res => r(res.statusCode)));
  assert.ok([403, 404].includes(estatico));
  const inicio = await new Promise(r => http.get({ port: porta, host: '127.0.0.1', path: '/' }, res => r(res.headers)));
  assert.ok(inicio['content-security-policy']);
});

test('Forca bruta: login e PIN sao bloqueados apos 5 falhas (429)', async () => {
  for (let i = 0; i < 5; i++) await req('POST', '/api/auth/login', { email: 'familia@ecos.com.br', senha: 'errada' });
  const l = await req('POST', '/api/auth/login', { email: 'familia@ecos.com.br', senha: '123456' });
  assert.equal(l.status, 429);
  assert.ok(l.headers['retry-after']);

  for (let i = 0; i < 5; i++) await req('POST', '/api/idoso/acesso', { codigoAcesso: '0000' });
  assert.equal((await req('POST', '/api/idoso/acesso', { codigoAcesso: '1020' })).status, 429);
});

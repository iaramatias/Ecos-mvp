// Testes usam um banco temporario e uma chave de cripto propria, nunca os dados do projeto.
const os = require('node:os');
const fs = require('node:fs');
const path = require('node:path');
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

const DIR_TESTE = fs.mkdtempSync(path.join(os.tmpdir(), 'ecos-test-'));
process.env.DB_PATH = path.join(DIR_TESTE, 'teste.sqlite');
process.env.CRYPTO_SECRET = 'segredo-somente-para-testes';
process.env.TENTATIVAS_PIN_MAX = '3';
process.env.TENTATIVAS_LOGIN_MAX = '50';

const server = require('../src/server');
const { criptografar, descriptografar } = require('../src/cripto');
const { hashSenha, verificarSenha, precisaMigrar } = require('../src/senha');
const db = require('../src/db');
const { limparTudo } = require('../src/seguranca');

let porta;

function req(metodo, rota, corpo = null, token = null) {
  return new Promise((resolve, reject) => {
    const payload = corpo ? JSON.stringify(corpo) : null;
    const headers = {};
    if (payload) {
      headers['Content-Type'] = 'application/json';
      headers['Content-Length'] = Buffer.byteLength(payload);
    }
    if (token) headers['Authorization'] = `Bearer ${token}`;
    const r = http.request({ hostname: '127.0.0.1', port: porta, path: rota, method: metodo, headers }, res => {
      let data = '';
      res.on('data', c => { data += c; });
      res.on('end', () => {
        let body = null;
        try { body = data ? JSON.parse(data) : null; } catch { body = data; }
        resolve({ status: res.statusCode, body, headers: res.headers });
      });
    });
    r.on('error', reject);
    if (payload) r.write(payload);
    r.end();
  });
}

async function loginFamilia(email, senha = '123456') {
  const r = await req('POST', '/api/auth/login', { email, senha });
  assert.equal(r.status, 200, 'login deve funcionar');
  return r.body.token;
}

before(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  porta = server.address().port;
});

after(() => {
  server.close();
  fs.rmSync(DIR_TESTE, { recursive: true, force: true });
});

describe('Criptografia e senhas', () => {
  it('AES-GCM: ida e volta preserva o texto', () => {
    const c = criptografar('Lembrança com acentuação: saudade ♥');
    assert.ok(c.startsWith('v2:'));
    assert.equal(descriptografar(c), 'Lembrança com acentuação: saudade ♥');
  });

  it('AES-GCM: texto adulterado nao e devolvido', () => {
    const partes = criptografar('dado sensivel').split(':');
    partes[3] = partes[3].replace(/^./, c => (c === 'a' ? 'b' : 'a'));
    assert.equal(descriptografar(partes.join(':')), '[conteudo indisponivel]');
  });

  it('scrypt: verifica senha correta e rejeita errada', () => {
    const h = hashSenha('senha-forte-2026');
    assert.ok(h.startsWith('scrypt$'));
    assert.equal(verificarSenha('senha-forte-2026', h), true);
    assert.equal(verificarSenha('outra', h), false);
    assert.equal(precisaMigrar(h), false);
  });

  it('hash legado SHA-256 ainda valida e pede migracao', () => {
    const legado = require('node:crypto').createHash('sha256').update('123456').digest('hex');
    assert.equal(verificarSenha('123456', legado), true);
    assert.equal(precisaMigrar(legado), true);
  });
});

describe('Autenticacao e cadastro', () => {
  it('rotas da familia exigem token', async () => {
    const r = await req('GET', '/api/idosos');
    assert.equal(r.status, 401);
  });

  it('login com senha errada retorna 401', async () => {
    const r = await req('POST', '/api/auth/login', { email: 'familia@ecos.com.br', senha: 'errada' });
    assert.equal(r.status, 401);
  });

  it('senha legada e migrada para scrypt no login', async () => {
    const legado = require('node:crypto').createHash('sha256').update('legado123').digest('hex');
    db.prepare('INSERT INTO familiares (nome, email, senha_hash, perfil) VALUES (?, ?, ?, ?)')
      .run('Conta Legada', 'legado@ecos.com.br', legado, 'familiar');
    await loginFamilia('legado@ecos.com.br', 'legado123');
    const row = db.prepare('SELECT senha_hash FROM familiares WHERE email = ?').get('legado@ecos.com.br');
    assert.ok(row.senha_hash.startsWith('scrypt$'));
  });

  it('autocadastro nao aceita perfil B2B', async () => {
    const r = await req('POST', '/api/auth/cadastro', {
      nome: 'Tentativa', email: 'b2b-falso@teste.com', senha: 'senha12345', perfil: 'cuidador_b2b'
    });
    assert.equal(r.status, 201);
    assert.equal(r.body.usuario.perfil, 'familiar');
  });

  it('senha com menos de 8 caracteres e recusada no cadastro', async () => {
    const r = await req('POST', '/api/auth/cadastro', { nome: 'X', email: 'curta@teste.com', senha: '1234567' });
    assert.equal(r.status, 400);
  });

  it('cabecalhos de seguranca estao presentes', async () => {
    const r = await req('GET', '/api/health');
    assert.equal(r.headers['x-content-type-options'], 'nosniff');
    assert.match(r.headers['content-security-policy'], /default-src 'self'/);
  });
});

describe('Autorizacao por recurso (LGPD)', () => {
  let tokenA;
  let tokenB;
  let idosoA;
  let memoriaA;

  before(async () => {
    tokenA = await loginFamilia('familia@ecos.com.br');
    const b = await req('POST', '/api/auth/cadastro', { nome: 'Outra Familia', email: 'outra@teste.com', senha: 'senha12345' });
    tokenB = b.body.token;
    idosoA = 1; // Dona Helena, da conta A
    const m = await req('POST', `/api/idosos/${idosoA}/memorias`, { titulo: 'Teste de dono', conteudo: 'Conteudo privado da conta A' }, tokenA);
    memoriaA = m.body.id;
  });

  it('outra familia nao lista memorias de idoso alheio', async () => {
    const r = await req('GET', `/api/idosos/${idosoA}/memorias`, null, tokenB);
    assert.equal(r.status, 404);
  });

  it('outra familia nao le sessoes de idoso alheio', async () => {
    const r = await req('GET', `/api/idosos/${idosoA}/sessoes`, null, tokenB);
    assert.equal(r.status, 404);
  });

  it('outra familia nao cria nem apaga memoria de idoso alheio', async () => {
    const criar = await req('POST', `/api/idosos/${idosoA}/memorias`, { titulo: 'x', conteudo: 'y' }, tokenB);
    assert.equal(criar.status, 404);
    const apagar = await req('DELETE', `/api/idosos/${idosoA}/memorias/${memoriaA}`, null, tokenB);
    assert.equal(apagar.status, 404);
  });

  it('outra familia nao envia amostra de voz nem altera plano de idoso alheio', async () => {
    const voz = await req('POST', `/api/idosos/${idosoA}/voz`, { nomeArquivo: 'a.mp3', consentimentoLgpd: true, conteudoBase64: 'AAAA' }, tokenB);
    assert.equal(voz.status, 404);
    const plano = await req('PATCH', `/api/idosos/${idosoA}/plano`, { plano: 'freemium' }, tokenB);
    assert.equal(plano.status, 404);
  });

  it('outra familia nao apaga dados de idoso alheio pelo esquecimento', async () => {
    const r = await req('DELETE', `/api/idosos/${idosoA}/esquecimento`, null, tokenB);
    assert.equal(r.status, 404);
    const ainda = db.prepare('SELECT id FROM idosos WHERE id = ?').get(idosoA);
    assert.ok(ainda, 'o idoso deve continuar existindo');
  });

  it('dono consegue ler as proprias memorias com conteudo decifrado', async () => {
    const r = await req('GET', `/api/idosos/${idosoA}/memorias`, null, tokenA);
    assert.equal(r.status, 200);
    const mem = r.body.find(m => m.id === memoriaA);
    assert.equal(mem.conteudo, 'Conteudo privado da conta A');
  });

  it('plano invalido e recusado', async () => {
    const r = await req('PATCH', `/api/idosos/${idosoA}/plano`, { plano: 'vip' }, tokenA);
    assert.equal(r.status, 400);
  });

  it('idade fora da faixa e recusada', async () => {
    const r = await req('POST', '/api/idosos', { nome: 'Teste', idade: 10, enteQuerido: 'Ente', parentesco: 'Filho' }, tokenA);
    assert.equal(r.status, 400);
  });
});

describe('Acesso do idoso por PIN e token de sessao', () => {
  let tokenFamilia;
  let idosoFree;
  let pinFree;

  before(async () => {
    tokenFamilia = await loginFamilia('familia@ecos.com.br');
    const r = await req('POST', '/api/idosos', {
      nome: 'Seu Geraldo', idade: 82, enteQuerido: 'Dona Lourdes', parentesco: 'Esposa', plano: 'freemium'
    }, tokenFamilia);
    idosoFree = r.body.id;
    pinFree = r.body.codigo_acesso;
  });

  it('PIN correto devolve token de idoso', async () => {
    const r = await req('POST', '/api/idoso/acesso', { codigoAcesso: pinFree });
    assert.equal(r.status, 200);
    assert.ok(r.body.token);
    assert.equal(r.body.idoso.nome, 'Seu Geraldo');
    assert.equal(r.body.idoso.vozClonadaAtiva, false);
  });

  it('conversa sem token e recusada', async () => {
    const r = await req('POST', `/api/idosos/${idosoFree}/conversar`, { falaIdoso: 'Oi' });
    assert.equal(r.status, 401);
  });

  it('token de idoso nao serve para rotas da familia', async () => {
    const pin = await req('POST', '/api/idoso/acesso', { codigoAcesso: pinFree });
    const r = await req('GET', '/api/idosos', null, pin.body.token);
    assert.equal(r.status, 401);
  });

  it('idoso so conversa com o proprio perfil', async () => {
    const pin = await req('POST', '/api/idoso/acesso', { codigoAcesso: pinFree });
    const outro = await req('POST', `/api/idosos/1/conversar`, { falaIdoso: 'Oi' }, pin.body.token);
    assert.equal(outro.status, 401);
    const proprio = await req('POST', `/api/idosos/${idosoFree}/conversar`, { falaIdoso: 'Cadê a Lourdes?' }, pin.body.token);
    assert.equal(proprio.status, 200);
    assert.equal(proprio.body.modoSimulado, true);
    assert.equal(proprio.body.vozClonadaAtiva, false);
  });

  it('PIN com formato invalido e recusado sem consultar o banco', async () => {
    const r = await req('POST', '/api/idoso/acesso', { codigoAcesso: "' OR 1=1" });
    assert.equal(r.status, 404);
  });

  it('apos tentativas erradas, o acesso por PIN e bloqueado (429)', async () => {
    for (let i = 0; i < 3; i++) {
      await req('POST', '/api/idoso/acesso', { codigoAcesso: '0000' });
    }
    const r = await req('POST', '/api/idoso/acesso', { codigoAcesso: pinFree });
    assert.equal(r.status, 429);
  });
});

describe('Regras de plano, voz e LGPD', () => {
  let tokenFamilia;
  let idosoFree;
  let idosoPremium;

  before(async () => {
    limparTudo(); // o teste de bloqueio por PIN deixa o IP de teste bloqueado
    tokenFamilia = await loginFamilia('familia@ecos.com.br');
    const f = await req('POST', '/api/idosos', { nome: 'Free', idade: 70, enteQuerido: 'Ente', parentesco: 'Pai', plano: 'freemium' }, tokenFamilia);
    idosoFree = f.body.id;
    const p = await req('POST', '/api/idosos', { nome: 'Premium', idade: 70, enteQuerido: 'Ente', parentesco: 'Pai', plano: 'premium' }, tokenFamilia);
    idosoPremium = p.body.id;
  });

  it('plano freemium nao aceita clonagem de voz', async () => {
    const r = await req('POST', `/api/idosos/${idosoFree}/voz`, {
      nomeArquivo: 'voz.mp3', consentimentoLgpd: true, conteudoBase64: 'AAAA'
    }, tokenFamilia);
    assert.equal(r.status, 403);
  });

  it('amostra sem consentimento explicito e recusada', async () => {
    const r = await req('POST', `/api/idosos/${idosoPremium}/voz`, {
      nomeArquivo: 'voz.mp3', consentimentoLgpd: 'sim', conteudoBase64: 'AAAA'
    }, tokenFamilia);
    assert.equal(r.status, 400);
  });

  it('amostra sem conteudo e recusada', async () => {
    const r = await req('POST', `/api/idosos/${idosoPremium}/voz`, {
      nomeArquivo: 'voz.mp3', consentimentoLgpd: true
    }, tokenFamilia);
    assert.equal(r.status, 400);
  });

  it('amostra valida e armazenada cifrada, com registro de consentimento', async () => {
    const conteudo = Buffer.from('audio-de-teste').toString('base64');
    const r = await req('POST', `/api/idosos/${idosoPremium}/voz`, {
      nomeArquivo: 'voz.mp3', consentimentoLgpd: true, conteudoBase64: conteudo
    }, tokenFamilia);
    assert.equal(r.status, 201);
    assert.equal(r.body.statusModelo, 'amostra_recebida');
    assert.equal(r.body.conteudoBase64, undefined);
    const linha = db.prepare('SELECT dados_cripto, consentido_por, consentimento_versao, consentido_em FROM amostras_voz WHERE id = ?').get(r.body.id);
    assert.equal(descriptografar(linha.dados_cripto), conteudo);
    assert.ok(linha.consentido_em);
    assert.ok(linha.consentimento_versao);
    assert.ok(linha.consentido_por);
  });

  it('amostra com voz clonada ainda nao aparece como ativa (sem provedor)', async () => {
    const r = await req('GET', '/api/idosos', null, tokenFamilia);
    const p = r.body.find(i => i.id === idosoPremium);
    assert.ok(p.perfilVocal);
    const pin = await req('POST', '/api/idoso/acesso', { codigoAcesso: p.codigo_acesso });
    assert.equal(pin.body.idoso.vozClonadaAtiva, false);
  });

  it('limite de memorias do plano gratuito (5) e aplicado', async () => {
    for (let i = 0; i < 5; i++) {
      const r = await req('POST', `/api/idosos/${idosoFree}/memorias`, { titulo: `M${i}`, conteudo: 'conteudo' }, tokenFamilia);
      assert.equal(r.status, 201);
    }
    const sexta = await req('POST', `/api/idosos/${idosoFree}/memorias`, { titulo: 'M6', conteudo: 'conteudo' }, tokenFamilia);
    assert.equal(sexta.status, 403);
  });

  it('limite de minutos do plano gratuito bloqueia a conversa', async () => {
    db.prepare('UPDATE idosos SET minutos_usados = 15 WHERE id = ?').run(idosoFree);
    const pin = await req('POST', '/api/idoso/acesso', { codigoAcesso: (await req('GET', '/api/idosos', null, tokenFamilia)).body.find(i => i.id === idosoFree).codigo_acesso });
    const r = await req('POST', `/api/idosos/${idosoFree}/conversar`, { falaIdoso: 'Oi' }, pin.body.token);
    assert.equal(r.status, 403);
  });

  it('conversa registra minutos reais e cria historico', async () => {
    db.prepare('UPDATE idosos SET minutos_usados = 0 WHERE id = ?').run(idosoPremium);
    const pin = await req('POST', '/api/idoso/acesso', { codigoAcesso: (await req('GET', '/api/idosos', null, tokenFamilia)).body.find(i => i.id === idosoPremium).codigo_acesso });
    const r = await req('POST', `/api/idosos/${idosoPremium}/conversar`, { falaIdoso: 'Estou com saudade' }, pin.body.token);
    assert.equal(r.status, 200);
    const idoso = db.prepare('SELECT minutos_usados FROM idosos WHERE id = ?').get(idosoPremium);
    assert.ok(idoso.minutos_usados > 0 && idoso.minutos_usados < 1, 'deve registrar fracao de minuto');
    const sessoes = await req('GET', `/api/idosos/${idosoPremium}/sessoes`, null, tokenFamilia);
    assert.ok(sessoes.body.length >= 1);
  });

  it('direito ao esquecimento apaga tudo do dono', async () => {
    const r = await req('DELETE', `/api/idosos/${idosoPremium}/esquecimento`, null, tokenFamilia);
    assert.equal(r.status, 200);
    const restante = db.prepare('SELECT COUNT(*) AS n FROM amostras_voz WHERE idoso_id = ?').get(idosoPremium).n;
    assert.equal(restante, 0);
    const again = await req('DELETE', `/api/idosos/${idosoPremium}/esquecimento`, null, tokenFamilia);
    assert.equal(again.status, 404);
  });
});

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const server = require('../src/server');

function requisicao(porta, metodo, rota, body = null, token = null) {
  return new Promise((resolve, reject) => {
    const payload = body ? JSON.stringify(body) : null;
    const headers = {};
    if (payload) {
      headers['Content-Type'] = 'application/json';
      headers['Content-Length'] = Buffer.byteLength(payload);
    }
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }
    const req = http.request({
      hostname: '127.0.0.1',
      port: porta,
      path: rota,
      method: metodo,
      headers
    }, res => {
      let data = '';
      res.on('data', chunk => { data += chunk; });
      res.on('end', () => {
        resolve({
          status: res.statusCode,
          body: data ? JSON.parse(data) : null
        });
      });
    });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

test('Fluxo completo ECOs: autenticacao, limites Freemium/Premium, PIN idoso, LGPD e esquecimento', async (t) => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const porta = server.address().port;

  t.after(() => server.close());

  const semAuth = await requisicao(porta, 'GET', '/api/idosos');
  assert.equal(semAuth.status, 401);

  const login = await requisicao(porta, 'POST', '/api/auth/login', {
    email: 'familia@ecos.com.br',
    senha: '123456'
  });
  assert.equal(login.status, 200);
  const token = login.body.token;
  assert.ok(token);

  const novoIdosoFree = await requisicao(porta, 'POST', '/api/idosos', {
    nome: 'Seu Geraldo',
    idade: 82,
    enteQuerido: 'Dona Lourdes',
    parentesco: 'Esposa',
    plano: 'freemium'
  }, token);
  assert.equal(novoIdosoFree.status, 201);
  const idosoId = novoIdosoFree.body.id;
  const pin = novoIdosoFree.body.codigo_acesso;
  assert.equal(pin.length, 4);

  const vozBloqueadaFree = await requisicao(porta, 'POST', `/api/idosos/${idosoId}/voz`, {
    nomeArquivo: 'voz_lourdes.mp3',
    consentimentoLgpd: true
  }, token);
  assert.equal(vozBloqueadaFree.status, 403);

  const upgrade = await requisicao(porta, 'PATCH', `/api/idosos/${idosoId}/plano`, {
    plano: 'premium'
  }, token);
  assert.equal(upgrade.status, 200);
  assert.equal(upgrade.body.plano, 'premium');

  const vozSemConsentimento = await requisicao(porta, 'POST', `/api/idosos/${idosoId}/voz`, {
    nomeArquivo: 'voz_lourdes.mp3',
    consentimentoLgpd: false
  }, token);
  assert.equal(vozSemConsentimento.status, 400);

  const vozComConsentimento = await requisicao(porta, 'POST', `/api/idosos/${idosoId}/voz`, {
    nomeArquivo: 'video_lourdes.mp4',
    tipoMidia: 'video',
    consentimentoLgpd: true
  }, token);
  assert.equal(vozComConsentimento.status, 201);

  const acessoIdoso = await requisicao(porta, 'POST', '/api/idoso/acesso', {
    codigoAcesso: pin
  });
  assert.equal(acessoIdoso.status, 200);
  assert.equal(acessoIdoso.body.idoso.nome, 'Seu Geraldo');
  assert.equal(acessoIdoso.body.idoso.vozClonadaAtiva, true);

  const memoria = await requisicao(porta, 'POST', `/api/idosos/${idosoId}/memorias`, {
    titulo: 'Viagem para Piranhas',
    conteudo: 'Passeamos de catamarã pelo Rio São Francisco e sorrimos muito juntos.'
  }, token);
  assert.equal(memoria.status, 201);

  const conversa = await requisicao(porta, 'POST', `/api/idosos/${idosoId}/conversar`, {
    falaIdoso: 'Cadê a Lourdes? Estou com muita saudade dela.'
  });
  assert.equal(conversa.status, 200);
  assert.equal(conversa.body.vozClonadaAtiva, true);
  assert.ok(conversa.body.textoResposta.includes('Viagem para Piranhas'));

  const esquecimento = await requisicao(porta, 'DELETE', `/api/idosos/${idosoId}/esquecimento`, null, token);
  assert.equal(esquecimento.status, 200);
});

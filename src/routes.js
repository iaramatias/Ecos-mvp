const { rota } = require('./router');
const auth = require('./controllers/auth');
const idosos = require('./controllers/idosos');
const memorias = require('./controllers/memorias');
const voz = require('./controllers/voz');

const F = { auth: 'familia' };
const DONO = { auth: 'familia', dono: 'id' };

rota('GET', '/api/health', null, () => [200, { status: 'online', sistema: 'ECOs MVP', versao: '3.1.0' }]);

rota('POST', '/api/auth/login', null, auth.login);
rota('POST', '/api/auth/cadastro', null, auth.cadastro);
rota('GET', '/api/auth/me', null, auth.me);
rota('POST', '/api/auth/logout', null, auth.logout);
rota('POST', '/api/idoso/acesso', null, auth.acessoIdoso);

rota('GET', '/api/idosos', F, idosos.listar);
rota('POST', '/api/idosos', F, idosos.criar);
rota('PATCH', '/api/idosos/:id', DONO, idosos.atualizar);
rota('PATCH', '/api/idosos/:id/plano', DONO, idosos.alterarPlano);
rota('DELETE', '/api/idosos/:id/esquecimento', DONO, idosos.esquecimento);

rota('GET', '/api/idosos/:id/memorias', DONO, memorias.listar);
rota('POST', '/api/idosos/:id/memorias', DONO, memorias.criar);
rota('DELETE', '/api/idosos/:id/memorias/:mid', DONO, memorias.remover);

rota('GET', '/api/idosos/:id/parentes', DONO, memorias.listarParentes);
rota('POST', '/api/idosos/:id/parentes', DONO, memorias.criarParente);
rota('DELETE', '/api/idosos/:id/parentes/:pid', DONO, memorias.removerParente);

rota('POST', '/api/idosos/:id/voz', DONO, voz.enviarAmostra);
rota('GET', '/api/idosos/:id/sessoes', DONO, voz.sessoes);
rota('POST', '/api/idosos/:id/conversar', { auth: 'idoso' }, voz.conversar);

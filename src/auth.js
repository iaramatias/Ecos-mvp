const crypto = require('crypto');
const { SESSAO_FAMILIAR_MS, SESSAO_IDOSO_MS } = require('./config');

const sessoes = new Map();

function criarSessao(dados, duracaoMs) {
  const token = crypto.randomBytes(32).toString('hex');
  sessoes.set(token, { ...dados, expiraEm: Date.now() + duracaoMs });
  return token;
}

// Familiar: id = familiares.id. Idoso: id = null e idosoId = idosos.id.
function gerarToken(usuario) {
  return criarSessao({
    id: usuario.id,
    nome: usuario.nome,
    email: usuario.email,
    perfil: usuario.perfil || 'familiar'
  }, SESSAO_FAMILIAR_MS);
}

function gerarTokenIdoso(idoso) {
  return criarSessao({ id: null, idosoId: idoso.id, nome: idoso.nome, perfil: 'idoso' }, SESSAO_IDOSO_MS);
}

function extrairToken(req) {
  const authHeader = req.headers['authorization'] || '';
  return authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
}

function validarToken(req) {
  const token = extrairToken(req);
  if (!token || !sessoes.has(token)) return null;
  const sessao = sessoes.get(token);
  if (Date.now() > sessao.expiraEm) {
    sessoes.delete(token);
    return null;
  }
  return sessao;
}

function encerrarToken(req) {
  const token = extrairToken(req);
  if (token) sessoes.delete(token);
}

module.exports = { gerarToken, gerarTokenIdoso, validarToken, encerrarToken };

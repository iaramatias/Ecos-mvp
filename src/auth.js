const crypto = require('crypto');
const { TTL_SESSAO_FAMILIA_MS, TTL_SESSAO_IDOSO_MS } = require('./config');

const sessoes = new Map();

function criar(dados, ttl) {
  const token = crypto.randomBytes(32).toString('hex');
  sessoes.set(token, { ...dados, expiraEm: Date.now() + ttl });
  return token;
}

function extrairToken(req) {
  const h = req.headers['authorization'] || '';
  return h.startsWith('Bearer ') ? h.slice(7) : null;
}

function lerSessao(req) {
  const token = extrairToken(req);
  if (!token) return null;
  const s = sessoes.get(token);
  if (!s) return null;
  if (s.expiraEm < Date.now()) {
    sessoes.delete(token);
    return null;
  }
  return s;
}

// Sessao do painel (familiar ou cuidador B2B)
function gerarToken(usuario) {
  return criar({
    tipo: 'familia',
    id: usuario.id,
    nome: usuario.nome,
    email: usuario.email,
    perfil: usuario.perfil || 'familiar'
  }, TTL_SESSAO_FAMILIA_MS);
}

function validarToken(req) {
  const s = lerSessao(req);
  return s && s.tipo === 'familia' ? s : null;
}

// Sessao do aplicativo do idoso (emitida apos validar o PIN; vale apenas para aquele idoso)
function gerarTokenIdoso(idoso) {
  return criar({ tipo: 'idoso', idosoId: idoso.id }, TTL_SESSAO_IDOSO_MS);
}

function validarTokenIdoso(req) {
  const s = lerSessao(req);
  return s && s.tipo === 'idoso' ? s : null;
}

function encerrarToken(req) {
  const token = extrairToken(req);
  if (token) sessoes.delete(token);
}

// Remove sessoes expiradas periodicamente (nao impede o processo de encerrar).
setInterval(() => {
  const agora = Date.now();
  for (const [t, s] of sessoes) if (s.expiraEm < agora) sessoes.delete(t);
}, 10 * 60 * 1000).unref();

module.exports = { gerarToken, validarToken, gerarTokenIdoso, validarTokenIdoso, encerrarToken };

const crypto = require('crypto');

const sessoes = new Map();

function gerarToken(usuario) {
  const token = crypto.randomBytes(24).toString('hex');
  sessoes.set(token, {
    id: usuario.id,
    nome: usuario.nome,
    email: usuario.email,
    perfil: usuario.perfil || 'familiar',
    criadoEm: Date.now()
  });
  return token;
}

function validarToken(req) {
  const authHeader = req.headers['authorization'] || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
  if (!token || !sessoes.has(token)) {
    return null;
  }
  return sessoes.get(token);
}

function encerrarToken(req) {
  const authHeader = req.headers['authorization'] || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
  if (token) {
    sessoes.delete(token);
  }
}

module.exports = { gerarToken, validarToken, encerrarToken };

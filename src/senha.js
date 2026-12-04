const crypto = require('crypto');

function hashSenha(senha) {
  const sal = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(senha), sal, 64).toString('hex');
  return `scrypt$${sal}$${hash}`;
}

function verificarSenha(senha, armazenado) {
  if (!armazenado) return false;
  if (armazenado.startsWith('scrypt$')) {
    const [, sal, hashEsperado] = armazenado.split('$');
    const calculado = crypto.scryptSync(String(senha), sal, 64);
    const esperado = Buffer.from(hashEsperado, 'hex');
    return esperado.length === calculado.length && crypto.timingSafeEqual(calculado, esperado);
  }
  // Hash legado (SHA-256 sem sal). Aceito apenas para migrar a conta no proximo login.
  const legado = Buffer.from(crypto.createHash('sha256').update(String(senha)).digest('hex'));
  const armazenadoBuf = Buffer.from(armazenado);
  return legado.length === armazenadoBuf.length && crypto.timingSafeEqual(legado, armazenadoBuf);
}

function precisaMigrar(armazenado) {
  return !String(armazenado || '').startsWith('scrypt$');
}

module.exports = { hashSenha, verificarSenha, precisaMigrar };

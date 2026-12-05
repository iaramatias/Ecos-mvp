const crypto = require('crypto');

// Formato: scrypt$<salt hex>$<hash hex>. Hashes antigos (SHA-256 puro) ainda sao
// aceitos no login e migrados automaticamente para scrypt.
function hashSenha(senha) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(String(senha), salt, 64);
  return `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`;
}

function iguais(a, b) {
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function verificarSenha(senha, armazenado) {
  if (!armazenado) return false;
  if (armazenado.startsWith('scrypt$')) {
    const [, saltHex, hashHex] = armazenado.split('$');
    const calculado = crypto.scryptSync(String(senha), Buffer.from(saltHex, 'hex'), 64);
    return iguais(calculado, Buffer.from(hashHex, 'hex'));
  }
  const legado = crypto.createHash('sha256').update(String(senha)).digest();
  return iguais(legado, Buffer.from(armazenado, 'hex'));
}

function precisaMigrar(armazenado) {
  return !String(armazenado).startsWith('scrypt$');
}

module.exports = { hashSenha, verificarSenha, precisaMigrar };

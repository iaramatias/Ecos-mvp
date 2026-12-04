const crypto = require('crypto');
const { CRYPTO_SECRET } = require('./config');

const KEY = crypto.createHash('sha256').update(CRYPTO_SECRET).digest();

function criptografar(texto) {
  if (!texto) return '';
  const iv = crypto.randomBytes(16);
  const cipher = crypto.createCipheriv('aes-256-cbc', KEY, iv);
  let encrypted = cipher.update(String(texto), 'utf8', 'hex');
  encrypted += cipher.final('hex');
  return `${iv.toString('hex')}:${encrypted}`;
}

function descriptografar(hash) {
  if (!hash || !hash.includes(':')) return hash || '';
  const [ivHex, encryptedHex] = hash.split(':');
  const iv = Buffer.from(ivHex, 'hex');
  const decipher = crypto.createDecipheriv('aes-256-cbc', KEY, iv);
  let decrypted = decipher.update(encryptedHex, 'hex', 'utf8');
  decrypted += decipher.final('utf8');
  return decrypted;
}

module.exports = { criptografar, descriptografar };

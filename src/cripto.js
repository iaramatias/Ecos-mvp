const crypto = require('crypto');
const { CRYPTO_SECRET } = require('./config');

const KEY = crypto.createHash('sha256').update(CRYPTO_SECRET).digest();

// AES-256-GCM (confidencialidade + integridade). Formato: v2:<iv>:<tag>:<dados>
function criptografar(texto) {
  if (!texto) return '';
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', KEY, iv);
  const dados = Buffer.concat([cipher.update(String(texto), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v2:${iv.toString('hex')}:${tag.toString('hex')}:${dados.toString('hex')}`;
}

function descriptografar(valor) {
  if (!valor) return '';
  if (valor.startsWith('v2:')) {
    const [, ivHex, tagHex, dadosHex] = valor.split(':');
    const decipher = crypto.createDecipheriv('aes-256-gcm', KEY, Buffer.from(ivHex, 'hex'));
    decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
    return Buffer.concat([decipher.update(Buffer.from(dadosHex, 'hex')), decipher.final()]).toString('utf8');
  }
  // Compatibilidade com registros antigos (AES-256-CBC: <iv>:<dados>)
  if (!valor.includes(':')) return valor;
  const [ivHex, dadosHex] = valor.split(':');
  const decipher = crypto.createDecipheriv('aes-256-cbc', KEY, Buffer.from(ivHex, 'hex'));
  return decipher.update(dadosHex, 'hex', 'utf8') + decipher.final('utf8');
}

module.exports = { criptografar, descriptografar };

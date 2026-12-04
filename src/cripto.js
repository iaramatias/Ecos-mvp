const crypto = require('crypto');
const { CRYPTO_SECRET, CRYPTO_SECRET_LEGADO } = require('./config');

// Chave derivada com scrypt e sal fixo do projeto (a chave real vem do segredo).
const KEY = crypto.scryptSync(CRYPTO_SECRET, 'ecos-lgpd-v2', 32);
const KEY_LEGADO = crypto.createHash('sha256').update(CRYPTO_SECRET_LEGADO).digest();

// Formato atual: v2:<iv>:<tag>:<dados>  (AES-256-GCM, com verificacao de integridade)
function criptografar(texto) {
  if (!texto) return '';
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', KEY, iv);
  const dados = Buffer.concat([cipher.update(String(texto), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return ['v2', iv.toString('hex'), tag.toString('hex'), dados.toString('hex')].join(':');
}

function descriptografar(valor) {
  if (!valor) return '';
  const partes = String(valor).split(':');
  try {
    if (partes[0] === 'v2' && partes.length === 4) {
      const [, ivHex, tagHex, dadosHex] = partes;
      const decipher = crypto.createDecipheriv('aes-256-gcm', KEY, Buffer.from(ivHex, 'hex'));
      decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
      return Buffer.concat([decipher.update(Buffer.from(dadosHex, 'hex')), decipher.final()]).toString('utf8');
    }
    if (partes.length === 2) {
      // Formato legado (AES-256-CBC, sem integridade), mantido so para leitura.
      const [ivHex, dadosHex] = partes;
      const decipher = crypto.createDecipheriv('aes-256-cbc', KEY_LEGADO, Buffer.from(ivHex, 'hex'));
      return decipher.update(dadosHex, 'hex', 'utf8') + decipher.final('utf8');
    }
  } catch {
    // Dado adulterado ou chave errada: nunca devolve conteudo parcial.
  }
  return '[conteudo indisponivel]';
}

module.exports = { criptografar, descriptografar };

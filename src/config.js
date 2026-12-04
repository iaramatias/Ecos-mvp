const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

const DATA_DIR = path.join(__dirname, '..', 'data');

// Em producao, defina CRYPTO_SECRET no ambiente. Sem ela, uma chave aleatoria
// e gerada uma unica vez e guardada em data/.chave-cripto (fora do codigo-fonte).
function obterSegredoCripto() {
  if (process.env.CRYPTO_SECRET) return process.env.CRYPTO_SECRET;
  const arquivo = path.join(DATA_DIR, '.chave-cripto');
  if (fs.existsSync(arquivo)) return fs.readFileSync(arquivo, 'utf8').trim();
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const chave = crypto.randomBytes(32).toString('hex');
  fs.writeFileSync(arquivo, chave, { mode: 0o600 });
  console.warn('[ECOs] CRYPTO_SECRET nao definido. Chave gerada em data/.chave-cripto. Defina CRYPTO_SECRET em producao.');
  return chave;
}

module.exports = {
  PORT: Number(process.env.PORT) || 3000,
  DB_PATH: process.env.DB_PATH || path.join(DATA_DIR, 'ecos.sqlite'),
  CRYPTO_SECRET: obterSegredoCripto(),
  // Chave antiga usada pelas versoes anteriores, so para decifrar dados ja gravados.
  CRYPTO_SECRET_LEGADO: 'ecos-chave-segura-lgpd-2026-sergipe',

  LIMITE_MINUTOS_GRATUITO: 15,
  LIMITE_MEMORIAS_GRATUITO: 5,
  LIMITE_RESIDENTES_B2B: 15,
  VALOR_PLANO_PREMIUM: 39.9,
  VALOR_PLANO_B2B: 590.0,

  MAX_BYTES_AMOSTRA_VOZ: 15 * 1024 * 1024,
  TERMO_LGPD_VERSAO: 'termo-voz-v1.0-2026',

  // Clonagem e sintese reais dependem de um provedor. Enquanto nao houver,
  // o sistema informa que esta em modo simulado.
  PROVEDOR_VOZ: process.env.PROVEDOR_VOZ || 'simulado',

  TENTATIVAS_PIN_MAX: Number(process.env.TENTATIVAS_PIN_MAX) || 5,
  TENTATIVAS_LOGIN_MAX: Number(process.env.TENTATIVAS_LOGIN_MAX) || 10,
  JANELA_TENTATIVAS_MS: Number(process.env.JANELA_TENTATIVAS_MS) || 15 * 60 * 1000,
  SESSAO_FAMILIAR_MS: 12 * 60 * 60 * 1000,
  SESSAO_IDOSO_MS: 4 * 60 * 60 * 1000
};

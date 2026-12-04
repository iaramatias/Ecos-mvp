const path = require('path');

module.exports = {
  PORT: process.env.PORT || 3000,
  DB_PATH: process.env.DB_PATH || path.join(__dirname, '..', 'data', 'ecos.sqlite'),
  CRYPTO_SECRET: process.env.CRYPTO_SECRET || 'ecos-chave-segura-lgpd-2026-sergipe',
  LIMITE_MINUTOS_GRATUITO: 15,
  LIMITE_MEMORIAS_GRATUITO: 5
};

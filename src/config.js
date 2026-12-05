const path = require('path');

const PRODUCAO = process.env.NODE_ENV === 'production';
const SEGREDO_PADRAO = 'ecos-chave-segura-lgpd-2026-sergipe';

if (PRODUCAO && !process.env.CRYPTO_SECRET) {
  throw new Error('CRYPTO_SECRET e obrigatorio em producao (chave de criptografia dos dados sensiveis).');
}
if (!process.env.CRYPTO_SECRET) {
  console.warn('[ECOs] Aviso: usando chave de criptografia padrao de demonstracao. Defina CRYPTO_SECRET fora do ambiente academico.');
}

module.exports = {
  PORT: Number(process.env.PORT) || 3000,
  DB_PATH: process.env.DB_PATH || path.join(__dirname, '..', 'data', 'ecos.sqlite'),
  CRYPTO_SECRET: process.env.CRYPTO_SECRET || SEGREDO_PADRAO,
  // Vazio = somente mesma origem (o painel e o app sao servidos pelo proprio servidor).
  CORS_ORIGIN: process.env.CORS_ORIGIN || '',

  // Regras de negocio dos planos (Documentacao, secoes 4.2 e 4.3)
  LIMITE_MINUTOS_GRATUITO: 15,
  LIMITE_MEMORIAS_GRATUITO: 5,
  LIMITE_RESIDENTES_B2B: 15,
  VALOR_PLANO_PREMIUM: 39.90,
  VALOR_PLANO_B2B: 590.00,

  // Sessoes e protecao contra forca bruta
  TTL_SESSAO_FAMILIA_MS: 8 * 60 * 60 * 1000,
  TTL_SESSAO_IDOSO_MS: 12 * 60 * 60 * 1000,
  TENTATIVAS_MAX: 5,
  JANELA_BLOQUEIO_MS: 15 * 60 * 1000,

  // Upload de amostras de voz (JSON/base64 trafega ~33% maior que o arquivo)
  LIMITE_AMOSTRA_BYTES: 6 * 1024 * 1024,
  LIMITE_CORPO_BYTES: 9 * 1024 * 1024,

  // Integracao com LLM (opcional: sem chave, usa o motor local de regras)
  ANTHROPIC_API_KEY: process.env.ANTHROPIC_API_KEY || '',
  LLM_MODEL: process.env.LLM_MODEL || 'claude-sonnet-5-5',
  LLM_TIMEOUT_MS: Number(process.env.LLM_TIMEOUT_MS) || 15000
};

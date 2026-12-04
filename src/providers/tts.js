const { PROVEDOR_VOZ } = require('../config');

// Sintese real ainda nao implementada. Se um provedor for configurado sem
// implementacao correspondente, a chamada falha em vez de simular silenciosamente.
async function sintetizarVoz({ texto }) {
  if (PROVEDOR_VOZ !== 'simulado') {
    const err = new Error(`Provedor de voz "${PROVEDOR_VOZ}" configurado mas ainda nao implementado.`);
    err.statusCode = 501;
    throw err;
  }
  return {
    simulado: true,
    audioBase64: null,
    formato: null,
    duracaoEstimadaSegundos: Math.max(4, Math.ceil(texto.length / 15)),
    perfilVocalUtilizado: 'voz-do-dispositivo'
  };
}

module.exports = { sintetizarVoz };

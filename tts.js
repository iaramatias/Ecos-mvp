async function sintetizarVoz({ texto, perfilVocalId }) {
  return {
    audioBase64: Buffer.from(`AUDIO_SINTETICO:${perfilVocalId || 'voz-acolhedora-base'}:${texto}`).toString('base64'),
    formato: 'audio/mp3',
    duracaoEstimadaSegundos: Math.max(4, Math.ceil(texto.length / 18)),
    perfilVocalUtilizado: perfilVocalId || 'voz-acolhedora-base'
  };
}

module.exports = { sintetizarVoz };

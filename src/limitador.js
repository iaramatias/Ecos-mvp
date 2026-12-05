const { TENTATIVAS_MAX, JANELA_BLOQUEIO_MS } = require('./config');

// Limita tentativas falhas (login e PIN) para dificultar forca bruta.
function criarLimitador() {
  const falhas = new Map();

  function estado(chave) {
    const e = falhas.get(chave);
    if (e && e.expira < Date.now()) {
      falhas.delete(chave);
      return null;
    }
    return e || null;
  }

  return {
    segundosRestantes(chave) {
      const e = estado(chave);
      if (!e || e.qtd < TENTATIVAS_MAX) return 0;
      return Math.ceil((e.expira - Date.now()) / 1000);
    },
    registrarFalha(chave) {
      const e = estado(chave) || { qtd: 0, expira: Date.now() + JANELA_BLOQUEIO_MS };
      e.qtd += 1;
      falhas.set(chave, e);
    },
    limpar(chave) {
      falhas.delete(chave);
    }
  };
}

module.exports = { criarLimitador };

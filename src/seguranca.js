// Contador simples de tentativas por chave (ex.: IP), em memoria.
const falhas = new Map();

function estaBloqueado(chave, max, janelaMs) {
  const registro = falhas.get(chave);
  if (!registro) return false;
  if (Date.now() - registro.inicio > janelaMs) {
    falhas.delete(chave);
    return false;
  }
  return registro.quantidade >= max;
}

function registrarFalha(chave, janelaMs) {
  const agora = Date.now();
  const registro = falhas.get(chave);
  if (!registro || agora - registro.inicio > janelaMs) {
    falhas.set(chave, { quantidade: 1, inicio: agora });
  } else {
    registro.quantidade += 1;
  }
}

function limparFalhas(chave) {
  falhas.delete(chave);
}

function limparTudo() {
  falhas.clear();
}

module.exports = { estaBloqueado, registrarFalha, limparFalhas, limparTudo };

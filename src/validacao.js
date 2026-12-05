const { HttpErro } = require('./http');

function texto(valor, campo, { min = 1, max = 120 } = {}) {
  const t = String(valor ?? '').trim();
  if (t.length < min) throw new HttpErro(400, `${campo} e obrigatorio.`);
  if (t.length > max) throw new HttpErro(400, `${campo} excede ${max} caracteres.`);
  return t;
}

function inteiro(valor, campo, { min, max }) {
  const n = Number(valor);
  if (!Number.isInteger(n) || n < min || n > max) {
    throw new HttpErro(400, `${campo} deve ser um numero inteiro entre ${min} e ${max}.`);
  }
  return n;
}

module.exports = { texto, inteiro };

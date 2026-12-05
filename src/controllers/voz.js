const modelos = require('../models');
const { texto } = require('../validacao');
const { registrarAmostraVocal } = require('../services/clonagem');
const { processarInteracaoIdoso } = require('../services/orquestrador');

function enviarAmostra({ usuario, idoso, body }) {
  const resultado = registrarAmostraVocal({
    idoso,
    usuarioId: usuario.id,
    nomeArquivo: body.nomeArquivo,
    tipoMidia: body.tipoMidia,
    conteudoBase64: body.conteudoBase64,
    consentimentoLgpd: body.consentimentoLgpd === true
  });
  return [201, resultado];
}

async function conversar({ idoso, body }) {
  const fala = texto(body.falaIdoso, 'A fala do idoso', { max: 500 });
  return [200, await processarInteracaoIdoso({ idoso, falaIdoso: fala })];
}

const sessoes = ({ idoso }) => [200, modelos.sessoes.listar(idoso.id)];

module.exports = { enviarAmostra, conversar, sessoes };

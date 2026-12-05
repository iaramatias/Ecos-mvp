const modelos = require('../models');
const { HttpErro } = require('../http');
const { gerarRespostaEmpatica } = require('../providers/llm');
const { sintetizarVoz } = require('../providers/tts');
const { obterPerfilVocalAtivo } = require('./clonagem');
const { LIMITE_MINUTOS_GRATUITO } = require('../config');

// Fluxo da Documentacao (1.3): fala -> contexto familiar -> prompt -> LLM -> sintese vocal -> app.
async function processarInteracaoIdoso({ idoso, falaIdoso }) {
  if (idoso.plano === 'freemium' && modelos.limiteMinutosExcedido(idoso.id)) {
    throw new HttpErro(403, `Limite de ${LIMITE_MINUTOS_GRATUITO} minutos mensais do plano gratuito atingido. Atualize para o plano Premium.`);
  }

  const respostaLLM = await gerarRespostaEmpatica({
    nomeIdoso: idoso.nome,
    enteQuerido: idoso.ente_querido,
    parentesco: idoso.parentesco,
    falaIdoso,
    memorias: modelos.memorias.listar(idoso.id),
    parentes: modelos.parentes.listar(idoso.id),
    historico: modelos.sessoes.recentes(idoso.id, 3)
  });

  const perfilVocal = idoso.plano !== 'freemium' ? obterPerfilVocalAtivo(idoso.id) : null;
  const sintese = await sintetizarVoz({
    texto: respostaLLM.texto,
    perfilVocalId: perfilVocal ? `clone-${perfilVocal.id}` : 'voz-acolhedora-base'
  });

  modelos.sessoes.registrar({
    idosoId: idoso.id,
    falaIdoso,
    respostaIa: respostaLLM.texto,
    emocao: respostaLLM.emocao,
    memoria: respostaLLM.memoriaReferenciada,
    duracao: sintese.duracaoEstimadaSegundos
  });

  return {
    idoso: idoso.nome,
    enteQuerido: idoso.ente_querido,
    emocaoDetectada: respostaLLM.emocao,
    memoriaReferenciada: respostaLLM.memoriaReferenciada,
    textoResposta: respostaLLM.texto,
    origemResposta: respostaLLM.origem,
    vozClonadaAtiva: Boolean(perfilVocal),
    audio: sintese
  };
}

module.exports = { processarInteracaoIdoso };

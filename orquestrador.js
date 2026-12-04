const db = require('../db');
const { descriptografar } = require('../cripto');
const { gerarRespostaEmpatica } = require('../providers/llm');
const { sintetizarVoz } = require('../providers/tts');
const { obterPerfilVocalAtivo } = require('./clonagem');
const { LIMITE_MINUTOS_GRATUITO } = require('../config');

async function processarInteracaoIdoso({ idosoId, falaIdoso }) {
  const idoso = db.prepare('SELECT * FROM idosos WHERE id = ?').get(idosoId);
  if (!idoso) {
    const err = new Error('Perfil do idoso nao encontrado.');
    err.statusCode = 404;
    throw err;
  }

  if (idoso.plano === 'freemium' && idoso.minutos_usados >= LIMITE_MINUTOS_GRATUITO) {
    const err = new Error('Limite de 15 minutos do plano gratuito atingido. Atualize para o plano Premium.');
    err.statusCode = 403;
    throw err;
  }

  const rowsMemorias = db.prepare('SELECT id, titulo, conteudo_cripto, categoria FROM memorias WHERE idoso_id = ?').all(idosoId);
  const memorias = rowsMemorias.map(m => ({
    id: m.id,
    titulo: m.titulo,
    conteudo: descriptografar(m.conteudo_cripto),
    categoria: m.categoria
  }));

  const respostaLLM = await gerarRespostaEmpatica({
    nomeIdoso: idoso.nome,
    enteQuerido: idoso.ente_querido,
    parentesco: idoso.parentesco,
    falaIdoso,
    memorias
  });

  const perfilVocal = idoso.plano !== 'freemium' ? obterPerfilVocalAtivo(idosoId) : null;
  const sintese = await sintetizarVoz({
    texto: respostaLLM.texto,
    perfilVocalId: perfilVocal ? `clone-${perfilVocal.id}` : 'voz-acolhedora-base'
  });

  db.prepare(`
    INSERT INTO sessoes_voz (idoso_id, fala_idoso, resposta_ia, emocao_detectada, memoria_utilizada, duracao_segundos)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(
    idosoId,
    falaIdoso,
    respostaLLM.texto,
    respostaLLM.emocao,
    respostaLLM.memoriaReferenciada,
    sintese.duracaoEstimadaSegundos
  );

  db.prepare('UPDATE idosos SET minutos_usados = minutos_usados + 1 WHERE id = ?').run(idosoId);

  return {
    idoso: idoso.nome,
    enteQuerido: idoso.ente_querido,
    emocaoDetectada: respostaLLM.emocao,
    memoriaReferenciada: respostaLLM.memoriaReferenciada,
    textoResposta: respostaLLM.texto,
    vozClonadaAtiva: Boolean(perfilVocal),
    audio: sintese
  };
}

function exercerDireitoEsquecimento(idosoId) {
  db.prepare('DELETE FROM sessoes_voz WHERE idoso_id = ?').run(idosoId);
  db.prepare('DELETE FROM amostras_voz WHERE idoso_id = ?').run(idosoId);
  db.prepare('DELETE FROM memorias WHERE idoso_id = ?').run(idosoId);
  const res = db.prepare('DELETE FROM idosos WHERE id = ?').run(idosoId);
  return Number(res.changes) > 0;
}

module.exports = { processarInteracaoIdoso, exercerDireitoEsquecimento };

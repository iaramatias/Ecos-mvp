const db = require('../db');
const { descriptografar } = require('../cripto');
const { gerarRespostaEmpatica } = require('../providers/llm');
const { sintetizarVoz } = require('../providers/tts');
const { obterPerfilVocalAtivo } = require('./clonagem');
const { LIMITE_MINUTOS_GRATUITO, PROVEDOR_VOZ } = require('../config');

async function processarInteracaoIdoso({ idosoId, falaIdoso }) {
  const idoso = db.prepare('SELECT * FROM idosos WHERE id = ?').get(idosoId);
  if (!idoso) {
    const err = new Error('Perfil do idoso nao encontrado.');
    err.statusCode = 404;
    throw err;
  }

  if (idoso.plano === 'freemium' && idoso.minutos_usados >= LIMITE_MINUTOS_GRATUITO) {
    const err = new Error(`Limite de ${LIMITE_MINUTOS_GRATUITO} minutos do plano gratuito atingido. Atualize para o plano Premium.`);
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
    perfilVocalId: perfilVocal ? `clone-${perfilVocal.id}` : null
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

  // Minutos reais de fala sintetizada, em fracao de minuto.
  const minutos = Math.round((sintese.duracaoEstimadaSegundos / 60) * 100) / 100;
  db.prepare('UPDATE idosos SET minutos_usados = minutos_usados + ? WHERE id = ?').run(minutos, idosoId);

  return {
    idoso: idoso.nome,
    enteQuerido: idoso.ente_querido,
    emocaoDetectada: respostaLLM.emocao,
    memoriaReferenciada: respostaLLM.memoriaReferenciada,
    textoResposta: respostaLLM.texto,
    modoSimulado: respostaLLM.simulado === true || sintese.simulado === true,
    vozClonadaAtiva: PROVEDOR_VOZ !== 'simulado' && Boolean(perfilVocal),
    audio: { formato: sintese.formato, audioBase64: sintese.audioBase64 }
  };
}

function exercerDireitoEsquecimento(idosoId) {
  db.exec('BEGIN');
  try {
    db.prepare('DELETE FROM sessoes_voz WHERE idoso_id = ?').run(idosoId);
    db.prepare('DELETE FROM amostras_voz WHERE idoso_id = ?').run(idosoId);
    db.prepare('DELETE FROM memorias WHERE idoso_id = ?').run(idosoId);
    const res = db.prepare('DELETE FROM idosos WHERE id = ?').run(idosoId);
    db.exec('COMMIT');
    return Number(res.changes) > 0;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

module.exports = { processarInteracaoIdoso, exercerDireitoEsquecimento };

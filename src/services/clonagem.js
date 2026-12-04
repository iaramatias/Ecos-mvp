const db = require('../db');
const { criptografar } = require('../cripto');

function registrarAmostraVocal({ idosoId, nomeArquivo, conteudoBase64, consentimentoLgpd }) {
  if (!consentimentoLgpd) {
    const err = new Error('Consentimento explicito LGPD obrigatorio para processar amostras de voz.');
    err.statusCode = 400;
    throw err;
  }
  if (!idosoId || !nomeArquivo) {
    const err = new Error('Dados da amostra vocal incompletos.');
    err.statusCode = 400;
    throw err;
  }

  const dadosCripto = criptografar(conteudoBase64 || `AMOSTRA_${nomeArquivo}_${Date.now()}`);
  const stmt = db.prepare(`
    INSERT INTO amostras_voz (idoso_id, nome_arquivo, dados_cripto, consentimento_lgpd, status_modelo)
    VALUES (?, ?, ?, 1, 'treinado')
  `);
  const info = stmt.run(idosoId, nomeArquivo, dadosCripto);

  return {
    id: Number(info.lastInsertRowid),
    idosoId: Number(idosoId),
    nomeArquivo,
    consentimentoLgpd: true,
    statusModelo: 'treinado'
  };
}

function obterPerfilVocalAtivo(idosoId) {
  const row = db.prepare(`
    SELECT id, nome_arquivo, status_modelo, criado_em
    FROM amostras_voz
    WHERE idoso_id = ? AND consentimento_lgpd = 1
    ORDER BY id DESC LIMIT 1
  `).get(idosoId);
  return row || null;
}

module.exports = { registrarAmostraVocal, obterPerfilVocalAtivo };

const db = require('../db');
const { criptografar } = require('../cripto');

function registrarAmostraVocal({ idosoId, nomeArquivo, tipoMidia, conteudoBase64, consentimentoLgpd }) {
  if (!consentimentoLgpd) {
    const err = new Error('Consentimento explicito LGPD obrigatorio para processar amostras de voz ou video.');
    err.statusCode = 400;
    throw err;
  }
  if (!idosoId || !nomeArquivo) {
    const err = new Error('Arquivo de audio ou video do ente querido e obrigatorio.');
    err.statusCode = 400;
    throw err;
  }

  const idoso = db.prepare('SELECT id, plano FROM idosos WHERE id = ?').get(idosoId);
  if (!idoso) {
    const err = new Error('Perfil do idoso nao encontrado.');
    err.statusCode = 404;
    throw err;
  }

  if (idoso.plano === 'freemium') {
    const err = new Error('A clonagem vocal personalizada exige o plano Premium (R$ 39,90/mes) ou Institucional B2B.');
    err.statusCode = 403;
    throw err;
  }

  const midia = tipoMidia === 'video' ? 'video' : 'audio';
  const dadosCripto = criptografar(conteudoBase64 || `AMOSTRA_${midia.toUpperCase()}_${nomeArquivo}_${Date.now()}`);

  const stmt = db.prepare(`
    INSERT INTO amostras_voz (idoso_id, nome_arquivo, tipo_midia, dados_cripto, consentimento_lgpd, finalidade_exclusiva, status_modelo)
    VALUES (?, ?, ?, ?, 1, 1, 'treinado')
  `);
  const info = stmt.run(idosoId, nomeArquivo, midia, dadosCripto);

  return {
    id: Number(info.lastInsertRowid),
    idosoId: Number(idosoId),
    nomeArquivo,
    tipoMidia: midia,
    consentimentoLgpd: true,
    finalidadeExclusiva: true,
    statusModelo: 'treinado'
  };
}

function obterPerfilVocalAtivo(idosoId) {
  const row = db.prepare(`
    SELECT id, nome_arquivo, tipo_midia, status_modelo, criado_em
    FROM amostras_voz
    WHERE idoso_id = ? AND consentimento_lgpd = 1
    ORDER BY id DESC LIMIT 1
  `).get(idosoId);
  return row || null;
}

module.exports = { registrarAmostraVocal, obterPerfilVocalAtivo };

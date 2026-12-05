const db = require('../db');
const { HttpErro } = require('../http');
const { criptografar } = require('../cripto');
const { LIMITE_AMOSTRA_BYTES } = require('../config');

function registrarAmostraVocal({ idoso, usuarioId, nomeArquivo, tipoMidia, conteudoBase64, consentimentoLgpd }) {
  if (!consentimentoLgpd) {
    throw new HttpErro(400, 'Consentimento explicito LGPD obrigatorio para processar amostras de voz ou video.');
  }
  const nome = String(nomeArquivo || '').trim().slice(0, 150);
  if (!nome) throw new HttpErro(400, 'Arquivo de audio ou video do ente querido e obrigatorio.');
  if (idoso.plano === 'freemium') {
    throw new HttpErro(403, 'A clonagem vocal personalizada exige o plano Premium (R$ 39,90/mes) ou Institucional B2B.');
  }
  if (typeof conteudoBase64 !== 'string' || !conteudoBase64) {
    throw new HttpErro(400, 'O conteudo do arquivo de audio ou video nao foi enviado.');
  }
  if (!/^[A-Za-z0-9+/=\s]+$/.test(conteudoBase64)) {
    throw new HttpErro(400, 'Conteudo do arquivo invalido (base64 esperado).');
  }
  if (Math.floor(conteudoBase64.length * 0.75) > LIMITE_AMOSTRA_BYTES) {
    throw new HttpErro(413, `Arquivo acima do limite de ${Math.round(LIMITE_AMOSTRA_BYTES / 1024 / 1024)} MB.`);
  }

  const midia = tipoMidia === 'video' ? 'video' : 'audio';
  const info = db.prepare(`
    INSERT INTO amostras_voz
      (idoso_id, nome_arquivo, tipo_midia, dados_cripto, consentimento_lgpd, finalidade_exclusiva,
       status_modelo, consentimento_por, consentimento_em)
    VALUES (?, ?, ?, ?, 1, 1, 'treinado', ?, ?)
  `).run(idoso.id, nome, midia, criptografar(conteudoBase64), usuarioId, new Date().toISOString());

  return {
    id: Number(info.lastInsertRowid),
    idosoId: idoso.id,
    nomeArquivo: nome,
    tipoMidia: midia,
    consentimentoLgpd: true,
    finalidadeExclusiva: true,
    statusModelo: 'treinado'
  };
}

function obterPerfilVocalAtivo(idosoId) {
  return db.prepare(`
    SELECT id, nome_arquivo, tipo_midia, status_modelo, criado_em
    FROM amostras_voz
    WHERE idoso_id = ? AND consentimento_lgpd = 1
    ORDER BY id DESC LIMIT 1
  `).get(idosoId) || null;
}

module.exports = { registrarAmostraVocal, obterPerfilVocalAtivo };

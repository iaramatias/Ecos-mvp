const db = require('../db');
const { criptografar } = require('../cripto');
const { MAX_BYTES_AMOSTRA_VOZ, TERMO_LGPD_VERSAO } = require('../config');

function erro(mensagem, statusCode) {
  const err = new Error(mensagem);
  err.statusCode = statusCode;
  return err;
}

function registrarAmostraVocal({ idosoId, usuarioId, nomeArquivo, tipoMidia, conteudoBase64, consentimentoLgpd }) {
  if (consentimentoLgpd !== true) {
    throw erro('Consentimento explicito LGPD obrigatorio para processar amostras de voz ou video.', 400);
  }
  if (!nomeArquivo || typeof nomeArquivo !== 'string') {
    throw erro('Nome do arquivo de audio ou video e obrigatorio.', 400);
  }
  if (!conteudoBase64 || typeof conteudoBase64 !== 'string') {
    throw erro('Envie o arquivo de audio ou video do ente querido.', 400);
  }
  const tamanhoAproximado = Math.floor((conteudoBase64.length * 3) / 4);
  if (tamanhoAproximado > MAX_BYTES_AMOSTRA_VOZ) {
    throw erro('O arquivo excede o limite de 15 MB.', 413);
  }

  const idoso = db.prepare('SELECT id, plano FROM idosos WHERE id = ?').get(idosoId);
  if (!idoso) throw erro('Perfil do idoso nao encontrado.', 404);
  if (idoso.plano === 'freemium') {
    throw erro('A clonagem vocal personalizada exige o plano Premium ou Institucional B2B.', 403);
  }

  const midia = tipoMidia === 'video' ? 'video' : 'audio';
  const info = db.prepare(`
    INSERT INTO amostras_voz
      (idoso_id, nome_arquivo, tipo_midia, dados_cripto, consentimento_lgpd, finalidade_exclusiva,
       status_modelo, consentimento_versao, consentido_por, consentido_em)
    VALUES (?, ?, ?, ?, 1, 1, 'amostra_recebida', ?, ?, ?)
  `).run(
    idosoId,
    nomeArquivo.slice(0, 120),
    midia,
    criptografar(conteudoBase64),
    TERMO_LGPD_VERSAO,
    usuarioId,
    new Date().toISOString()
  );

  return {
    id: Number(info.lastInsertRowid),
    idosoId: Number(idosoId),
    nomeArquivo: nomeArquivo.slice(0, 120),
    tipoMidia: midia,
    consentimentoLgpd: true,
    versaoTermo: TERMO_LGPD_VERSAO,
    finalidadeExclusiva: true,
    statusModelo: 'amostra_recebida',
    aviso: 'Amostra armazenada de forma criptografada. A clonagem depende de um provedor de voz, ainda nao configurado nesta versao.'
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

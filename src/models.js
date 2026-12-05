const db = require('./db');
const { descriptografar, criptografar } = require('./cripto');
const { LIMITE_MINUTOS_GRATUITO } = require('./config');

function transacao(fn) {
  db.exec('BEGIN');
  try {
    const r = fn();
    db.exec('COMMIT');
    return r;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

const usuarios = {
  porEmail: email => db.prepare('SELECT * FROM familiares WHERE email = ?').get(email),
  criar: ({ nome, email, senhaHash, perfil }) => Number(
    db.prepare('INSERT INTO familiares (nome, email, senha_hash, perfil) VALUES (?, ?, ?, ?)')
      .run(nome, email, senhaHash, perfil).lastInsertRowid
  ),
  atualizarHash: (id, hash) => db.prepare('UPDATE familiares SET senha_hash = ? WHERE id = ?').run(hash, id)
};

const idosos = {
  porId: id => db.prepare('SELECT * FROM idosos WHERE id = ?').get(id),
  porPin: pin => db.prepare('SELECT * FROM idosos WHERE codigo_acesso = ?').get(pin),
  doUsuario: (id, usuarioId) => db.prepare('SELECT * FROM idosos WHERE id = ? AND familiar_id = ?').get(id, usuarioId),
  listar: usuarioId => db.prepare('SELECT * FROM idosos WHERE familiar_id = ? ORDER BY id ASC').all(usuarioId),
  contar: usuarioId => db.prepare('SELECT COUNT(*) AS qtd FROM idosos WHERE familiar_id = ?').get(usuarioId).qtd,
  pinExiste: pin => Boolean(db.prepare('SELECT 1 FROM idosos WHERE codigo_acesso = ?').get(pin)),
  criar: d => Number(db.prepare(`
    INSERT INTO idosos (familiar_id, nome, idade, codigo_acesso, ente_querido, parentesco, plano)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(d.usuarioId, d.nome, d.idade, d.pin, d.enteQuerido, d.parentesco, d.plano).lastInsertRowid),
  atualizar: (id, d) => db.prepare(
    'UPDATE idosos SET nome = ?, idade = ?, ente_querido = ?, parentesco = ? WHERE id = ?'
  ).run(d.nome, d.idade, d.enteQuerido, d.parentesco, id),
  definirPlano: (id, plano) => db.prepare('UPDATE idosos SET plano = ? WHERE id = ?').run(plano, id),
  // Direito ao esquecimento (LGPD): remocao definitiva e atomica de todos os dados do idoso.
  esquecer: id => transacao(() => {
    db.prepare('DELETE FROM sessoes_voz WHERE idoso_id = ?').run(id);
    db.prepare('DELETE FROM amostras_voz WHERE idoso_id = ?').run(id);
    db.prepare('DELETE FROM memorias WHERE idoso_id = ?').run(id);
    db.prepare('DELETE FROM parentes WHERE idoso_id = ?').run(id);
    return Number(db.prepare('DELETE FROM idosos WHERE id = ?').run(id).changes) > 0;
  })
};

const memorias = {
  listar: idosoId => db.prepare('SELECT * FROM memorias WHERE idoso_id = ? ORDER BY id DESC').all(idosoId).map(r => ({
    id: r.id,
    idosoId: r.idoso_id,
    titulo: r.titulo,
    conteudo: descriptografar(r.conteudo_cripto),
    categoria: r.categoria,
    criadoEm: r.criado_em
  })),
  contar: idosoId => db.prepare('SELECT COUNT(*) AS qtd FROM memorias WHERE idoso_id = ?').get(idosoId).qtd,
  criar: ({ idosoId, titulo, conteudo, categoria }) => Number(db.prepare(
    'INSERT INTO memorias (idoso_id, titulo, conteudo_cripto, categoria) VALUES (?, ?, ?, ?)'
  ).run(idosoId, titulo, criptografar(conteudo), categoria).lastInsertRowid),
  remover: (id, idosoId) => Number(db.prepare('DELETE FROM memorias WHERE id = ? AND idoso_id = ?').run(id, idosoId).changes) > 0
};

const parentes = {
  listar: idosoId => db.prepare('SELECT id, nome, parentesco, falecido FROM parentes WHERE idoso_id = ? ORDER BY id ASC')
    .all(idosoId).map(p => ({ ...p, falecido: Boolean(p.falecido) })),
  criar: ({ idosoId, nome, parentesco, falecido }) => Number(db.prepare(
    'INSERT INTO parentes (idoso_id, nome, parentesco, falecido) VALUES (?, ?, ?, ?)'
  ).run(idosoId, nome, parentesco, falecido ? 1 : 0).lastInsertRowid),
  remover: (id, idosoId) => Number(db.prepare('DELETE FROM parentes WHERE id = ? AND idoso_id = ?').run(id, idosoId).changes) > 0
};

const sessoes = {
  listar: idosoId => db.prepare('SELECT * FROM sessoes_voz WHERE idoso_id = ? ORDER BY id DESC LIMIT 25').all(idosoId),
  recentes: (idosoId, n) => db.prepare(
    'SELECT fala_idoso, resposta_ia FROM sessoes_voz WHERE idoso_id = ? ORDER BY id DESC LIMIT ?'
  ).all(idosoId, n).reverse(),
  // Consumo do plano gratuito: segundos sintetizados no mes corrente
  segundosNoMes: idosoId => Number(db.prepare(`
    SELECT COALESCE(SUM(duracao_segundos), 0) AS s FROM sessoes_voz
    WHERE idoso_id = ? AND criado_em >= date('now', 'start of month')
  `).get(idosoId).s),
  registrar: d => db.prepare(`
    INSERT INTO sessoes_voz (idoso_id, fala_idoso, resposta_ia, emocao_detectada, memoria_utilizada, duracao_segundos)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(d.idosoId, d.falaIdoso, d.respostaIa, d.emocao, d.memoria, d.duracao)
};

function minutosUsadosNoMes(idosoId) {
  return Math.round((sessoes.segundosNoMes(idosoId) / 60) * 10) / 10;
}

function limiteMinutosExcedido(idosoId) {
  return sessoes.segundosNoMes(idosoId) >= LIMITE_MINUTOS_GRATUITO * 60;
}

module.exports = { transacao, usuarios, idosos, memorias, parentes, sessoes, minutosUsadosNoMes, limiteMinutosExcedido };

const { DatabaseSync } = require('node:sqlite');
const fs = require('fs');
const path = require('path');
const { DB_PATH } = require('./config');

const dataDir = path.dirname(DB_PATH);
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA foreign_keys = ON;');

db.exec(`
  CREATE TABLE IF NOT EXISTS familiares (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nome TEXT NOT NULL,
    email TEXT UNIQUE NOT NULL,
    senha_hash TEXT NOT NULL,
    perfil TEXT DEFAULT 'familiar',
    criado_em TEXT DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS idosos (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    familiar_id INTEGER NOT NULL,
    nome TEXT NOT NULL,
    idade INTEGER,
    codigo_acesso TEXT UNIQUE NOT NULL,
    ente_querido TEXT NOT NULL,
    parentesco TEXT NOT NULL,
    plano TEXT DEFAULT 'freemium',
    minutos_usados INTEGER DEFAULT 0,
    criado_em TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (familiar_id) REFERENCES familiares(id)
  );

  CREATE TABLE IF NOT EXISTS memorias (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    idoso_id INTEGER NOT NULL,
    titulo TEXT NOT NULL,
    conteudo_cripto TEXT NOT NULL,
    categoria TEXT DEFAULT 'afetiva',
    criado_em TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (idoso_id) REFERENCES idosos(id)
  );

  CREATE TABLE IF NOT EXISTS amostras_voz (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    idoso_id INTEGER NOT NULL,
    nome_arquivo TEXT NOT NULL,
    tipo_midia TEXT DEFAULT 'audio',
    dados_cripto TEXT NOT NULL,
    consentimento_lgpd INTEGER NOT NULL DEFAULT 0,
    finalidade_exclusiva INTEGER NOT NULL DEFAULT 1,
    status_modelo TEXT DEFAULT 'treinado',
    criado_em TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (idoso_id) REFERENCES idosos(id)
  );

  CREATE TABLE IF NOT EXISTS sessoes_voz (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    idoso_id INTEGER NOT NULL,
    fala_idoso TEXT NOT NULL,
    resposta_ia TEXT NOT NULL,
    emocao_detectada TEXT DEFAULT 'acolhimento',
    memoria_utilizada TEXT,
    duracao_segundos INTEGER DEFAULT 15,
    criado_em TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (idoso_id) REFERENCES idosos(id)
  );
`);

// Arvore/perfil familiar do idoso (Release 1: gerenciamento do perfil familiar)
db.exec(`
  CREATE TABLE IF NOT EXISTS parentes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    idoso_id INTEGER NOT NULL,
    nome TEXT NOT NULL,
    parentesco TEXT NOT NULL,
    falecido INTEGER NOT NULL DEFAULT 0,
    criado_em TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (idoso_id) REFERENCES idosos(id)
  );
  CREATE INDEX IF NOT EXISTS idx_memorias_idoso ON memorias(idoso_id);
  CREATE INDEX IF NOT EXISTS idx_sessoes_idoso ON sessoes_voz(idoso_id, criado_em);
  CREATE INDEX IF NOT EXISTS idx_parentes_idoso ON parentes(idoso_id);
`);

// Migracoes leves: registro de quem consentiu e quando (LGPD, art. 8)
function colunas(tabela) {
  return db.prepare(`PRAGMA table_info(${tabela})`).all().map(c => c.name);
}
if (!colunas('amostras_voz').includes('consentimento_por')) {
  db.exec('ALTER TABLE amostras_voz ADD COLUMN consentimento_por INTEGER');
}
if (!colunas('amostras_voz').includes('consentimento_em')) {
  db.exec('ALTER TABLE amostras_voz ADD COLUMN consentimento_em TEXT');
}

module.exports = db;
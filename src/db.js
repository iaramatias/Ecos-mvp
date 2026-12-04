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
    minutos_usados REAL DEFAULT 0,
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
    status_modelo TEXT DEFAULT 'amostra_recebida',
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

// Migracao: adiciona colunas de registro de consentimento em bancos ja existentes.
function garantirColuna(tabela, coluna, definicao) {
  const colunas = db.prepare(`PRAGMA table_info(${tabela})`).all();
  if (!colunas.some(c => c.name === coluna)) {
    db.exec(`ALTER TABLE ${tabela} ADD COLUMN ${coluna} ${definicao}`);
  }
}
garantirColuna('amostras_voz', 'consentimento_versao', 'TEXT');
garantirColuna('amostras_voz', 'consentido_por', 'INTEGER');
garantirColuna('amostras_voz', 'consentido_em', 'TEXT');

module.exports = db;

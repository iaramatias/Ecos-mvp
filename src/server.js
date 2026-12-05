const http = require('http');
const fs = require('fs');
const path = require('path');
const db = require('./db');
const { PORT } = require('./config');
const { criptografar } = require('./cripto');
const { hashSenha } = require('./senha');
const { HttpErro, cabecalhosApi, enviarJson } = require('./http');
const { despachar } = require('./router');
require('./routes');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png'
};

const CABECALHOS_ESTATICOS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; media-src 'self' blob: data:; connect-src 'self'; frame-ancestors 'none'"
};

const PUBLIC_ROOT = path.resolve(__dirname, '..', 'public');

function inicializarDadosDemo() {
  const existeFamiliar = db.prepare('SELECT id FROM familiares LIMIT 1').get();
  if (!existeFamiliar) {
    const fam1 = db.prepare('INSERT INTO familiares (nome, email, senha_hash, perfil) VALUES (?, ?, ?, ?)').run(
      'Iara Matias',
      'familia@ecos.com.br',
      hashSenha('123456'),
      'familiar'
    );

    const fam2 = db.prepare('INSERT INTO familiares (nome, email, senha_hash, perfil) VALUES (?, ?, ?, ?)').run(
      'Dra. Camila Souza (ILPI Vida Plena)',
      'clinica@ecos.com.br',
      hashSenha('123456'),
      'cuidador_b2b'
    );

    const idoso1 = db.prepare(`
      INSERT INTO idosos (familiar_id, nome, idade, codigo_acesso, ente_querido, parentesco, plano)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(fam1.lastInsertRowid, 'Dona Helena', 78, '1020', 'Seu Antônio', 'Esposo', 'premium');

    const idoso2 = db.prepare(`
      INSERT INTO idosos (familiar_id, nome, idade, codigo_acesso, ente_querido, parentesco, plano)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(fam1.lastInsertRowid, 'Seu Joaquim', 84, '3040', 'Dona Clara', 'Esposa', 'freemium');

    const idoso3 = db.prepare(`
      INSERT INTO idosos (familiar_id, nome, idade, codigo_acesso, ente_querido, parentesco, plano)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(fam2.lastInsertRowid, 'Dona Tereza', 81, '5060', 'Mariana', 'Filha', 'b2b');

    db.prepare('INSERT INTO memorias (idoso_id, titulo, conteudo_cripto, categoria) VALUES (?, ?, ?, ?)').run(
      idoso1.lastInsertRowid,
      'Nossas tardes na Orla de Atalaia',
      criptografar('Tomávamos água de coco vendo o pôr do sol em Aracaju enquanto ouvíamos Luiz Gonzaga.'),
      'afetiva'
    );

    db.prepare('INSERT INTO memorias (idoso_id, titulo, conteudo_cripto, categoria) VALUES (?, ?, ?, ?)').run(
      idoso1.lastInsertRowid,
      'O jardim de rosas da varanda',
      criptografar('Você cuidava das rosas todas as manhãs com o regador azul antes do café com bolo de milho.'),
      'cotidiano'
    );

    db.prepare('INSERT INTO memorias (idoso_id, titulo, conteudo_cripto, categoria) VALUES (?, ?, ?, ?)').run(
      idoso2.lastInsertRowid,
      'Pescaria no Rio São Francisco',
      criptografar('Saíamos bem cedo de barco em Piranhas e voltávamos para almoçar peixada fresca.'),
      'afetiva'
    );

    db.prepare('INSERT INTO memorias (idoso_id, titulo, conteudo_cripto, categoria) VALUES (?, ?, ?, ?)').run(
      idoso3.lastInsertRowid,
      'Formatura na praça',
      criptografar('Você me deu um abraço apertado e disse que tinha muito orgulho da nossa família.'),
      'marcante'
    );
  }
}

inicializarDadosDemo();

const server = http.createServer(async (req, res) => {
  const urlObj = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = urlObj.pathname;

  try {
    if (req.method === 'OPTIONS') {
      res.writeHead(204, cabecalhosApi());
      return res.end();
    }

    if (pathname.startsWith('/api/')) {
      const tratada = await despachar(req, res, pathname);
      if (tratada === false) throw new HttpErro(404, 'Rota nao encontrada.');
      return;
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') throw new HttpErro(405, 'Metodo nao permitido.');

    let relativo;
    try {
      relativo = decodeURIComponent(pathname === '/' ? '/index.html' : pathname);
    } catch {
      throw new HttpErro(400, 'Caminho invalido.');
    }
    const fullPath = path.resolve(PUBLIC_ROOT, '.' + relativo);
    if (fullPath !== PUBLIC_ROOT && !fullPath.startsWith(PUBLIC_ROOT + path.sep)) {
      throw new HttpErro(403, 'Acesso negado.');
    }

    if (fs.existsSync(fullPath) && fs.statSync(fullPath).isFile()) {
      const ext = path.extname(fullPath);
      res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream', ...CABECALHOS_ESTATICOS });
      return req.method === 'HEAD' ? res.end() : fs.createReadStream(fullPath).pipe(res);
    }
    throw new HttpErro(404, 'Rota ou arquivo nao encontrado.');
  } catch (err) {
    const status = err.statusCode || 500;
    if (status === 500) console.error('[ECOs] Erro interno:', err);
    const extra = err.extras && err.extras.retryAfter ? { 'Retry-After': String(err.extras.retryAfter) } : {};
    return enviarJson(res, status, { erro: status === 500 ? 'Erro interno no servidor.' : err.message }, extra);
  }
});

if (require.main === module) {
  server.listen(PORT, () => {
    console.log(`Servidor ECOs rodando em http://localhost:${PORT}`);
  });
}

module.exports = server;

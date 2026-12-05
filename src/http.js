const { CORS_ORIGIN, LIMITE_CORPO_BYTES } = require('./config');

class HttpErro extends Error {
  constructor(statusCode, mensagem, extras = {}) {
    super(mensagem);
    this.statusCode = statusCode;
    this.extras = extras;
  }
}

function cabecalhosApi() {
  const h = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff'
  };
  if (CORS_ORIGIN) {
    h['Access-Control-Allow-Origin'] = CORS_ORIGIN;
    h['Access-Control-Allow-Methods'] = 'GET, POST, PATCH, DELETE, OPTIONS';
    h['Access-Control-Allow-Headers'] = 'Content-Type, Authorization';
    h['Vary'] = 'Origin';
  }
  return h;
}

function enviarJson(res, statusCode, payload, extra = {}) {
  res.writeHead(statusCode, { ...cabecalhosApi(), ...extra });
  res.end(JSON.stringify(payload));
}

function lerCorpoJson(req) {
  return new Promise((resolve, reject) => {
    const partes = [];
    let tamanho = 0;
    let encerrado = false;
    req.on('data', chunk => {
      if (encerrado) return;
      tamanho += chunk.length;
      if (tamanho > LIMITE_CORPO_BYTES) {
        encerrado = true;
        reject(new HttpErro(413, 'Arquivo ou conteudo muito grande.'));
        return;
      }
      partes.push(chunk);
    });
    req.on('end', () => {
      if (encerrado) return;
      const texto = Buffer.concat(partes).toString('utf8');
      if (!texto) return resolve({});
      try {
        const obj = JSON.parse(texto);
        resolve(obj && typeof obj === 'object' ? obj : {});
      } catch {
        reject(new HttpErro(400, 'JSON invalido.'));
      }
    });
    req.on('error', reject);
  });
}

module.exports = { HttpErro, cabecalhosApi, enviarJson, lerCorpoJson };

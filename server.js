const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const db = require('./db');
const {
  PORT,
  LIMITE_MEMORIAS_GRATUITO,
  LIMITE_MINUTOS_GRATUITO,
  LIMITE_RESIDENTES_B2B
} = require('./config');
const { criptografar, descriptografar } = require('./cripto');
const { gerarToken, validarToken, encerrarToken } = require('./auth');
const { registrarAmostraVocal, obterPerfilVocalAtivo } = require('./services/clonagem');
const { processarInteracaoIdoso, exercerDireitoEsquecimento } = require('./services/orquestrador');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png'
};

function enviarJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization'
  });
  res.end(JSON.stringify(payload));
}

function lerCorpoJson(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', chunk => {
      body += chunk.toString();
      if (body.length > 8 * 1024 * 1024) {
        reject(new Error('Payload muito grande.'));
      }
    });
    req.on('end', () => {
      if (!body) return resolve({});
      try {
        resolve(JSON.parse(body));
      } catch {
        reject(new Error('JSON invalido.'));
      }
    });
    req.on('error', reject);
  });
}

function hashSenha(senha) {
  return crypto.createHash('sha256').update(String(senha)).digest('hex');
}

function gerarCodigoAcessoUnico() {
  let codigo;
  let existe = true;
  while (existe) {
    codigo = String(Math.floor(1000 + Math.random() * 9000));
    const row = db.prepare('SELECT id FROM idosos WHERE codigo_acesso = ?').get(codigo);
    existe = Boolean(row);
  }
  return codigo;
}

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

  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization'
    });
    return res.end();
  }

  try {
    if (pathname === '/api/health' && req.method === 'GET') {
      return enviarJson(res, 200, { status: 'online', sistema: 'ECOs MVP', versao: '3.0.0' });
    }

    if (pathname === '/api/auth/login' && req.method === 'POST') {
      const { email, senha } = await lerCorpoJson(req);
      const user = db.prepare('SELECT * FROM familiares WHERE email = ? AND senha_hash = ?').get(
        String(email || '').trim().toLowerCase(),
        hashSenha(senha)
      );
      if (!user) {
        return enviarJson(res, 401, { erro: 'E-mail ou senha incorretos.' });
      }
      const token = gerarToken(user);
      return enviarJson(res, 200, {
        token,
        usuario: { id: user.id, nome: user.nome, email: user.email, perfil: user.perfil }
      });
    }

    if (pathname === '/api/auth/cadastro' && req.method === 'POST') {
      const { nome, email, senha, perfil } = await lerCorpoJson(req);
      if (!nome || !email || !senha) {
        return enviarJson(res, 400, { erro: 'Nome, e-mail e senha sao obrigatorios.' });
      }
      if (String(senha).length < 6) {
        return enviarJson(res, 400, { erro: 'A senha deve ter no minimo 6 caracteres.' });
      }
      try {
        const emailNorm = String(email).trim().toLowerCase();
        const perfilNorm = perfil === 'cuidador_b2b' ? 'cuidador_b2b' : 'familiar';
        const info = db.prepare('INSERT INTO familiares (nome, email, senha_hash, perfil) VALUES (?, ?, ?, ?)').run(
          String(nome).trim(),
          emailNorm,
          hashSenha(senha),
          perfilNorm
        );
        const usuario = { id: Number(info.lastInsertRowid), nome: String(nome).trim(), email: emailNorm, perfil: perfilNorm };
        const token = gerarToken(usuario);
        return enviarJson(res, 201, { token, usuario });
      } catch {
        return enviarJson(res, 409, { erro: 'Este e-mail ja possui cadastro.' });
      }
    }

    if (pathname === '/api/auth/me' && req.method === 'GET') {
      const usuario = validarToken(req);
      if (!usuario) {
        return enviarJson(res, 401, { erro: 'Sessao expirada ou nao autenticada.' });
      }
      return enviarJson(res, 200, { usuario });
    }

    if (pathname === '/api/auth/logout' && req.method === 'POST') {
      encerrarToken(req);
      return enviarJson(res, 200, { mensagem: 'Sessao encerrada.' });
    }

    if (pathname === '/api/idoso/acesso' && req.method === 'POST') {
      const { codigoAcesso } = await lerCorpoJson(req);
      const codigo = String(codigoAcesso || '').trim();
      const idoso = db.prepare('SELECT * FROM idosos WHERE codigo_acesso = ?').get(codigo);
      if (!idoso) {
        return enviarJson(res, 404, { erro: 'Codigo PIN nao encontrado. Verifique com seu familiar.' });
      }
      const temVoz = idoso.plano !== 'freemium' && Boolean(obterPerfilVocalAtivo(idoso.id));
      return enviarJson(res, 200, {
        idoso: {
          id: idoso.id,
          nome: idoso.nome,
          idade: idoso.idade,
          enteQuerido: idoso.ente_querido,
          parentesco: idoso.parentesco,
          plano: idoso.plano,
          vozClonadaAtiva: temVoz
        }
      });
    }

    if (pathname === '/api/idosos' && req.method === 'GET') {
      const usuario = validarToken(req);
      if (!usuario) {
        return enviarJson(res, 401, { erro: 'Autenticacao obrigatoria para listar perfis.' });
      }
      const lista = db.prepare('SELECT * FROM idosos WHERE familiar_id = ? ORDER BY id ASC').all(usuario.id);

      const enriquecida = lista.map(i => ({
        ...i,
        limiteMinutos: i.plano === 'freemium' ? LIMITE_MINUTOS_GRATUITO : null,
        limiteMemorias: i.plano === 'freemium' ? LIMITE_MEMORIAS_GRATUITO : null,
        perfilVocal: obterPerfilVocalAtivo(i.id)
      }));
      return enviarJson(res, 200, enriquecida);
    }

    if (pathname === '/api/idosos' && req.method === 'POST') {
      const usuario = validarToken(req);
      if (!usuario) {
        return enviarJson(res, 401, { erro: 'Autenticacao obrigatoria para cadastrar idoso.' });
      }
      const { nome, idade, enteQuerido, parentesco, plano, codigoAcesso } = await lerCorpoJson(req);
      if (!nome || !enteQuerido || !parentesco) {
        return enviarJson(res, 400, { erro: 'Nome do idoso, ente querido e parentesco sao obrigatorios.' });
      }

      if (usuario.perfil === 'cuidador_b2b') {
        const totalResidentes = db.prepare('SELECT COUNT(*) as qtd FROM idosos WHERE familiar_id = ?').get(usuario.id).qtd;
        if (totalResidentes >= LIMITE_RESIDENTES_B2B) {
          return enviarJson(res, 403, { erro: 'Limite de 15 residentes do pacote institucional B2B atingido.' });
        }
      }

      const pin = codigoAcesso && /^\d{4}$/.test(String(codigoAcesso))
        ? String(codigoAcesso)
        : gerarCodigoAcessoUnico();

      const planoFinal = usuario.perfil === 'cuidador_b2b'
        ? 'b2b'
        : (plano === 'freemium' ? 'freemium' : 'premium');

      try {
        const info = db.prepare(`
          INSERT INTO idosos (familiar_id, nome, idade, codigo_acesso, ente_querido, parentesco, plano)
          VALUES (?, ?, ?, ?, ?, ?, ?)
        `).run(
          usuario.id,
          String(nome).trim(),
          Number(idade) || 75,
          pin,
          String(enteQuerido).trim(),
          String(parentesco).trim(),
          planoFinal
        );

        const criado = db.prepare('SELECT * FROM idosos WHERE id = ?').get(info.lastInsertRowid);
        return enviarJson(res, 201, criado);
      } catch {
        return enviarJson(res, 409, { erro: 'Codigo PIN ja esta em uso por outro idoso.' });
      }
    }

    const matchPlano = pathname.match(/^\/api\/idosos\/(\d+)\/plano$/);
    if (matchPlano && req.method === 'PATCH') {
      const usuario = validarToken(req);
      if (!usuario) return enviarJson(res, 401, { erro: 'Nao autenticado.' });
      const idosoId = Number(matchPlano[1]);
      const { plano } = await lerCorpoJson(req);
      const novoPlano = ['freemium', 'premium', 'b2b'].includes(plano) ? plano : 'premium';
      db.prepare('UPDATE idosos SET plano = ? WHERE id = ? AND familiar_id = ?').run(novoPlano, idosoId, usuario.id);
      const atualizado = db.prepare('SELECT * FROM idosos WHERE id = ?').get(idosoId);
      return enviarJson(res, 200, atualizado);
    }

    const matchMemorias = pathname.match(/^\/api\/idosos\/(\d+)\/memorias$/);
    if (matchMemorias && req.method === 'GET') {
      const usuario = validarToken(req);
      if (!usuario) return enviarJson(res, 401, { erro: 'Nao autenticado.' });
      const idosoId = Number(matchMemorias[1]);
      const rows = db.prepare('SELECT * FROM memorias WHERE idoso_id = ? ORDER BY id DESC').all(idosoId);
      const lista = rows.map(r => ({
        id: r.id,
        idosoId: r.idoso_id,
        titulo: r.titulo,
        conteudo: descriptografar(r.conteudo_cripto),
        categoria: r.categoria,
        criadoEm: r.criado_em
      }));
      return enviarJson(res, 200, lista);
    }

    if (matchMemorias && req.method === 'POST') {
      const usuario = validarToken(req);
      if (!usuario) return enviarJson(res, 401, { erro: 'Nao autenticado.' });
      const idosoId = Number(matchMemorias[1]);
      const idoso = db.prepare('SELECT * FROM idosos WHERE id = ? AND familiar_id = ?').get(idosoId, usuario.id);
      if (!idoso) {
        return enviarJson(res, 404, { erro: 'Idoso nao encontrado.' });
      }
      const total = db.prepare('SELECT COUNT(*) as qtd FROM memorias WHERE idoso_id = ?').get(idosoId).qtd;
      if (idoso.plano === 'freemium' && total >= LIMITE_MEMORIAS_GRATUITO) {
        return enviarJson(res, 403, { erro: 'Limite de 5 memorias do plano gratuito atingido. Faca upgrade para Premium.' });
      }
      const { titulo, conteudo, categoria } = await lerCorpoJson(req);
      if (!titulo || !conteudo) {
        return enviarJson(res, 400, { erro: 'Titulo e conteudo da memoria sao obrigatorios.' });
      }
      const info = db.prepare(
        'INSERT INTO memorias (idoso_id, titulo, conteudo_cripto, categoria) VALUES (?, ?, ?, ?)'
      ).run(idosoId, String(titulo).trim(), criptografar(String(conteudo).trim()), categoria || 'afetiva');

      return enviarJson(res, 201, {
        id: Number(info.lastInsertRowid),
        idosoId,
        titulo: String(titulo).trim(),
        conteudo: String(conteudo).trim(),
        categoria: categoria || 'afetiva'
      });
    }

    const matchMemoriaDelete = pathname.match(/^\/api\/idosos\/(\d+)\/memorias\/(\d+)$/);
    if (matchMemoriaDelete && req.method === 'DELETE') {
      const usuario = validarToken(req);
      if (!usuario) return enviarJson(res, 401, { erro: 'Nao autenticado.' });
      const idosoId = Number(matchMemoriaDelete[1]);
      const memoriaId = Number(matchMemoriaDelete[2]);
      db.prepare('DELETE FROM memorias WHERE id = ? AND idoso_id = ?').run(memoriaId, idosoId);
      return enviarJson(res, 200, { mensagem: 'Memoria removida com sucesso.' });
    }

    const matchVoz = pathname.match(/^\/api\/idosos\/(\d+)\/voz$/);
    if (matchVoz && req.method === 'POST') {
      const usuario = validarToken(req);
      if (!usuario) return enviarJson(res, 401, { erro: 'Nao autenticado.' });
      const idosoId = Number(matchVoz[1]);
      const { nomeArquivo, tipoMidia, conteudoBase64, consentimentoLgpd } = await lerCorpoJson(req);
      const resultado = registrarAmostraVocal({
        idosoId,
        nomeArquivo,
        tipoMidia,
        conteudoBase64,
        consentimentoLgpd: Boolean(consentimentoLgpd)
      });
      return enviarJson(res, 201, resultado);
    }

    const matchConversa = pathname.match(/^\/api\/idosos\/(\d+)\/conversar$/);
    if (matchConversa && req.method === 'POST') {
      const idosoId = Number(matchConversa[1]);
      const { falaIdoso } = await lerCorpoJson(req);
      if (!falaIdoso || !String(falaIdoso).trim()) {
        return enviarJson(res, 400, { erro: 'A fala do idoso nao pode estar vazia.' });
      }
      const resposta = await processarInteracaoIdoso({ idosoId, falaIdoso: String(falaIdoso).trim() });
      return enviarJson(res, 200, resposta);
    }

    const matchSessoes = pathname.match(/^\/api\/idosos\/(\d+)\/sessoes$/);
    if (matchSessoes && req.method === 'GET') {
      const usuario = validarToken(req);
      if (!usuario) return enviarJson(res, 401, { erro: 'Nao autenticado.' });
      const idosoId = Number(matchSessoes[1]);
      const sessoes = db.prepare('SELECT * FROM sessoes_voz WHERE idoso_id = ? ORDER BY id DESC LIMIT 25').all(idosoId);
      return enviarJson(res, 200, sessoes);
    }

    const matchEsquecimento = pathname.match(/^\/api\/idosos\/(\d+)\/esquecimento$/);
    if (matchEsquecimento && req.method === 'DELETE') {
      const usuario = validarToken(req);
      if (!usuario) return enviarJson(res, 401, { erro: 'Nao autenticado.' });
      const idosoId = Number(matchEsquecimento[1]);
      const removido = exercerDireitoEsquecimento(idosoId);
      if (!removido) {
        return enviarJson(res, 404, { erro: 'Registro nao encontrado para exclusao.' });
      }
      return enviarJson(res, 200, {
        mensagem: 'Direito ao Esquecimento aplicado: perfil, memorias, sessoes e amostras vocais apagados permanentemente.'
      });
    }

    let filePath = pathname === '/' ? '/index.html' : pathname;
    const fullPath = path.join(__dirname, '..', 'public', filePath);
    const publicRoot = path.join(__dirname, '..', 'public');

    if (!fullPath.startsWith(publicRoot)) {
      return enviarJson(res, 403, { erro: 'Acesso negado.' });
    }

    if (fs.existsSync(fullPath) && fs.statSync(fullPath).isFile()) {
      const ext = path.extname(fullPath);
      res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
      return fs.createReadStream(fullPath).pipe(res);
    }

    return enviarJson(res, 404, { erro: 'Rota ou arquivo nao encontrado.' });
  } catch (err) {
    const status = err.statusCode || 500;
    return enviarJson(res, status, { erro: err.message || 'Erro interno no servidor.' });
  }
});

if (require.main === module) {
  server.listen(PORT, () => {
    console.log(`Servidor ECOs rodando em http://localhost:${PORT}`);
  });
}

module.exports = server;

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const db = require('./db');
const {
  PORT, LIMITE_MEMORIAS_GRATUITO, LIMITE_MINUTOS_GRATUITO, LIMITE_RESIDENTES_B2B,
  TENTATIVAS_PIN_MAX, TENTATIVAS_LOGIN_MAX, JANELA_TENTATIVAS_MS
} = require('./config');
const { criptografar, descriptografar } = require('./cripto');
const { hashSenha, verificarSenha, precisaMigrar } = require('./senha');
const { gerarToken, gerarTokenIdoso, validarToken, encerrarToken } = require('./auth');
const { estaBloqueado, registrarFalha, limparFalhas } = require('./seguranca');
const { registrarAmostraVocal, obterPerfilVocalAtivo } = require('./services/clonagem');
const { processarInteracaoIdoso, exercerDireitoEsquecimento } = require('./services/orquestrador');

const PUBLIC_ROOT = path.join(__dirname, '..', 'public');
const CATEGORIAS_MEMORIA = ['afetiva', 'cotidiano', 'marcante'];
const PLANOS_IDOSO = ['freemium', 'premium'];

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png'
};

const CABECALHOS_SEGURANCA = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'"
};

function enviarJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...CABECALHOS_SEGURANCA
  });
  res.end(JSON.stringify(payload));
}

function erro(res, statusCode, mensagem) {
  return enviarJson(res, statusCode, { erro: mensagem });
}

function lerCorpoJson(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    let tamanho = 0;
    const LIMITE = 25 * 1024 * 1024; // suporta amostra de voz de ate 15 MB em base64
    req.on('data', chunk => {
      tamanho += chunk.length;
      if (tamanho > LIMITE) {
        const err = new Error('Payload muito grande.');
        err.statusCode = 413;
        reject(err);
        req.destroy();
        return;
      }
      body += chunk.toString();
    });
    req.on('end', () => {
      if (!body) return resolve({});
      try {
        resolve(JSON.parse(body));
      } catch {
        const err = new Error('JSON invalido.');
        err.statusCode = 400;
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function ipDoCliente(req) {
  return req.socket.remoteAddress || 'desconhecido';
}

function texto(valor, max) {
  if (typeof valor !== 'string') return '';
  return valor.trim().slice(0, max);
}

// Familiar autenticado (token de idoso nao serve para rotas de familia).
function exigirFamiliar(req, res) {
  const usuario = validarToken(req);
  if (!usuario || usuario.perfil === 'idoso') {
    erro(res, 401, 'Autenticacao obrigatoria.');
    return null;
  }
  return usuario;
}

// Familiar dono do idoso. Responde 404 (nao 403) para nao revelar a existencia do registro.
function exigirFamiliarDoIdoso(req, res, idosoId) {
  const usuario = exigirFamiliar(req, res);
  if (!usuario) return null;
  const dono = db.prepare('SELECT id FROM idosos WHERE id = ? AND familiar_id = ?').get(idosoId, usuario.id);
  if (!dono) {
    erro(res, 404, 'Idoso nao encontrado.');
    return null;
  }
  return usuario;
}

function hashSenhaSeguro(senha) {
  return hashSenha(senha);
}

function inicializarDadosDemo() {
  const existeFamiliar = db.prepare('SELECT id FROM familiares LIMIT 1').get();
  if (existeFamiliar) return;

  const fam1 = db.prepare('INSERT INTO familiares (nome, email, senha_hash, perfil) VALUES (?, ?, ?, ?)').run(
    'Iara Matias', 'familia@ecos.com.br', hashSenhaSeguro('123456'), 'familiar'
  );
  const fam2 = db.prepare('INSERT INTO familiares (nome, email, senha_hash, perfil) VALUES (?, ?, ?, ?)').run(
    'Dra. Camila Souza (ILPI Vida Plena)', 'clinica@ecos.com.br', hashSenhaSeguro('123456'), 'cuidador_b2b'
  );

  const inserirIdoso = db.prepare(`
    INSERT INTO idosos (familiar_id, nome, idade, codigo_acesso, ente_querido, parentesco, plano)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  const idoso1 = inserirIdoso.run(fam1.lastInsertRowid, 'Dona Helena', 78, '1020', 'Seu Antônio', 'Esposo', 'premium');
  const idoso2 = inserirIdoso.run(fam1.lastInsertRowid, 'Seu Joaquim', 84, '3040', 'Dona Clara', 'Esposa', 'freemium');
  const idoso3 = inserirIdoso.run(fam2.lastInsertRowid, 'Dona Tereza', 81, '5060', 'Mariana', 'Filha', 'b2b');

  const inserirMemoria = db.prepare('INSERT INTO memorias (idoso_id, titulo, conteudo_cripto, categoria) VALUES (?, ?, ?, ?)');
  inserirMemoria.run(idoso1.lastInsertRowid, 'Nossas tardes na Orla de Atalaia',
    criptografar('Tomávamos água de coco vendo o pôr do sol em Aracaju enquanto ouvíamos Luiz Gonzaga.'), 'afetiva');
  inserirMemoria.run(idoso1.lastInsertRowid, 'O jardim de rosas da varanda',
    criptografar('Você cuidava das rosas todas as manhãs com o regador azul antes do café com bolo de milho.'), 'cotidiano');
  inserirMemoria.run(idoso2.lastInsertRowid, 'Pescaria no Rio São Francisco',
    criptografar('Saíamos bem cedo de barco em Piranhas e voltávamos para almoçar peixada fresca.'), 'afetiva');
  inserirMemoria.run(idoso3.lastInsertRowid, 'Formatura na praça',
    criptografar('Você me deu um abraço apertado e disse que tinha muito orgulho da nossa família.'), 'marcante');
}

function gerarCodigoAcessoUnico() {
  for (let tentativa = 0; tentativa < 100; tentativa++) {
    const codigo = String(crypto.randomInt(1000, 10000));
    const row = db.prepare('SELECT id FROM idosos WHERE codigo_acesso = ?').get(codigo);
    if (!row) return codigo;
  }
  const err = new Error('Nao foi possivel gerar um PIN livre. Informe um PIN manualmente.');
  err.statusCode = 409;
  throw err;
}

inicializarDadosDemo();

const server = http.createServer(async (req, res) => {
  const urlObj = new URL(req.url, 'http://localhost');
  const pathname = urlObj.pathname;

  try {
    if (pathname === '/api/health' && req.method === 'GET') {
      return enviarJson(res, 200, { status: 'online', sistema: 'ECOs MVP', versao: '3.1.0' });
    }

    // ---------- Autenticacao do familiar ----------
    if (pathname === '/api/auth/login' && req.method === 'POST') {
      const ip = ipDoCliente(req);
      if (estaBloqueado(`login:${ip}`, TENTATIVAS_LOGIN_MAX, JANELA_TENTATIVAS_MS)) {
        return erro(res, 429, 'Muitas tentativas de login. Aguarde alguns minutos.');
      }
      const { email, senha } = await lerCorpoJson(req);
      const emailNorm = texto(email, 254).toLowerCase();
      const user = db.prepare('SELECT * FROM familiares WHERE email = ?').get(emailNorm);
      if (!user || !verificarSenha(String(senha || ''), user.senha_hash)) {
        registrarFalha(`login:${ip}`, JANELA_TENTATIVAS_MS);
        return erro(res, 401, 'E-mail ou senha incorretos.');
      }
      limparFalhas(`login:${ip}`);
      if (precisaMigrar(user.senha_hash)) {
        db.prepare('UPDATE familiares SET senha_hash = ? WHERE id = ?').run(hashSenhaSeguro(senha), user.id);
      }
      const token = gerarToken(user);
      return enviarJson(res, 200, {
        token,
        usuario: { id: user.id, nome: user.nome, email: user.email, perfil: user.perfil }
      });
    }

    if (pathname === '/api/auth/cadastro' && req.method === 'POST') {
      const { nome, email, senha } = await lerCorpoJson(req);
      const nomeNorm = texto(nome, 120);
      const emailNorm = texto(email, 254).toLowerCase();
      if (!nomeNorm || !emailNorm || !senha) {
        return erro(res, 400, 'Nome, e-mail e senha sao obrigatorios.');
      }
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(emailNorm)) {
        return erro(res, 400, 'Informe um e-mail valido.');
      }
      if (String(senha).length < 8) {
        return erro(res, 400, 'A senha deve ter no minimo 8 caracteres.');
      }
      // Contas institucionais (B2B) nao sao criadas por autocadastro: exigem validacao comercial.
      try {
        const info = db.prepare('INSERT INTO familiares (nome, email, senha_hash, perfil) VALUES (?, ?, ?, ?)').run(
          nomeNorm, emailNorm, hashSenhaSeguro(senha), 'familiar'
        );
        const usuario = { id: Number(info.lastInsertRowid), nome: nomeNorm, email: emailNorm, perfil: 'familiar' };
        return enviarJson(res, 201, { token: gerarToken(usuario), usuario });
      } catch {
        return erro(res, 409, 'Nao foi possivel concluir o cadastro com este e-mail.');
      }
    }

    if (pathname === '/api/auth/me' && req.method === 'GET') {
      const usuario = validarToken(req);
      if (!usuario) return erro(res, 401, 'Sessao expirada ou nao autenticada.');
      return enviarJson(res, 200, { usuario: { id: usuario.id, nome: usuario.nome, email: usuario.email, perfil: usuario.perfil } });
    }

    if (pathname === '/api/auth/logout' && req.method === 'POST') {
      encerrarToken(req);
      return enviarJson(res, 200, { mensagem: 'Sessao encerrada.' });
    }

    // ---------- Acesso do idoso por PIN ----------
    if (pathname === '/api/idoso/acesso' && req.method === 'POST') {
      const ip = ipDoCliente(req);
      if (estaBloqueado(`pin:${ip}`, TENTATIVAS_PIN_MAX, JANELA_TENTATIVAS_MS)) {
        return erro(res, 429, 'Muitas tentativas incorretas. Peça ajuda ao seu familiar.');
      }
      const { codigoAcesso } = await lerCorpoJson(req);
      const codigo = String(codigoAcesso || '').trim();
      const idoso = /^\d{4}$/.test(codigo)
        ? db.prepare('SELECT * FROM idosos WHERE codigo_acesso = ?').get(codigo)
        : null;
      if (!idoso) {
        registrarFalha(`pin:${ip}`, JANELA_TENTATIVAS_MS);
        return erro(res, 404, 'Codigo PIN nao encontrado. Verifique com seu familiar.');
      }
      limparFalhas(`pin:${ip}`);
      return enviarJson(res, 200, {
        token: gerarTokenIdoso(idoso),
        idoso: {
          id: idoso.id,
          nome: idoso.nome,
          enteQuerido: idoso.ente_querido,
          parentesco: idoso.parentesco,
          plano: idoso.plano,
          vozClonadaAtiva: false
        }
      });
    }

    // ---------- Idosos (familiar) ----------
    if (pathname === '/api/idosos' && req.method === 'GET') {
      const usuario = exigirFamiliar(req, res);
      if (!usuario) return;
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
      const usuario = exigirFamiliar(req, res);
      if (!usuario) return;
      const { nome, idade, enteQuerido, parentesco, plano, codigoAcesso } = await lerCorpoJson(req);
      const nomeNorm = texto(nome, 120);
      const enteNorm = texto(enteQuerido, 120);
      const parentescoNorm = texto(parentesco, 60);
      if (!nomeNorm || !enteNorm || !parentescoNorm) {
        return erro(res, 400, 'Nome do idoso, ente querido e parentesco sao obrigatorios.');
      }
      const idadeNum = Number(idade);
      if (!Number.isInteger(idadeNum) || idadeNum < 50 || idadeNum > 120) {
        return erro(res, 400, 'A idade deve estar entre 50 e 120 anos.');
      }

      if (usuario.perfil === 'cuidador_b2b') {
        const total = db.prepare('SELECT COUNT(*) AS qtd FROM idosos WHERE familiar_id = ?').get(usuario.id).qtd;
        if (total >= LIMITE_RESIDENTES_B2B) {
          return erro(res, 403, `Limite de ${LIMITE_RESIDENTES_B2B} residentes do pacote institucional B2B atingido.`);
        }
      }

      let pin;
      if (codigoAcesso !== undefined && codigoAcesso !== '') {
        if (!/^\d{4}$/.test(String(codigoAcesso))) return erro(res, 400, 'O PIN deve ter 4 digitos.');
        pin = String(codigoAcesso);
      } else {
        pin = gerarCodigoAcessoUnico();
      }

      const planoFinal = usuario.perfil === 'cuidador_b2b'
        ? 'b2b'
        : (PLANOS_IDOSO.includes(plano) ? plano : 'freemium');

      try {
        const info = db.prepare(`
          INSERT INTO idosos (familiar_id, nome, idade, codigo_acesso, ente_querido, parentesco, plano)
          VALUES (?, ?, ?, ?, ?, ?, ?)
        `).run(usuario.id, nomeNorm, idadeNum, pin, enteNorm, parentescoNorm, planoFinal);
        const criado = db.prepare('SELECT * FROM idosos WHERE id = ?').get(info.lastInsertRowid);
        return enviarJson(res, 201, criado);
      } catch {
        return erro(res, 409, 'Este PIN ja esta em uso. Escolha outro.');
      }
    }

    const matchPlano = pathname.match(/^\/api\/idosos\/(\d+)\/plano$/);
    if (matchPlano && req.method === 'PATCH') {
      const idosoId = Number(matchPlano[1]);
      const usuario = exigirFamiliarDoIdoso(req, res, idosoId);
      if (!usuario) return;
      const { plano } = await lerCorpoJson(req);
      if (!PLANOS_IDOSO.includes(plano)) {
        return erro(res, 400, 'Plano invalido. Use "freemium" ou "premium".');
      }
      db.prepare('UPDATE idosos SET plano = ? WHERE id = ?').run(plano, idosoId);
      const atualizado = db.prepare('SELECT * FROM idosos WHERE id = ?').get(idosoId);
      return enviarJson(res, 200, {
        ...atualizado,
        aviso: 'Pagamento ainda nao integrado nesta versao. A alteracao de plano e apenas para demonstracao.'
      });
    }

    // ---------- Memorias ----------
    const matchMemorias = pathname.match(/^\/api\/idosos\/(\d+)\/memorias$/);
    if (matchMemorias && req.method === 'GET') {
      const idosoId = Number(matchMemorias[1]);
      if (!exigirFamiliarDoIdoso(req, res, idosoId)) return;
      const rows = db.prepare('SELECT * FROM memorias WHERE idoso_id = ? ORDER BY id DESC').all(idosoId);
      return enviarJson(res, 200, rows.map(r => ({
        id: r.id,
        idosoId: r.idoso_id,
        titulo: r.titulo,
        conteudo: descriptografar(r.conteudo_cripto),
        categoria: r.categoria,
        criadoEm: r.criado_em
      })));
    }

    if (matchMemorias && req.method === 'POST') {
      const idosoId = Number(matchMemorias[1]);
      const usuario = exigirFamiliarDoIdoso(req, res, idosoId);
      if (!usuario) return;
      const idoso = db.prepare('SELECT * FROM idosos WHERE id = ?').get(idosoId);
      const total = db.prepare('SELECT COUNT(*) AS qtd FROM memorias WHERE idoso_id = ?').get(idosoId).qtd;
      if (idoso.plano === 'freemium' && total >= LIMITE_MEMORIAS_GRATUITO) {
        return erro(res, 403, `Limite de ${LIMITE_MEMORIAS_GRATUITO} memorias do plano gratuito atingido. Faca upgrade para Premium.`);
      }
      const { titulo, conteudo, categoria } = await lerCorpoJson(req);
      const tituloNorm = texto(titulo, 120);
      const conteudoNorm = texto(conteudo, 2000);
      if (!tituloNorm || !conteudoNorm) {
        return erro(res, 400, 'Titulo e conteudo da memoria sao obrigatorios.');
      }
      const categoriaNorm = CATEGORIAS_MEMORIA.includes(categoria) ? categoria : 'afetiva';
      const info = db.prepare(
        'INSERT INTO memorias (idoso_id, titulo, conteudo_cripto, categoria) VALUES (?, ?, ?, ?)'
      ).run(idosoId, tituloNorm, criptografar(conteudoNorm), categoriaNorm);
      return enviarJson(res, 201, {
        id: Number(info.lastInsertRowid),
        idosoId,
        titulo: tituloNorm,
        conteudo: conteudoNorm,
        categoria: categoriaNorm
      });
    }

    const matchMemoriaDelete = pathname.match(/^\/api\/idosos\/(\d+)\/memorias\/(\d+)$/);
    if (matchMemoriaDelete && req.method === 'DELETE') {
      const idosoId = Number(matchMemoriaDelete[1]);
      const memoriaId = Number(matchMemoriaDelete[2]);
      if (!exigirFamiliarDoIdoso(req, res, idosoId)) return;
      const info = db.prepare('DELETE FROM memorias WHERE id = ? AND idoso_id = ?').run(memoriaId, idosoId);
      if (Number(info.changes) === 0) return erro(res, 404, 'Memoria nao encontrada.');
      return enviarJson(res, 200, { mensagem: 'Memoria removida com sucesso.' });
    }

    // ---------- Amostra de voz ----------
    const matchVoz = pathname.match(/^\/api\/idosos\/(\d+)\/voz$/);
    if (matchVoz && req.method === 'POST') {
      const idosoId = Number(matchVoz[1]);
      const usuario = exigirFamiliarDoIdoso(req, res, idosoId);
      if (!usuario) return;
      const { nomeArquivo, tipoMidia, conteudoBase64, consentimentoLgpd } = await lerCorpoJson(req);
      const resultado = registrarAmostraVocal({
        idosoId,
        usuarioId: usuario.id,
        nomeArquivo,
        tipoMidia,
        conteudoBase64,
        consentimentoLgpd: consentimentoLgpd === true
      });
      return enviarJson(res, 201, resultado);
    }

    // ---------- Conversa (idoso ou familiar dono) ----------
    const matchConversa = pathname.match(/^\/api\/idosos\/(\d+)\/conversar$/);
    if (matchConversa && req.method === 'POST') {
      const idosoId = Number(matchConversa[1]);
      const sessao = validarToken(req);
      const permitido = sessao && (
        (sessao.perfil === 'idoso' && sessao.idosoId === idosoId) ||
        (sessao.perfil !== 'idoso' && db.prepare('SELECT id FROM idosos WHERE id = ? AND familiar_id = ?').get(idosoId, sessao.id))
      );
      if (!permitido) return erro(res, 401, 'Sessao invalida para esta conversa. Informe o PIN novamente.');

      const { falaIdoso } = await lerCorpoJson(req);
      const fala = texto(falaIdoso, 1000);
      if (!fala) return erro(res, 400, 'A fala do idoso nao pode estar vazia.');
      const resposta = await processarInteracaoIdoso({ idosoId, falaIdoso: fala });
      return enviarJson(res, 200, resposta);
    }

    // ---------- Sessoes e esquecimento (familiar dono) ----------
    const matchSessoes = pathname.match(/^\/api\/idosos\/(\d+)\/sessoes$/);
    if (matchSessoes && req.method === 'GET') {
      const idosoId = Number(matchSessoes[1]);
      if (!exigirFamiliarDoIdoso(req, res, idosoId)) return;
      const sessoes = db.prepare('SELECT * FROM sessoes_voz WHERE idoso_id = ? ORDER BY id DESC LIMIT 25').all(idosoId);
      return enviarJson(res, 200, sessoes);
    }

    const matchEsquecimento = pathname.match(/^\/api\/idosos\/(\d+)\/esquecimento$/);
    if (matchEsquecimento && req.method === 'DELETE') {
      const idosoId = Number(matchEsquecimento[1]);
      if (!exigirFamiliarDoIdoso(req, res, idosoId)) return;
      const removido = exercerDireitoEsquecimento(idosoId);
      if (!removido) return erro(res, 404, 'Registro nao encontrado para exclusao.');
      return enviarJson(res, 200, {
        mensagem: 'Direito ao Esquecimento aplicado: perfil, memorias, sessoes e amostras vocais apagados permanentemente.'
      });
    }

    // ---------- Arquivos estaticos ----------
    if (req.method === 'GET') {
      const relativo = pathname === '/' ? '/index.html' : pathname;
      const fullPath = path.normalize(path.join(PUBLIC_ROOT, relativo));
      if (fullPath !== PUBLIC_ROOT && !fullPath.startsWith(PUBLIC_ROOT + path.sep)) {
        return erro(res, 403, 'Acesso negado.');
      }
      if (fs.existsSync(fullPath) && fs.statSync(fullPath).isFile()) {
        const ext = path.extname(fullPath);
        res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream', ...CABECALHOS_SEGURANCA });
        return fs.createReadStream(fullPath).pipe(res);
      }
    }

    return erro(res, 404, 'Rota ou arquivo nao encontrado.');
  } catch (err) {
    if (err.statusCode && err.statusCode < 500) {
      return erro(res, err.statusCode, err.message);
    }
    console.error('[ECOs] erro interno:', err);
    return erro(res, 500, 'Erro interno no servidor.');
  }
});

if (require.main === module) {
  server.listen(PORT, () => {
    console.log(`Servidor ECOs rodando em http://localhost:${PORT}`);
  });
}

module.exports = server;

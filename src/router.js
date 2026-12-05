const { HttpErro, enviarJson, lerCorpoJson } = require('./http');
const { validarToken, validarTokenIdoso } = require('./auth');
const modelos = require('./models');

const rotas = [];

// opcoes.auth: 'familia' | 'idoso' (omitido = publica)
// opcoes.dono: nome do parametro com o id do idoso; exige que o usuario logado seja o responsavel por ele
function rota(metodo, padrao, opcoes, handler) {
  const nomes = [];
  const regex = new RegExp('^' + padrao.replace(/:([a-zA-Z]+)/g, (_, n) => {
    nomes.push(n);
    return '(\\d+)';
  }) + '$');
  rotas.push({ metodo, regex, nomes, opcoes: opcoes || {}, handler });
}

async function despachar(req, res, pathname) {
  let existeCaminho = false;
  for (const r of rotas) {
    const m = pathname.match(r.regex);
    if (!m) continue;
    existeCaminho = true;
    if (r.metodo !== req.method) continue;

    const params = {};
    r.nomes.forEach((n, i) => { params[n] = Number(m[i + 1]); });
    const ctx = { req, res, params, ip: req.socket.remoteAddress || 'desconhecido' };

    if (r.opcoes.auth === 'familia') {
      ctx.usuario = validarToken(req);
      if (!ctx.usuario) throw new HttpErro(401, 'Sessao expirada ou nao autenticada.');
      if (r.opcoes.dono) {
        ctx.idoso = modelos.idosos.doUsuario(params[r.opcoes.dono], ctx.usuario.id);
        if (!ctx.idoso) throw new HttpErro(404, 'Idoso nao encontrado.');
      }
    } else if (r.opcoes.auth === 'idoso') {
      const sessao = validarTokenIdoso(req);
      if (!sessao) throw new HttpErro(401, 'Acesso do idoso expirado. Digite o PIN novamente.');
      if (sessao.idosoId !== params.id) throw new HttpErro(403, 'Acesso negado a este perfil.');
      ctx.idoso = modelos.idosos.porId(params.id);
      if (!ctx.idoso) throw new HttpErro(404, 'Perfil do idoso nao encontrado.');
    }

    ctx.body = ['POST', 'PATCH', 'PUT'].includes(req.method) ? await lerCorpoJson(req) : {};
    const resultado = await r.handler(ctx);
    const [status, payload, extra] = resultado;
    return enviarJson(res, status, payload, extra);
  }
  if (existeCaminho) throw new HttpErro(405, 'Metodo nao permitido.');
  return false;
}

module.exports = { rota, despachar };

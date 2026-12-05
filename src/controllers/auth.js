const modelos = require('../models');
const { HttpErro } = require('../http');
const { hashSenha, verificarSenha, precisaMigrar } = require('../senha');
const { gerarToken, validarToken, encerrarToken, gerarTokenIdoso } = require('../auth');
const { criarLimitador } = require('../limitador');
const { texto } = require('../validacao');
const { obterPerfilVocalAtivo } = require('../services/clonagem');

const limiteLogin = criarLimitador();
const limitePin = criarLimitador();
const SENHA_FALSA = hashSenha('senha-falsa-para-igualar-tempo');

function bloquear(segundos) {
  throw new HttpErro(429, `Muitas tentativas. Tente novamente em ${Math.ceil(segundos / 60)} minuto(s).`, { retryAfter: segundos });
}

function publico(u) {
  return { id: u.id, nome: u.nome, email: u.email, perfil: u.perfil };
}

function login({ body, ip }) {
  const email = String(body.email || '').trim().toLowerCase();
  const chave = `${ip}|${email}`;
  const espera = limiteLogin.segundosRestantes(chave);
  if (espera) bloquear(espera);

  const user = modelos.usuarios.porEmail(email);
  const ok = verificarSenha(body.senha, user ? user.senha_hash : SENHA_FALSA) && Boolean(user);
  if (!ok) {
    limiteLogin.registrarFalha(chave);
    throw new HttpErro(401, 'E-mail ou senha incorretos.');
  }
  limiteLogin.limpar(chave);
  if (precisaMigrar(user.senha_hash)) modelos.usuarios.atualizarHash(user.id, hashSenha(body.senha));
  return [200, { token: gerarToken(user), usuario: publico(user) }];
}

function cadastro({ body }) {
  const nome = texto(body.nome, 'Nome', { max: 80 });
  const email = texto(body.email, 'E-mail', { max: 120 }).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpErro(400, 'E-mail invalido.');
  const senha = String(body.senha || '');
  if (senha.length < 6) throw new HttpErro(400, 'A senha deve ter no minimo 6 caracteres.');
  if (senha.length > 128) throw new HttpErro(400, 'A senha excede 128 caracteres.');
  const perfil = body.perfil === 'cuidador_b2b' ? 'cuidador_b2b' : 'familiar';

  if (modelos.usuarios.porEmail(email)) throw new HttpErro(409, 'Este e-mail ja possui cadastro.');
  const id = modelos.usuarios.criar({ nome, email, senhaHash: hashSenha(senha), perfil });
  const usuario = { id, nome, email, perfil };
  return [201, { token: gerarToken(usuario), usuario }];
}

function me({ req }) {
  const usuario = validarToken(req);
  if (!usuario) throw new HttpErro(401, 'Sessao expirada ou nao autenticada.');
  return [200, { usuario: publico(usuario) }];
}

function logout({ req }) {
  encerrarToken(req);
  return [200, { mensagem: 'Sessao encerrada.' }];
}

// Acesso do idoso por PIN: emite um token restrito ao proprio perfil.
function acessoIdoso({ body, ip }) {
  const espera = limitePin.segundosRestantes(ip);
  if (espera) bloquear(espera);

  const pin = String(body.codigoAcesso || '').trim();
  const idoso = /^\d{4}$/.test(pin) ? modelos.idosos.porPin(pin) : null;
  if (!idoso) {
    limitePin.registrarFalha(ip);
    throw new HttpErro(404, 'Codigo PIN nao encontrado. Verifique com seu familiar.');
  }
  limitePin.limpar(ip);
  const temVoz = idoso.plano !== 'freemium' && Boolean(obterPerfilVocalAtivo(idoso.id));
  return [200, {
    token: gerarTokenIdoso(idoso),
    idoso: {
      id: idoso.id,
      nome: idoso.nome,
      idade: idoso.idade,
      enteQuerido: idoso.ente_querido,
      parentesco: idoso.parentesco,
      plano: idoso.plano,
      vozClonadaAtiva: temVoz
    }
  }];
}

module.exports = { login, cadastro, me, logout, acessoIdoso };

const crypto = require('crypto');
const modelos = require('../models');
const { HttpErro } = require('../http');
const { texto, inteiro } = require('../validacao');
const { obterPerfilVocalAtivo } = require('../services/clonagem');
const {
  LIMITE_MINUTOS_GRATUITO, LIMITE_MEMORIAS_GRATUITO, LIMITE_RESIDENTES_B2B
} = require('../config');

function gerarPinUnico() {
  for (let i = 0; i < 200; i++) {
    const pin = String(crypto.randomInt(1000, 10000));
    if (!modelos.idosos.pinExiste(pin)) return pin;
  }
  throw new HttpErro(503, 'Nao foi possivel gerar um PIN disponivel.');
}

function planoPermitido(usuario, plano) {
  if (usuario.perfil === 'cuidador_b2b') return 'b2b';
  return plano === 'freemium' ? 'freemium' : 'premium';
}

function listar({ usuario }) {
  const lista = modelos.idosos.listar(usuario.id).map(i => ({
    ...i,
    limiteMinutos: i.plano === 'freemium' ? LIMITE_MINUTOS_GRATUITO : null,
    limiteMemorias: i.plano === 'freemium' ? LIMITE_MEMORIAS_GRATUITO : null,
    minutosUsadosMes: modelos.minutosUsadosNoMes(i.id),
    perfilVocal: obterPerfilVocalAtivo(i.id)
  }));
  return [200, lista];
}

function dadosPerfil(body) {
  return {
    nome: texto(body.nome, 'Nome do idoso', { min: 2, max: 80 }),
    idade: inteiro(body.idade ?? 75, 'Idade', { min: 50, max: 120 }),
    enteQuerido: texto(body.enteQuerido, 'Ente querido', { max: 60 }),
    parentesco: texto(body.parentesco, 'Parentesco', { max: 40 })
  };
}

function criar({ usuario, body }) {
  const d = dadosPerfil(body);
  if (usuario.perfil === 'cuidador_b2b' && modelos.idosos.contar(usuario.id) >= LIMITE_RESIDENTES_B2B) {
    throw new HttpErro(403, `Limite de ${LIMITE_RESIDENTES_B2B} residentes do pacote institucional B2B atingido.`);
  }
  const pinInformado = body.codigoAcesso && /^\d{4}$/.test(String(body.codigoAcesso)) ? String(body.codigoAcesso) : null;
  if (pinInformado && modelos.idosos.pinExiste(pinInformado)) {
    throw new HttpErro(409, 'Codigo PIN ja esta em uso por outro idoso.');
  }
  const id = modelos.idosos.criar({
    ...d,
    usuarioId: usuario.id,
    pin: pinInformado || gerarPinUnico(),
    plano: planoPermitido(usuario, body.plano)
  });
  return [201, modelos.idosos.porId(id)];
}

function atualizar({ idoso, body }) {
  const d = dadosPerfil({ idade: idoso.idade, ...body });
  modelos.idosos.atualizar(idoso.id, d);
  return [200, modelos.idosos.porId(idoso.id)];
}

function alterarPlano({ usuario, idoso, body }) {
  if (usuario.perfil === 'cuidador_b2b') {
    throw new HttpErro(403, 'Contas institucionais usam o plano B2B e nao podem trocar de plano.');
  }
  if (!['freemium', 'premium'].includes(body.plano)) {
    throw new HttpErro(400, 'Plano invalido. Use freemium ou premium.');
  }
  modelos.idosos.definirPlano(idoso.id, body.plano);
  return [200, modelos.idosos.porId(idoso.id)];
}

function esquecimento({ idoso }) {
  if (!modelos.idosos.esquecer(idoso.id)) throw new HttpErro(404, 'Registro nao encontrado para exclusao.');
  return [200, {
    mensagem: 'Direito ao Esquecimento aplicado: perfil, memorias, familiares, sessoes e amostras vocais apagados permanentemente.'
  }];
}

module.exports = { listar, criar, atualizar, alterarPlano, esquecimento };

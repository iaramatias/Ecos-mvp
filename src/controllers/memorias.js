const modelos = require('../models');
const { HttpErro } = require('../http');
const { texto } = require('../validacao');
const { LIMITE_MEMORIAS_GRATUITO } = require('../config');

const CATEGORIAS = ['afetiva', 'cotidiano', 'marcante'];

const listar = ({ idoso }) => [200, modelos.memorias.listar(idoso.id)];

function criar({ idoso, body }) {
  if (idoso.plano === 'freemium' && modelos.memorias.contar(idoso.id) >= LIMITE_MEMORIAS_GRATUITO) {
    throw new HttpErro(403, `Limite de ${LIMITE_MEMORIAS_GRATUITO} memorias do plano gratuito atingido. Faca upgrade para Premium.`);
  }
  const titulo = texto(body.titulo, 'Titulo da memoria', { max: 120 });
  const conteudo = texto(body.conteudo, 'Conteudo da memoria', { max: 2000 });
  const categoria = CATEGORIAS.includes(body.categoria) ? body.categoria : 'afetiva';
  const id = modelos.memorias.criar({ idosoId: idoso.id, titulo, conteudo, categoria });
  return [201, { id, idosoId: idoso.id, titulo, conteudo, categoria }];
}

function remover({ idoso, params }) {
  if (!modelos.memorias.remover(params.mid, idoso.id)) throw new HttpErro(404, 'Memoria nao encontrada.');
  return [200, { mensagem: 'Memoria removida com sucesso.' }];
}

// Arvore/perfil familiar
const listarParentes = ({ idoso }) => [200, modelos.parentes.listar(idoso.id)];

function criarParente({ idoso, body }) {
  const nome = texto(body.nome, 'Nome do familiar', { max: 80 });
  const parentesco = texto(body.parentesco, 'Parentesco', { max: 40 });
  const falecido = Boolean(body.falecido);
  const id = modelos.parentes.criar({ idosoId: idoso.id, nome, parentesco, falecido });
  return [201, { id, nome, parentesco, falecido }];
}

function removerParente({ idoso, params }) {
  if (!modelos.parentes.remover(params.pid, idoso.id)) throw new HttpErro(404, 'Familiar nao encontrado.');
  return [200, { mensagem: 'Familiar removido.' }];
}

module.exports = { listar, criar, remover, listarParentes, criarParente, removerParente };

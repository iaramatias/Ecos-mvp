function analisarEmocao(texto) {
  const t = (texto || '').toLowerCase();
  if (t.includes('cadê') || t.includes('cade') || t.includes('onde está') || t.includes('procurando') || t.includes('sumiu') || t.includes('perdido')) {
    return 'desorientacao';
  }
  if (t.includes('saudade') || t.includes('triste') || t.includes('sozinho') || t.includes('chorando') || t.includes('medo') || t.includes('morreu')) {
    return 'luto_ansiedade';
  }
  return 'acolhimento';
}

async function gerarRespostaEmpatica({ nomeIdoso, enteQuerido, parentesco, falaIdoso, memorias }) {
  const emocao = analisarEmocao(falaIdoso);
  const memoriaSelecionada = memorias.length > 0
    ? memorias[Math.floor(Math.random() * memorias.length)]
    : null;

  const trechoMemoria = memoriaSelecionada
    ? `Lembra de ${memoriaSelecionada.titulo}? ${memoriaSelecionada.conteudo}`
    : `Lembra das nossas tardes tranquilas conversando e tomando café juntos?`;

  let prefixo = `Oi, ${nomeIdoso}, meu bem. Aqui é ${enteQuerido}, estou bem aqui com você.`;

  if (emocao === 'desorientacao') {
    prefixo = `Calma, ${nomeIdoso}, respira fundo comigo. Eu estou aqui pertinho cuidando de você, não precisa ter pressa nem preocupação.`;
  } else if (emocao === 'luto_ansiedade') {
    prefixo = `Eu sei que o coração aperta às vezes, ${nomeIdoso}, mas o nosso amor e as nossas lembranças nunca vão embora.`;
  }

  const resposta = `${prefixo} ${trechoMemoria} Me conta o que você mais gostava naquele momento.`;

  return {
    texto: resposta,
    emocao,
    enteQuerido,
    parentesco
  };
}

module.exports = { gerarRespostaEmpatica, analisarEmocao };

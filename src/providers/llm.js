function analisarEmocao(texto) {
  const t = (texto || '').toLowerCase();
  if (
    t.includes('cadê') ||
    t.includes('cade') ||
    t.includes('onde está') ||
    t.includes('onde esta') ||
    t.includes('procurando') ||
    t.includes('sumiu') ||
    t.includes('perdido') ||
    t.includes('quando volta')
  ) {
    return 'desorientacao';
  }
  if (
    t.includes('saudade') ||
    t.includes('triste') ||
    t.includes('sozinho') ||
    t.includes('sozinha') ||
    t.includes('chorando') ||
    t.includes('medo') ||
    t.includes('morreu') ||
    t.includes('partiu') ||
    t.includes('falta')
  ) {
    return 'luto_ansiedade';
  }
  return 'acolhimento';
}

function selecionarMemoriaRelevante(falaIdoso, memorias) {
  if (!memorias || memorias.length === 0) return null;
  const palavras = (falaIdoso || '')
    .toLowerCase()
    .split(/\W+/)
    .filter(p => p.length > 3);

  for (const mem of memorias) {
    const alvo = `${mem.titulo} ${mem.conteudo}`.toLowerCase();
    if (palavras.some(p => alvo.includes(p))) {
      return mem;
    }
  }
  return memorias[Math.floor(Math.random() * memorias.length)];
}

async function gerarRespostaEmpatica({ nomeIdoso, enteQuerido, parentesco, falaIdoso, memorias }) {
  const emocao = analisarEmocao(falaIdoso);
  const memoriaSelecionada = selecionarMemoriaRelevante(falaIdoso, memorias);

  const trechoMemoria = memoriaSelecionada
    ? `Lembra de ${memoriaSelecionada.titulo}? ${memoriaSelecionada.conteudo}`
    : `Lembra das nossas tardes tranquilas conversando e tomando café juntos?`;

  let validacaoEmocional = `Oi, ${nomeIdoso}, meu bem. Aqui é ${enteQuerido}, que alegria ouvir sua voz.`;

  if (emocao === 'desorientacao') {
    validacaoEmocional = `Calma, ${nomeIdoso}, respira fundo comigo. Eu estou aqui pertinho cuidando de você, não precisa ter pressa nem preocupação.`;
  } else if (emocao === 'luto_ansiedade') {
    validacaoEmocional = `Eu sei que o coração aperta de saudade às vezes, ${nomeIdoso}, mas o nosso amor e as nossas lembranças continuam vivos aqui com você.`;
  }

  const resposta = `${validacaoEmocional} ${trechoMemoria} Me conta o que você mais gostava naquele momento.`;

  return {
    texto: resposta,
    simulado: true,
    emocao,
    enteQuerido,
    parentesco,
    memoriaReferenciada: memoriaSelecionada ? memoriaSelecionada.titulo : 'Lembrança afetiva geral'
  };
}

module.exports = { gerarRespostaEmpatica, analisarEmocao };

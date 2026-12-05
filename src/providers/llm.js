const { ANTHROPIC_API_KEY, LLM_MODEL, LLM_TIMEOUT_MS } = require('../config');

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

// Prompt dinamico montado com o contexto familiar (Documentacao 1.3, passo 2).
function montarPrompt({ nomeIdoso, enteQuerido, parentesco, falaIdoso, memorias, parentes, historico, emocao, memoriaSelecionada }) {
  const vivos = (parentes || []).filter(p => !p.falecido).map(p => `${p.nome} (${p.parentesco})`);
  const listaMemorias = (memorias || []).slice(0, 8).map(m => `- ${m.titulo}: ${m.conteudo}`).join('\n') || '- (nenhuma cadastrada)';
  const conversa = (historico || []).map(h => `Idoso: ${h.fala_idoso}\n${enteQuerido}: ${h.resposta_ia}`).join('\n');

  const system = [
    `Voce interpreta ${enteQuerido} (${parentesco} de ${nomeIdoso}), falando com carinho em portugues do Brasil com uma pessoa idosa com perda de memoria.`,
    'Objetivo: acolher, validar o sentimento, e levar a conversa para uma lembranca feliz. Evite qualquer choque emocional.',
    'Regras: no maximo 3 frases curtas e simples; tom calmo e afetuoso; use APENAS fatos das memorias fornecidas, sem inventar historias;',
    'nunca de detalhes sobre a morte nem diga que a pessoa voltara; se perguntarem onde esta ou quando volta, acolha e redirecione sem mentir de forma explicita;',
    'termine com uma pergunta leve sobre a lembranca; se houver sinal de dor fisica, queda ou emergencia, peca com carinho que chame um familiar ou cuidador agora.'
  ].join(' ');

  const usuario = [
    `Estado emocional detectado: ${emocao}.`,
    `Memorias cadastradas pela familia:\n${listaMemorias}`,
    memoriaSelecionada ? `Memoria sugerida para esta resposta: ${memoriaSelecionada.titulo}.` : '',
    vivos.length ? `Familiares vivos que podem ser mencionados: ${vivos.join(', ')}.` : '',
    conversa ? `Conversa recente:\n${conversa}` : '',
    `Fala atual de ${nomeIdoso}: "${falaIdoso}"`
  ].filter(Boolean).join('\n\n');

  return { system, usuario };
}

async function chamarApiLLM({ system, usuario }) {
  const resp = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-api-key': ANTHROPIC_API_KEY,
      'anthropic-version': '2023-06-01'
    },
    body: JSON.stringify({
      model: LLM_MODEL,
      max_tokens: 300,
      system,
      messages: [{ role: 'user', content: usuario }]
    }),
    signal: AbortSignal.timeout(LLM_TIMEOUT_MS)
  });
  if (!resp.ok) throw new Error(`LLM HTTP ${resp.status}`);
  const dados = await resp.json();
  const t = (dados.content || []).filter(b => b.type === 'text').map(b => b.text).join(' ').trim();
  if (!t) throw new Error('Resposta vazia do LLM');
  return t;
}

function respostaPorRegras({ nomeIdoso, enteQuerido, emocao, memoriaSelecionada }) {
  const trechoMemoria = memoriaSelecionada
    ? `Lembra de ${memoriaSelecionada.titulo}? ${memoriaSelecionada.conteudo}`
    : 'Lembra das nossas tardes tranquilas conversando e tomando café juntos?';

  let validacao = `Oi, ${nomeIdoso}, meu bem. Aqui é ${enteQuerido}, que alegria ouvir sua voz.`;
  if (emocao === 'desorientacao') {
    validacao = `Calma, ${nomeIdoso}, respira fundo comigo. Eu estou aqui pertinho cuidando de você, não precisa ter pressa nem preocupação.`;
  } else if (emocao === 'luto_ansiedade') {
    validacao = `Eu sei que o coração aperta de saudade às vezes, ${nomeIdoso}, mas o nosso amor e as nossas lembranças continuam vivos aqui com você.`;
  }
  return `${validacao} ${trechoMemoria} Me conta o que você mais gostava naquele momento.`;
}

async function gerarRespostaEmpatica(contexto) {
  const emocao = analisarEmocao(contexto.falaIdoso);
  const memoriaSelecionada = selecionarMemoriaRelevante(contexto.falaIdoso, contexto.memorias);
  const base = { ...contexto, emocao, memoriaSelecionada };

  let texto;
  let origem = 'regras';
  if (ANTHROPIC_API_KEY) {
    try {
      texto = await chamarApiLLM(montarPrompt(base));
      origem = 'llm';
    } catch (err) {
      console.warn('[ECOs] LLM indisponivel, usando motor de regras:', err.message);
    }
  }
  if (!texto) texto = respostaPorRegras(base);

  return {
    texto,
    emocao,
    origem,
    enteQuerido: contexto.enteQuerido,
    parentesco: contexto.parentesco,
    memoriaReferenciada: memoriaSelecionada ? memoriaSelecionada.titulo : 'Lembrança afetiva geral'
  };
}

module.exports = { gerarRespostaEmpatica, analisarEmocao, montarPrompt };

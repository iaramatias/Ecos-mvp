const telaAuth = document.getElementById('tela-auth-familia');
const painelApp = document.getElementById('painel-familia-app');
const tabLogin = document.getElementById('tab-login');
const tabCadastro = document.getElementById('tab-cadastro');
const formLogin = document.getElementById('form-login');
const formCadastro = document.getElementById('form-cadastro');
const infoUsuarioLogado = document.getElementById('info-usuario-logado');

const selectIdosoFamilia = document.getElementById('select-idoso-familia');
const kpiNomeIdoso = document.getElementById('kpi-nome-idoso');
const kpiEnteQuerido = document.getElementById('kpi-ente-querido');
const kpiPinIdoso = document.getElementById('kpi-pin-idoso');
const btnTogglePin = document.getElementById('btn-toggle-pin');
const kpiTotalMemorias = document.getElementById('kpi-total-memorias');
const kpiPlanoIdoso = document.getElementById('kpi-plano-idoso');
const boxUpgradePlano = document.getElementById('box-upgrade-plano');
const kpiStatusVoz = document.getElementById('kpi-status-voz');
const kpiDetalheVoz = document.getElementById('kpi-detalhe-voz');
const listaMemorias = document.getElementById('lista-memorias');
const listaSessoes = document.getElementById('lista-sessoes');
const listaParentes = document.getElementById('lista-parentes');
const toast = document.getElementById('toast');

let tokenAtual = localStorage.getItem('ecos_token') || '';
let usuarioAtual = null;
let idososCache = [];
let pinVisivel = false;

function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// Sessao expirada (401) em qualquer chamada autenticada: volta para o login.
const fetchOriginal = window.fetch.bind(window);
window.fetch = async (...args) => {
  const res = await fetchOriginal(...args);
  const url = String(args[0]);
  if (res.status === 401 && tokenAtual && !url.includes('/auth/login')) {
    localStorage.removeItem('ecos_token');
    tokenAtual = '';
    painelApp.classList.add('oculto');
    telaAuth.classList.remove('oculto');
    mostrarToast('Sessão expirada. Entre novamente.');
  }
  return res;
};

function lerArquivoBase64(arquivo) {
  return new Promise((resolve, reject) => {
    const leitor = new FileReader();
    leitor.onload = () => resolve(String(leitor.result).split(',')[1] || '');
    leitor.onerror = () => reject(new Error('Falha ao ler o arquivo.'));
    leitor.readAsDataURL(arquivo);
  });
}

function mostrarToast(mensagem) {
  toast.textContent = mensagem;
  toast.style.display = 'block';
  setTimeout(() => {
    toast.style.display = 'none';
  }, 3800);
}

function headersAuth() {
  return {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${tokenAtual}`
  };
}

tabLogin.addEventListener('click', () => {
  tabLogin.classList.add('ativa');
  tabCadastro.classList.remove('ativa');
  formLogin.classList.remove('oculto');
  formCadastro.classList.add('oculto');
});

tabCadastro.addEventListener('click', () => {
  tabCadastro.classList.add('ativa');
  tabLogin.classList.remove('ativa');
  formCadastro.classList.remove('oculto');
  formLogin.classList.add('oculto');
});

btnTogglePin.addEventListener('click', () => {
  pinVisivel = !pinVisivel;
  const idoso = idososCache.find(i => String(i.id) === String(selectIdosoFamilia.value));
  if (!idoso) return;
  kpiPinIdoso.textContent = pinVisivel ? idoso.codigo_acesso : '••••';
  btnTogglePin.textContent = pinVisivel ? 'Ocultar PIN' : 'Mostrar PIN';
});

async function iniciarSessaoPainel(token, usuario) {
  tokenAtual = token;
  usuarioAtual = usuario;
  localStorage.setItem('ecos_token', token);
  telaAuth.classList.add('oculto');
  painelApp.classList.remove('oculto');
  const tipo = usuario.perfil === 'cuidador_b2b' ? 'Conta Institucional B2B' : 'Conta Familiar';
  infoUsuarioLogado.textContent = `| ${usuario.nome} (${tipo})`;
  await carregarDadosPainel();
}

formLogin.addEventListener('submit', async (e) => {
  e.preventDefault();
  const email = document.getElementById('login-email').value.trim();
  const senha = document.getElementById('login-senha').value;

  const res = await fetch('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, senha })
  });
  const dados = await res.json();
  if (!res.ok) {
    mostrarToast(dados.erro || 'Falha no login.');
    return;
  }
  await iniciarSessaoPainel(dados.token, dados.usuario);
});

formCadastro.addEventListener('submit', async (e) => {
  e.preventDefault();
  const nome = document.getElementById('cad-nome').value.trim();
  const email = document.getElementById('cad-email').value.trim();
  const perfil = document.getElementById('cad-perfil').value;
  const senha = document.getElementById('cad-senha').value;

  const res = await fetch('/api/auth/cadastro', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ nome, email, perfil, senha })
  });
  const dados = await res.json();
  if (!res.ok) {
    mostrarToast(dados.erro || 'Erro ao criar conta.');
    return;
  }
  mostrarToast('Conta criada com sucesso.');
  await iniciarSessaoPainel(dados.token, dados.usuario);
});

document.getElementById('btn-logout').addEventListener('click', async () => {
  await fetch('/api/auth/logout', { method: 'POST', headers: headersAuth() });
  localStorage.removeItem('ecos_token');
  tokenAtual = '';
  usuarioAtual = null;
  painelApp.classList.add('oculto');
  telaAuth.classList.remove('oculto');
});

async function carregarDadosPainel() {
  const res = await fetch('/api/idosos', { headers: headersAuth() });
  idososCache = await res.json();

  const selecionadoAnterior = selectIdosoFamilia.value;
  selectIdosoFamilia.innerHTML = '';

  if (idososCache.length === 0) {
    const opt = document.createElement('option');
    opt.value = '';
    opt.textContent = 'Nenhum idoso cadastrado ainda';
    selectIdosoFamilia.appendChild(opt);
    kpiNomeIdoso.textContent = 'Sem perfil';
    kpiEnteQuerido.textContent = 'Cadastre um idoso abaixo';
    kpiPinIdoso.textContent = '••••';
    kpiTotalMemorias.textContent = '0';
    boxUpgradePlano.innerHTML = '';
    listaMemorias.innerHTML = '<p style="color:#64748b;">Cadastre o primeiro idoso para iniciar.</p>';
    listaSessoes.innerHTML = '<p style="color:#64748b;">Nenhuma sessão registrada.</p>';
    return;
  }

  idososCache.forEach(idoso => {
    const opt = document.createElement('option');
    opt.value = idoso.id;
    opt.textContent = `${idoso.nome} (${idoso.ente_querido})`;
    selectIdosoFamilia.appendChild(opt);
  });

  if (selecionadoAnterior && idososCache.some(i => String(i.id) === String(selecionadoAnterior))) {
    selectIdosoFamilia.value = selecionadoAnterior;
  }

  await atualizarDetalhesIdoso();
}

async function atualizarDetalhesIdoso() {
  const idosoId = selectIdosoFamilia.value;
  const idoso = idososCache.find(i => String(i.id) === String(idosoId));
  if (!idoso) return;

  pinVisivel = false;
  kpiNomeIdoso.textContent = idoso.nome;
  kpiEnteQuerido.textContent = `Voz de: ${idoso.ente_querido} (${idoso.parentesco})`;
  kpiPinIdoso.textContent = '••••';
  btnTogglePin.textContent = 'Mostrar PIN';

  const limiteTxt = idoso.plano === 'freemium'
    ? `Plano: FREEMIUM (${idoso.minutosUsadosMes}/${idoso.limiteMinutos} min no mês)`
    : `Plano: ${idoso.plano.toUpperCase()}`;
  kpiPlanoIdoso.textContent = limiteTxt;

  if (idoso.plano === 'freemium') {
    boxUpgradePlano.innerHTML = `<button type="button" id="btn-upgrade-premium" class="btn-secundario">Ativar Premium (R$ 39,90/mês)</button>`;
    document.getElementById('btn-upgrade-premium').addEventListener('click', async () => {
      await fetch(`/api/idosos/${idoso.id}/plano`, {
        method: 'PATCH',
        headers: headersAuth(),
        body: JSON.stringify({ plano: 'premium' })
      });
      mostrarToast('Plano Premium ativado com sucesso!');
      await carregarDadosPainel();
    });
  } else {
    boxUpgradePlano.innerHTML = '';
  }

  if (idoso.plano === 'freemium') {
    kpiStatusVoz.textContent = 'Plano Gratuito';
    kpiDetalheVoz.textContent = 'Clonagem disponível no Premium';
  } else if (idoso.perfilVocal) {
    kpiStatusVoz.textContent = 'Voz Clonada';
    kpiDetalheVoz.textContent = idoso.perfilVocal.nome_arquivo;
  } else {
    kpiStatusVoz.textContent = 'Voz Base';
    kpiDetalheVoz.textContent = 'Sem amostra enviada';
  }

  const [resMem, resSes, resPar] = await Promise.all([
    fetch(`/api/idosos/${idoso.id}/memorias`, { headers: headersAuth() }),
    fetch(`/api/idosos/${idoso.id}/sessoes`, { headers: headersAuth() }),
    fetch(`/api/idosos/${idoso.id}/parentes`, { headers: headersAuth() })
  ]);
  if (!resMem.ok || !resSes.ok || !resPar.ok) return;

  const memorias = await resMem.json();
  const sessoes = await resSes.json();
  const parentes = await resPar.json();

  listaParentes.innerHTML = parentes.length
    ? parentes.map(p => `
        <div class="item-lista">
          <div class="item-lista-topo">
            <strong>${esc(p.nome)}</strong>
            <div>
              <span class="status-emocao">${esc(p.parentesco)}${p.falecido ? ' • in memoriam' : ''}</span>
              <button type="button" class="btn-remover-parente" data-par-id="${p.id}">Excluir</button>
            </div>
          </div>
        </div>`).join('')
    : '<p style="color:#64748b;">Nenhum familiar cadastrado na árvore.</p>';

  document.querySelectorAll('.btn-remover-parente').forEach(btn => {
    btn.addEventListener('click', async () => {
      await fetch(`/api/idosos/${idoso.id}/parentes/${btn.dataset.parId}`, { method: 'DELETE', headers: headersAuth() });
      mostrarToast('Familiar removido.');
      await atualizarDetalhesIdoso();
    });
  });

  kpiTotalMemorias.textContent = idoso.plano === 'freemium' ? `${memorias.length}/5` : memorias.length;

  listaMemorias.innerHTML = memorias.length
    ? memorias.map(m => `
        <div class="item-lista">
          <div class="item-lista-topo">
            <strong>${esc(m.titulo)}</strong>
            <div>
              <span class="status-emocao">${esc(m.categoria)}</span>
              <button type="button" class="btn-remover-mini" data-mem-id="${m.id}">Excluir</button>
            </div>
          </div>
          <p style="font-size:0.92rem; color:#334155;">${esc(m.conteudo)}</p>
        </div>
      `).join('')
    : '<p style="color:#64748b;">Nenhuma memória cadastrada para este idoso.</p>';

  document.querySelectorAll('.btn-remover-mini').forEach(btn => {
    btn.addEventListener('click', async () => {
      const memId = btn.dataset.memId;
      await fetch(`/api/idosos/${idoso.id}/memorias/${memId}`, {
        method: 'DELETE',
        headers: headersAuth()
      });
      mostrarToast('Memória removida.');
      await atualizarDetalhesIdoso();
    });
  });

  listaSessoes.innerHTML = sessoes.length
    ? sessoes.map(s => `
        <div class="item-lista">
          <div class="item-lista-topo">
            <strong>Idoso: "${esc(s.fala_idoso)}"</strong>
            <span class="status-emocao">${esc(s.emocao_detectada)}</span>
          </div>
          <p style="font-size:0.88rem; color:#334155;"><strong>ECOs:</strong> ${esc(s.resposta_ia)}</p>
        </div>
      `).join('')
    : '<p style="color:#64748b;">Nenhuma conversa registrada ainda.</p>';
}

selectIdosoFamilia.addEventListener('change', atualizarDetalhesIdoso);

document.getElementById('form-novo-idoso').addEventListener('submit', async (e) => {
  e.preventDefault();
  const nome = document.getElementById('novo-idoso-nome').value.trim();
  const idade = document.getElementById('novo-idoso-idade').value;
  const enteQuerido = document.getElementById('novo-idoso-ente').value.trim();
  const parentesco = document.getElementById('novo-idoso-parentesco').value.trim();
  const plano = document.getElementById('novo-idoso-plano').value;

  const res = await fetch('/api/idosos', {
    method: 'POST',
    headers: headersAuth(),
    body: JSON.stringify({ nome, idade, enteQuerido, parentesco, plano })
  });

  const dados = await res.json();
  if (res.ok) {
    e.target.reset();
    mostrarToast(`Perfil criado! PIN gerado: ${dados.codigo_acesso}`);
    await carregarDadosPainel();
    selectIdosoFamilia.value = dados.id;
    await atualizarDetalhesIdoso();
  } else {
    mostrarToast(dados.erro || 'Erro ao criar perfil.');
  }
});

document.getElementById('form-memoria').addEventListener('submit', async (e) => {
  e.preventDefault();
  const idosoId = selectIdosoFamilia.value;
  if (!idosoId) return;

  const titulo = document.getElementById('memoria-titulo').value.trim();
  const categoria = document.getElementById('memoria-categoria').value;
  const conteudo = document.getElementById('memoria-conteudo').value.trim();

  const res = await fetch(`/api/idosos/${idosoId}/memorias`, {
    method: 'POST',
    headers: headersAuth(),
    body: JSON.stringify({ titulo, categoria, conteudo })
  });

  const dados = await res.json();
  if (res.ok) {
    e.target.reset();
    mostrarToast('Memória afetiva salva e criptografada.');
    await atualizarDetalhesIdoso();
  } else {
    mostrarToast(dados.erro || 'Erro ao salvar memória.');
  }
});

document.getElementById('form-voz').addEventListener('submit', async (e) => {
  e.preventDefault();
  const idosoId = selectIdosoFamilia.value;
  if (!idosoId) return;

  const inputArquivo = document.getElementById('arquivo-voz');
  const consentimentoLgpd = document.getElementById('check-lgpd').checked;
  const arquivo = inputArquivo.files[0];
  if (!arquivo) return;

  const tipoMidia = arquivo.type.startsWith('video/') ? 'video' : 'audio';
  if (arquivo.size > 6 * 1024 * 1024) {
    mostrarToast('Arquivo acima de 6 MB. Envie uma amostra menor.');
    return;
  }

  const conteudoBase64 = await lerArquivoBase64(arquivo);
  const res = await fetch(`/api/idosos/${idosoId}/voz`, {
    method: 'POST',
    headers: headersAuth(),
    body: JSON.stringify({
      nomeArquivo: arquivo.name,
      tipoMidia,
      conteudoBase64,
      consentimentoLgpd
    })
  });

  const dados = await res.json();
  if (res.ok) {
    e.target.reset();
    mostrarToast('Amostra processada com consentimento explícito LGPD.');
    await carregarDadosPainel();
  } else {
    mostrarToast(dados.erro || 'Erro ao processar amostra.');
  }
});

document.getElementById('btn-esquecimento').addEventListener('click', async () => {
  const idosoId = selectIdosoFamilia.value;
  if (!idosoId) return;
  if (!confirm('Isso apaga DEFINITIVAMENTE o perfil, memórias, familiares, amostras de voz e conversas. Deseja continuar?')) return;

  const res = await fetch(`/api/idosos/${idosoId}/esquecimento`, {
    method: 'DELETE',
    headers: headersAuth()
  });

  const dados = await res.json();
  if (res.ok) {
    mostrarToast(dados.mensagem);
    await carregarDadosPainel();
  } else {
    mostrarToast(dados.erro || 'Erro ao executar exclusão.');
  }
});

document.getElementById('form-parente').addEventListener('submit', async (e) => {
  e.preventDefault();
  const idosoId = selectIdosoFamilia.value;
  if (!idosoId) return;
  const res = await fetch(`/api/idosos/${idosoId}/parentes`, {
    method: 'POST',
    headers: headersAuth(),
    body: JSON.stringify({
      nome: document.getElementById('parente-nome').value.trim(),
      parentesco: document.getElementById('parente-parentesco').value.trim(),
      falecido: document.getElementById('parente-falecido').checked
    })
  });
  const dados = await res.json();
  if (res.ok) {
    e.target.reset();
    mostrarToast('Familiar adicionado à árvore.');
    await atualizarDetalhesIdoso();
  } else {
    mostrarToast(dados.erro || 'Erro ao salvar familiar.');
  }
});

async function verificarSessaoSalva() {
  if (!tokenAtual) return;
  const res = await fetch('/api/auth/me', { headers: headersAuth() });
  if (res.ok) {
    const dados = await res.json();
    await iniciarSessaoPainel(tokenAtual, dados.usuario);
  } else {
    localStorage.removeItem('ecos_token');
    tokenAtual = '';
  }
}

verificarSessaoSalva();

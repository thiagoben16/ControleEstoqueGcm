function obterNomeUsuarioAtual() {
    const nomeAtual = (typeof userName === 'string' && userName.trim())
        ? userName.trim()
        : (typeof responsavel === 'string' && responsavel.trim())
            ? responsavel.trim()
            : (localStorage.getItem('usuarioNome') || '').trim();

    return nomeAtual || 'Usuário não identificado';
}

async function renderizarHistoricoEstoque() {
    const listaEl = document.getElementById('lista-historico-estoque');
    if (!listaEl) return;

    const rawToken = localStorage.getItem('tokenEstoque') || token;
    const authToken = (rawToken && rawToken !== 'null' && rawToken !== 'undefined' && rawToken.split('.').length === 3)
        ? rawToken
        : SUPABASE_KEY;

    try {
        const resposta = await fetch(
            `${SUPABASE_URL}/rest/v1/movimentacoes_estoque?select=*&order=created_at.desc&limit=200`,
            {
                headers: {
                    apikey: SUPABASE_KEY,
                    Authorization: `Bearer ${authToken}`
                }
            }
        );

        if (!resposta.ok) {
            console.error('Erro GET movimentacoes_estoque:', resposta.status, await resposta.text());
            listaEl.innerHTML = '<li class="historico-vazio">Erro ao carregar histórico.</li>';
            return;
        }

        const historico = await resposta.json();

        if (!Array.isArray(historico) || !historico.length) {
            listaEl.innerHTML = '<li class="historico-vazio">Nenhuma alteração registrada ainda.</li>';
            return;
        }

        listaEl.innerHTML = historico.map((reg) => {
            const dataHora = reg.created_at ? new Date(reg.created_at).toLocaleString('pt-BR') : '-';
            const nomeUsuario = reg.usuario || 'Usuário não identificado';
            const acao = reg.tipo ? reg.tipo.toUpperCase() : 'MOVIMENTAÇÃO';
            return `
                <li class="historico-item">
                    <span class="historico-data">${dataHora}</span>
                    <strong class="historico-usuario">Por: ${nomeUsuario}</strong>
                    <strong class="historico-acao">[${acao}]</strong>
                    <span class="historico-detalhe">${reg.detalhe || ''}</span>
                </li>
            `;
        }).join('');
    } catch (err) {
        console.error('Erro de rede ao buscar movimentacoes_estoque:', err);
        listaEl.innerHTML = '<li class="historico-vazio">Erro ao carregar histórico.</li>';
    }
}
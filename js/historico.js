function obterNomeUsuarioAtual() {
    const nomeAtual = (typeof userName === 'string' && userName.trim())
        ? userName.trim()
        : (typeof responsavel === 'string' && responsavel.trim())
            ? responsavel.trim()
            : (localStorage.getItem('usuarioNome') || '').trim();

    return nomeAtual || 'Usuário não identificado';
}

function obterTokenValidoSupabase() {
    const rawToken = localStorage.getItem('tokenEstoque') || (typeof token !== 'undefined' ? token : '');
    return (rawToken && rawToken !== 'null' && rawToken !== 'undefined' && rawToken.split('.').length === 3)
        ? rawToken
        : SUPABASE_KEY;
}

if (typeof registrarHistoricoEstoque !== 'function') {
    registrarHistoricoEstoque = async function (tipo, detalhe, quantidade = null) {
        try {
            const authToken = obterTokenValidoSupabase();
            const usuarioAtual = obterNomeUsuarioAtual();
            const payload = {
                tipo: tipo || 'Movimentação',
                detalhe: detalhe || '',
                usuario: usuarioAtual
            };
            if (quantidade !== null && quantidade !== undefined && !isNaN(Number(quantidade))) {
                payload.quantidade = Number(quantidade);
            }

            const resp = await fetch(`${SUPABASE_URL}/rest/v1/movimentacoes_estoque`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'apikey': SUPABASE_KEY,
                    'Authorization': `Bearer ${authToken}`,
                    'Prefer': 'return=representation'
                },
                body: JSON.stringify(payload)
            });

            if (!resp.ok) {
                console.error('Erro POST movimentacoes_estoque:', resp.status, await resp.text());
                return false;
            }

            if (typeof renderizarHistoricoEstoque === 'function') {
                await renderizarHistoricoEstoque();
            }
            return true;
        } catch (err) {
            console.error('Erro ao registrar histórico:', err);
            return false;
        }
    };
}

async function renderizarHistoricoEstoque() {
    const listaEl = document.getElementById('lista-historico-estoque');
    if (!listaEl) return;

    const authToken = obterTokenValidoSupabase();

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
            const nomeUsuario = reg.usuario || reg.responsavel || 'Usuário não identificado';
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

function obterTokenValidoHistorico() {
    if (typeof obterTokenValidoConfig === 'function') {
        const tokenConfig = obterTokenValidoConfig();
        if (tokenConfig) return tokenConfig;
    }

    const tokenBruto = (
        localStorage.getItem('tokenEstoque')
        || (typeof token !== 'undefined' && token ? token : '')
    ).trim();

    if (!tokenBruto || tokenBruto === 'undefined' || tokenBruto === 'null') {
        return null;
    }

    const partes = tokenBruto.split('.');
    if (partes.length !== 3) {
        return null;
    }

    try {
        const base64 = partes[1].replace(/-/g, '+').replace(/_/g, '/');
        const payload = JSON.parse(atob(base64));
        if (payload.exp && payload.exp * 1000 <= Date.now()) {
            return null;
        }
        return tokenBruto;
    } catch (e) {
        return null;
    }
}

function obterHeadersHistorico(extra = {}) {
    if (typeof obterHeadersSupabase === 'function') {
        return obterHeadersSupabase(extra);
    }

    const tokenValido = obterTokenValidoHistorico();
    const bearer = tokenValido || SUPABASE_KEY;
    const headers = {
        apikey: SUPABASE_KEY,
        Authorization: `Bearer ${bearer}`
    };

    if (typeof extra === 'string' && extra.trim()) {
        headers.Prefer = extra.trim();
    } else if (extra && typeof extra === 'object') {
        Object.assign(headers, extra);
    }

    return headers;
}

function escaparHtmlHistorico(texto) {
    return String(texto ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function formatarDataHoraHistorico(valor) {
    if (!valor) return '-';
    const dt = new Date(valor);
    if (Number.isNaN(dt.getTime())) return escaparHtmlHistorico(valor);
    return dt.toLocaleString('pt-BR');
}

function normalizarPayloadHistorico(tipoOuDados, produtoNome, quantidade, unidade, detalhe) {
    if (tipoOuDados && typeof tipoOuDados === 'object') {
        const d = tipoOuDados;
        const responsavelFinal = (
            d.responsavel
            || d.usuario
            || (typeof obterNomeUsuarioAtual === 'function' ? obterNomeUsuarioAtual() : '')
            || localStorage.getItem('usuarioNome')
            || 'Sistema'
        );

        return {
            tipo: String(d.tipo || d.acao || 'MOVIMENTAÇÃO').trim().toUpperCase(),
            produto_id: d.produto_id ?? null,
            produto_nome: String(d.produto_nome || d.produto || d.detalhe || '-').trim(),
            quantidade: Number(d.quantidade) || 0,
            unidade: String(d.unidade || d.un_medida || 'UN').trim(),
            responsavel: String(responsavelFinal).trim(),
            detalhe: d.detalhe ? String(d.detalhe).trim() : null
        };
    }

    const responsavelFinal = (
        (typeof obterNomeUsuarioAtual === 'function' ? obterNomeUsuarioAtual() : '')
        || localStorage.getItem('usuarioNome')
        || 'Sistema'
    );

    return {
        tipo: String(tipoOuDados || 'MOVIMENTAÇÃO').trim().toUpperCase(),
        produto_id: null,
        produto_nome: String(produtoNome || '-').trim(),
        quantidade: Number(quantidade) || 0,
        unidade: String(unidade || 'UN').trim(),
        responsavel: String(responsavelFinal).trim(),
        detalhe: detalhe ? String(detalhe).trim() : null
    };
}

registrarHistoricoEstoque = async function (tipoOuDados, produtoNome, quantidade, unidade, detalhe) {
    const payloadBase = normalizarPayloadHistorico(
        tipoOuDados,
        produtoNome,
        quantidade,
        unidade,
        detalhe
    );

    const payloadComDetalhe = { ...payloadBase };
    const payloadSemDetalhe = {
        tipo: payloadBase.tipo,
        produto_id: payloadBase.produto_id,
        produto_nome: payloadBase.produto_nome,
        quantidade: payloadBase.quantidade,
        unidade: payloadBase.unidade,
        responsavel: payloadBase.responsavel
    };

    const headers = obterHeadersHistorico({
        'Content-Type': 'application/json',
        Prefer: 'return=minimal'
    });

    try {
        let resp = await fetch(`${SUPABASE_URL}/rest/v1/movimentacoes_estoque`, {
            method: 'POST',
            headers,
            body: JSON.stringify(payloadComDetalhe)
        });

        if (!resp.ok && payloadComDetalhe.detalhe !== null) {
            resp = await fetch(`${SUPABASE_URL}/rest/v1/movimentacoes_estoque`, {
                method: 'POST',
                headers,
                body: JSON.stringify(payloadSemDetalhe)
            });
        }

        if (!resp.ok) {
            const textoErro = await resp.text().catch(() => '');
            console.warn('Falha ao registrar histórico de estoque:', resp.status, textoErro);
            return false;
        }

        return true;
    } catch (erro) {
        console.error('Erro de conexão ao registrar histórico:', erro);
        return false;
    }
};

async function renderizarHistoricoEstoque(containerSeletor = '#historico-lista, #lista-historico, #tabela-historico tbody') {
    const alvo = document.querySelector(containerSeletor);
    if (!alvo) return [];

    try {
        const resp = await fetch(
            `${SUPABASE_URL}/rest/v1/movimentacoes_estoque?select=*&order=id.desc&limit=50`,
            {
                method: 'GET',
                headers: obterHeadersHistorico()
            }
        );

        if (!resp.ok) {
            alvo.innerHTML = alvo.tagName === 'TBODY'
                ? '<tr><td colspan="5">Não foi possível carregar o histórico.</td></tr>'
                : '<p>Não foi possível carregar o histórico.</p>';
            return [];
        }

        const registros = await resp.json();
        const lista = Array.isArray(registros) ? registros : [];

        if (lista.length === 0) {
            alvo.innerHTML = alvo.tagName === 'TBODY'
                ? '<tr><td colspan="5">Nenhuma movimentação registrada.</td></tr>'
                : '<p>Nenhuma movimentação registrada.</p>';
            return [];
        }

        if (alvo.tagName === 'TBODY') {
            alvo.innerHTML = lista.map((item) => {
                const tipo = item.tipo || item.acao || '-';
                const produto = item.produto_nome || item.detalhe || '-';
                const qtd = Number(item.quantidade) || 0;
                const un = item.unidade || 'UN';
                const respNome = item.responsavel || item.usuario || 'Não identificado';
                const dataFmt = formatarDataHoraHistorico(item.created_at || item.data_hora);

                return `
                    <tr>
                        <td>${escaparHtmlHistorico(dataFmt)}</td>
                        <td>${escaparHtmlHistorico(tipo)}</td>
                        <td>${escaparHtmlHistorico(produto)}</td>
                        <td>${escaparHtmlHistorico(qtd)} ${escaparHtmlHistorico(un)}</td>
                        <td>${escaparHtmlHistorico(respNome)}</td>
                    </tr>
                `;
            }).join('');
        } else {
            alvo.innerHTML = lista.map((item) => {
                const tipo = item.tipo || item.acao || '-';
                const produto = item.produto_nome || item.detalhe || '-';
                const qtd = Number(item.quantidade) || 0;
                const un = item.unidade || 'UN';
                const respNome = item.responsavel || item.usuario || 'Não identificado';
                const dataFmt = formatarDataHoraHistorico(item.created_at || item.data_hora);

                return `
                    <div class="historico-item">
                        <strong>${escaparHtmlHistorico(tipo)}</strong> — ${escaparHtmlHistorico(produto)}
                        <span>(${escaparHtmlHistorico(qtd)} ${escaparHtmlHistorico(un)})</span>
                        <small>Por ${escaparHtmlHistorico(respNome)} em ${escaparHtmlHistorico(dataFmt)}</small>
                    </div>
                `;
            }).join('');
        }

        return lista;
    } catch (erro) {
        console.error('Erro ao renderizar histórico:', erro);
        return [];
    }
}

window.registrarHistoricoEstoque = registrarHistoricoEstoque;
window.renderizarHistoricoEstoque = renderizarHistoricoEstoque;
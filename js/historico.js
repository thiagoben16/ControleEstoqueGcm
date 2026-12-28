function obterTokenValidoHistorico() {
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

function obterNomeResponsavelHistorico() {
    if (typeof obterNomeUsuarioAtual === 'function') {
        return obterNomeUsuarioAtual();
    }

    const nomeStorage = (localStorage.getItem('usuarioNome') || '').trim();
    if (nomeStorage) return nomeStorage;

    if (typeof responsavel !== 'undefined' && String(responsavel || '').trim()) {
        return String(responsavel).trim();
    }

    if (typeof userName !== 'undefined' && String(userName || '').trim()) {
        return String(userName).trim();
    }

    return 'Sistema';
}

function escaparHtmlHistorico(texto) {
    return String(texto ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function resumirObjetoHistorico(obj) {
    if (Array.isArray(obj)) {
        return obj.map(item => resumirObjetoHistorico(item)).filter(Boolean).join(' | ');
    }

    const camposIgnorados = new Set(['id', 'created_at', 'updated_at', 'usuario_id', 'produto_id', 'lote_id']);
    const partes = [];

    for (const [chave, valor] of Object.entries(obj)) {
        if (camposIgnorados.has(chave)) continue;
        if (valor === null || valor === undefined || valor === '') continue;

        if (typeof valor === 'object') {
            const sub = resumirObjetoHistorico(valor);
            if (sub) partes.push(`${chave}: ${sub}`);
        } else {
            partes.push(`${chave}: ${valor}`);
        }
    }

    return partes.join(' | ') || JSON.stringify(obj);
}

function formatarDetalheHistorico(detalheBruto) {
    if (detalheBruto === null || detalheBruto === undefined) return '';

    if (typeof detalheBruto === 'object') {
        return resumirObjetoHistorico(detalheBruto);
    }

    const texto = String(detalheBruto).trim();
    if (!texto) return '';

    if ((texto.startsWith('{') && texto.endsWith('}')) || (texto.startsWith('[') && texto.endsWith(']'))) {
        try {
            const parsed = JSON.parse(texto);
            if (parsed && typeof parsed === 'object') {
                return resumirObjetoHistorico(parsed);
            }
        } catch (e) {
            return texto;
        }
    }

    return texto;
}

registrarHistoricoEstoque = async function (param1, param2) {
    try {
        if (typeof SUPABASE_URL === 'undefined' || typeof SUPABASE_KEY === 'undefined') {
            return false;
        }

        let dados = {};
        if (typeof param1 === 'string') {
            dados = {
                tipo: param1,
                produto_nome: param2 || 'Movimentação de Estoque',
                detalhe: param2 || ''
            };
        } else if (param1 && typeof param1 === 'object') {
            dados = param1;
        }

        const payload = {
            tipo: String(dados.tipo || 'MOVIMENTAÇÃO').trim().toUpperCase(),
            produto_nome: String(dados.produto_nome || dados.produto || 'Produto não informado').trim(),
            quantidade: dados.quantidade !== null && dados.quantidade !== undefined && dados.quantidade !== ''
                ? Number(dados.quantidade)
                : null,
            unidade: dados.unidade || dados.un_medida
                ? String(dados.unidade || dados.un_medida).trim()
                : null,
            detalhe: formatarDetalheHistorico(dados.detalhe ?? dados.descricao ?? ''),
            responsavel: obterNomeResponsavelHistorico()
        };

        if (dados.produto_id !== null && dados.produto_id !== undefined && String(dados.produto_id).trim() !== '') {
            const idNum = Number(dados.produto_id);
            payload.produto_id = Number.isFinite(idNum) ? idNum : dados.produto_id;
        }

        const headers = obterHeadersHistorico({
            'Content-Type': 'application/json',
            Prefer: 'return=minimal'
        });

        let resposta = await fetch(`${SUPABASE_URL}/rest/v1/movimentacoes_estoque`, {
            method: 'POST',
            headers,
            body: JSON.stringify(payload)
        });

        if (!resposta.ok && Object.prototype.hasOwnProperty.call(payload, 'produto_id')) {
            const payloadSemProdutoId = { ...payload };
            delete payloadSemProdutoId.produto_id;

            resposta = await fetch(`${SUPABASE_URL}/rest/v1/movimentacoes_estoque`, {
                method: 'POST',
                headers,
                body: JSON.stringify(payloadSemProdutoId)
            });
        }

        if (!resposta.ok) {
            const erroTexto = await resposta.text().catch(() => '');
            console.warn('Falha ao gravar histórico no Supabase:', resposta.status, erroTexto);
            return false;
        }

        return true;
    } catch (erro) {
        console.error('Erro de rede ao registrar histórico:', erro);
        return false;
    }
};

async function renderizarHistoricoEstoque() {
    const container = document.getElementById('lista-historico')
        || document.querySelector('.lista-historico')
        || document.querySelector('#historico-movimentacoes');

    if (!container) return;

    try {
        if (typeof SUPABASE_URL === 'undefined' || typeof SUPABASE_KEY === 'undefined') {
            return;
        }

        const resposta = await fetch(
            `${SUPABASE_URL}/rest/v1/movimentacoes_estoque?select=*&order=created_at.desc&limit=200`,
            {
                method: 'GET',
                headers: obterHeadersHistorico()
            }
        );

        if (!resposta.ok) {
            const erroTexto = await resposta.text().catch(() => '');
            console.error('Erro ao buscar movimentacoes_estoque:', resposta.status, erroTexto);
            container.innerHTML = `<p class="historico-vazio">Não foi possível carregar o histórico agora.</p>`;
            return;
        }

        const registros = await resposta.json();

        if (!Array.isArray(registros) || registros.length === 0) {
            container.innerHTML = `<p class="historico-vazio">Nenhuma movimentação registrada ainda.</p>`;
            return;
        }

        const html = registros.map((item) => {
            const tipoRaw = String(item.tipo || 'MOVIMENTAÇÃO').toUpperCase();
            let classeBadge = 'historico-badge-neutro';

            if (tipoRaw.includes('ENTRADA') || tipoRaw.includes('CADASTRO')) {
                classeBadge = 'historico-badge-entrada';
            } else if (tipoRaw.includes('SAÍDA') || tipoRaw.includes('SAIDA') || tipoRaw.includes('EXCLUS')) {
                classeBadge = 'historico-badge-saida';
            } else if (tipoRaw.includes('EDI')) {
                classeBadge = 'historico-badge-edicao';
            }

            const dataFormatada = item.created_at
                ? new Date(item.created_at).toLocaleString('pt-BR', {
                    day: '2-digit',
                    month: '2-digit',
                    year: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit'
                })
                : '-';

            const qtdTexto = item.quantidade !== null && item.quantidade !== undefined && item.quantidade !== ''
                ? ` • Qtd: <strong>${escaparHtmlHistorico(item.quantidade)}</strong>`
                : '';

            const unidadeTexto = item.unidade
                ? ` • Unid.: <strong>${escaparHtmlHistorico(item.unidade)}</strong>`
                : '';

            const detalheFormatado = formatarDetalheHistorico(item.detalhe);
            const detalheHtml = detalheFormatado
                ? `<div class="historico-detalhe">${escaparHtmlHistorico(detalheFormatado)}</div>`
                : '';

            const responsavelTexto = item.responsavel || 'Sistema';

            return `
                <div class="historico-item">
                    <div class="historico-topo">
                        <span class="historico-badge ${classeBadge}">${escaparHtmlHistorico(tipoRaw)}</span>
                        <span class="historico-data">${escaparHtmlHistorico(dataFormatada)}</span>
                    </div>
                    <div class="historico-corpo">
                        <div class="historico-titulo">
                            <strong>${escaparHtmlHistorico(item.produto_nome || 'Produto')}</strong>${qtdTexto}${unidadeTexto}
                        </div>
                        ${detalheHtml}
                        <div class="historico-responsavel">Por: ${escaparHtmlHistorico(responsavelTexto)}</div>
                    </div>
                </div>
            `;
        }).join('');

        container.innerHTML = html;
    } catch (erro) {
        console.error('Erro de rede ao buscar movimentacoes_estoque:', erro);
        container.innerHTML = `<p class="historico-vazio">Erro de conexão ao carregar o histórico.</p>`;
    }
}

window.registrarHistoricoEstoque = registrarHistoricoEstoque;
window.renderizarHistoricoEstoque = renderizarHistoricoEstoque;

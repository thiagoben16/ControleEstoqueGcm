let listaProdutosCache = [];
let lotesPorProdutoCache = new Map();

function obterTokenValidoTabela() {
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

function obterHeadersTabela(extra = {}) {
    const tokenValido = obterTokenValidoTabela();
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

function escaparHtmlTabela(texto) {
    return String(texto ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function formatarDataValidadeTabela(valor) {
    if (!valor) return '-';
    const str = String(valor).trim();
    const matchIso = str.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (matchIso) {
        return `${matchIso[3]}/${matchIso[2]}/${matchIso[1]}`;
    }
    const dt = new Date(str);
    if (!Number.isNaN(dt.getTime())) {
        return dt.toLocaleDateString('pt-BR');
    }
    return escaparHtmlTabela(str);
}

function calcularStatusProduto(quantidade, estoqueMinimo) {
    const qtd = Number(quantidade) || 0;
    const min = Number(estoqueMinimo) || 0;

    if (qtd <= 0) {
        return { texto: 'Sem Estoque', classe: 'status-critico' };
    }
    if (min > 0 && qtd <= min) {
        return { texto: 'Estoque Baixo', classe: 'status-alerta' };
    }
    return { texto: 'Normal', classe: 'status-ok' };
}

function obterColspanTabela() {
    const tabela = tabelaCorpo ? tabelaCorpo.closest('table') : document.querySelector('table');
    const ths = tabela ? tabela.querySelectorAll('thead th').length : 0;
    return ths > 0 ? ths : 9;
}

async function buscarLotesAtivosMapa() {
    const mapa = new Map();
    try {
        const resp = await fetch(
            `${SUPABASE_URL}/rest/v1/lotes_produto?select=id,produto_id,numero_lote,validade,quantidade_atual&quantidade_atual=gt.0&order=validade.asc.nullslast,id.asc`,
            {
                method: 'GET',
                headers: obterHeadersTabela()
            }
        );

        if (!resp.ok) return mapa;

        const lotes = await resp.json();
        if (!Array.isArray(lotes)) return mapa;

        for (const lote of lotes) {
            const chave = String(lote.produto_id);
            if (!mapa.has(chave)) {
                mapa.set(chave, []);
            }
            mapa.get(chave).push(lote);
        }
    } catch (e) {
        console.error('Erro ao buscar lotes para tabela:', e);
    }
    return mapa;
}

async function sincronizarSaldosDivergentes(divergentes) {
    if (!Array.isArray(divergentes) || divergentes.length === 0) return;

    const headers = obterHeadersTabela({
        'Content-Type': 'application/json',
        Prefer: 'return=minimal'
    });

    for (const item of divergentes) {
        try {
            await fetch(
                `${SUPABASE_URL}/rest/v1/produtos?id=eq.${encodeURIComponent(String(item.id))}`,
                {
                    method: 'PATCH',
                    headers,
                    body: JSON.stringify(item.patch)
                }
            );
        } catch (e) {
            console.error('Erro ao sincronizar saldo divergente:', e);
        }
    }
}

function aplicarFiltrosLocais(produtos) {
    const termo = (inputBusca ? inputBusca.value : '').trim().toLowerCase();
    const statusSel = (filtroStatus ? filtroStatus.value : '').trim().toLowerCase();

    return produtos.filter((prod) => {
        const nome = String(prod.produto || prod.nome || '').toLowerCase();
        const patrimonio = String(prod.patrimonio || '').toLowerCase();
        const categoria = String(prod.categoria || '').toLowerCase();
        const codigo = String(prod.codigo_barras || '').toLowerCase();
        const lote = String(prod.numero_lote || '').toLowerCase();

        const bateTexto = !termo
            || nome.includes(termo)
            || patrimonio.includes(termo)
            || categoria.includes(termo)
            || codigo.includes(termo)
            || lote.includes(termo);

        if (!bateTexto) return false;

        if (!statusSel || statusSel === 'todos') return true;

        const st = calcularStatusProduto(prod.quantidade, prod.estoque_minimo);
        return st.texto.toLowerCase().includes(statusSel);
    });
}

function renderizarLinhasTabela(produtos) {
    if (!tabelaCorpo) return;

    const colspan = obterColspanTabela();
    const filtrados = aplicarFiltrosLocais(produtos);

    if (totalRegistros) {
        totalRegistros.textContent = String(filtrados.length);
    }

    if (!Array.isArray(filtrados) || filtrados.length === 0) {
        tabelaCorpo.innerHTML = `<tr><td colspan="${colspan}" style="text-align:center;padding:1rem;">Nenhum produto encontrado.</td></tr>`;
        return;
    }

    tabelaCorpo.innerHTML = filtrados.map((prod) => {
        const id = prod.id;
        const nome = prod.produto || prod.nome || '-';
        const patrimonio = prod.patrimonio || '-';
        const categoria = prod.categoria || '-';
        const localizacao = prod.localizacao || '-';
        const unidade = prod.un_medida || prod.unidade || 'UN';
        const quantidade = Number(prod.quantidade) || 0;
        const lote = prod.numero_lote || '-';
        const validade = formatarDataValidadeTabela(prod.validade);
        const status = calcularStatusProduto(quantidade, prod.estoque_minimo);

        return `
            <tr data-id="${escaparHtmlTabela(id)}">
                <td>${escaparHtmlTabela(id)}</td>
                <td>${escaparHtmlTabela(nome)}</td>
                <td>${escaparHtmlTabela(patrimonio)}</td>
                <td>${escaparHtmlTabela(categoria)}</td>
                <td>${escaparHtmlTabela(localizacao)}</td>
                <td>${escaparHtmlTabela(unidade)}</td>
                <td>${escaparHtmlTabela(quantidade)}</td>
                <td>${escaparHtmlTabela(lote)} / ${escaparHtmlTabela(validade)}</td>
                <td>
                    <span class="badge-status ${status.classe}">${escaparHtmlTabela(status.texto)}</span>
                    <button type="button" class="btn-acao-editar" data-id="${escaparHtmlTabela(id)}" title="Editar">Editar</button>
                    <button type="button" class="btn-acao-excluir" data-id="${escaparHtmlTabela(id)}" title="Excluir">Excluir</button>
                </td>
            </tr>
        `;
    }).join('');
}

buscarProdutos = async function (forcarRender = true) {
    if (!tabelaCorpo) return [];

    try {
        const resp = await fetch(
            `${SUPABASE_URL}/rest/v1/produtos?select=*&order=id.asc`,
            {
                method: 'GET',
                headers: obterHeadersTabela()
            }
        );

        if (!resp.ok) {
            const colspan = obterColspanTabela();
            tabelaCorpo.innerHTML = `<tr><td colspan="${colspan}" style="text-align:center;padding:1rem;">Erro ao carregar produtos (${resp.status}).</td></tr>`;
            return [];
        }

        const dados = await resp.json();
        const lista = Array.isArray(dados) ? dados : [];

        lotesPorProdutoCache = await buscarLotesAtivosMapa();
        const divergentes = [];

        const normalizada = lista.map((prod) => {
            const lotes = lotesPorProdutoCache.get(String(prod.id)) || [];
            if (lotes.length > 0) {
                const somaLotes = lotes.reduce((acc, l) => acc + (Number(l.quantidade_atual) || 0), 0);
                const lotePrincipal = lotes[0];
                const patch = {};

                if (Number(prod.quantidade) !== somaLotes) {
                    patch.quantidade = somaLotes;
                }
                if (lotePrincipal.numero_lote && prod.numero_lote !== lotePrincipal.numero_lote) {
                    patch.numero_lote = lotePrincipal.numero_lote;
                }
                if (lotePrincipal.validade && prod.validade !== lotePrincipal.validade) {
                    patch.validade = lotePrincipal.validade;
                }

                if (Object.keys(patch).length > 0) {
                    divergentes.push({ id: prod.id, patch });
                    return { ...prod, ...patch };
                }
            }
            return prod;
        });

        listaProdutosCache = normalizada;
        window.listaProdutosCache = listaProdutosCache;

        if (divergentes.length > 0) {
            await sincronizarSaldosDivergentes(divergentes);
        }

        if (forcarRender) {
            renderizarLinhasTabela(listaProdutosCache);
        }

        return listaProdutosCache;
    } catch (erro) {
        console.error('Erro ao buscar produtos:', erro);
        return listaProdutosCache;
    }
};

function inicializarEventosTabela() {
    if (inputBusca && inputBusca.dataset.filtroTabelaAnexado !== '1') {
        inputBusca.dataset.filtroTabelaAnexado = '1';
        inputBusca.addEventListener('input', () => renderizarLinhasTabela(listaProdutosCache));
    }

    if (filtroStatus && filtroStatus.dataset.filtroTabelaAnexado !== '1') {
        filtroStatus.dataset.filtroTabelaAnexado = '1';
        filtroStatus.addEventListener('change', () => renderizarLinhasTabela(listaProdutosCache));
    }

    if (tabelaCorpo && tabelaCorpo.dataset.acoesTabelaAnexadas !== '1') {
        tabelaCorpo.dataset.acoesTabelaAnexadas = '1';
        tabelaCorpo.addEventListener('click', (event) => {
            const btnEditar = event.target.closest('.btn-acao-editar');
            const btnExcluir = event.target.closest('.btn-acao-excluir');
            const alvo = btnEditar || btnExcluir;
            if (!alvo) return;

            const id = alvo.dataset.id;
            const produto = listaProdutosCache.find((p) => String(p.id) === String(id));
            if (!produto) return;

            if (btnEditar && typeof iniciarEdicaoProduto === 'function') {
                iniciarEdicaoProduto(produto);
            } else if (btnExcluir && typeof excluirProdutoPorId === 'function') {
                excluirProdutoPorId(produto);
            }
        });
    }
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', inicializarEventosTabela);
} else {
    inicializarEventosTabela();
}

window.buscarProdutos = buscarProdutos;
window.renderizarLinhasTabela = renderizarLinhasTabela;
window.calcularStatusProduto = calcularStatusProduto;
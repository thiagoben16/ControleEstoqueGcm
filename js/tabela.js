let listaProdutosCache = [];
let lotesPorProdutoCache = new Map();
const LIMITE_ESTOQUE_BAIXO_TABELA = 30;

function obterHeadersTabela(extra = {}) {
    if (typeof obterHeadersSupabase === 'function') {
        return obterHeadersSupabase(extra);
    }
    const authToken = localStorage.getItem('tokenEstoque') || token || SUPABASE_KEY;
    const headers = { apikey: SUPABASE_KEY, Authorization: `Bearer ${authToken}` };
    if (typeof extra === 'string' && extra.trim()) headers.Prefer = extra.trim();
    else if (extra && typeof extra === 'object') Object.assign(headers, extra);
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

function formatarLoteValidadeTabela(lote, validade) {
    const loteLimpo = String(lote || '').trim();
    const valLimpa = formatarDataValidadeTabela(validade);
    const temLote = loteLimpo && loteLimpo !== '-';
    const temVal = valLimpa && valLimpa !== '-';

    if (temLote && temVal) return `${escaparHtmlTabela(loteLimpo)} · ${valLimpa}`;
    if (temLote) return escaparHtmlTabela(loteLimpo);
    if (temVal) return valLimpa;
    return '-';
}

function calcularStatusProduto(quantidade, estoqueMinimo = LIMITE_ESTOQUE_BAIXO_TABELA) {
    const qtd = Number(quantidade) || 0;
    const minBruto = Number(estoqueMinimo);
    const min = Number.isFinite(minBruto) && minBruto > 0 ? minBruto : LIMITE_ESTOQUE_BAIXO_TABELA;

    if (qtd <= 0) {
        return { texto: 'Sem Estoque', classe: 'status-critico' };
    }
    if (qtd <= min) {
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
            const chave = String(lote.produto_id ?? '').trim();
            if (!chave) continue;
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

function normalizarChaveStatusFiltro(valor) {
    const limpo = String(valor || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .trim()
        .toLowerCase()
        .replace(/[\s_-]+/g, '');

    if (!limpo || limpo === 'todos' || limpo === 'todosositens') return 'todos';
    if (limpo === 'estoquebaixo' || limpo === 'baixo') return 'baixo';
    if (limpo === 'estoquenormal' || limpo === 'normal') return 'normal';
    if (limpo === 'semestoque' || limpo === 'zerado') return 'sem';
    return limpo;
}

function aplicarFiltrosLocais(produtos) {
    const lista = Array.isArray(produtos) ? produtos : [];
    const elBusca = document.getElementById('busca-produto')
        || document.getElementById('input-busca')
        || (typeof inputBusca !== 'undefined' ? inputBusca : null);
    const termo = String(elBusca && typeof elBusca.value === 'string' ? elBusca.value : '')
        .trim()
        .toLowerCase();

    const elFiltroStatus = document.getElementById('filtro-status')
        || document.getElementById('filtroStatus')
        || (typeof filtroStatus !== 'undefined' ? filtroStatus : null);
    const rawStatus = String(elFiltroStatus ? elFiltroStatus.value : 'todosItens').trim();
    const statusSel = normalizarChaveStatusFiltro(rawStatus);

    return lista.filter((prod) => {
        if (termo) {
            const campos = [
                prod.produto,
                prod.nome,
                prod.patrimonio,
                prod.categoria,
                prod.codigo_barras,
                prod.numero_lote
            ].map((v) => String(v || '').toLowerCase());
            if (!campos.some((c) => c.includes(termo))) return false;
        }

        if (!rawStatus || rawStatus === 'todosItens' || statusSel === 'todos') return true;

        const qtd = Number(prod.quantidade) || 0;
        const st = calcularStatusProduto(prod.quantidade, prod.estoque_minimo);
        const statusCalc = normalizarChaveStatusFiltro(st.texto);
        const statusBanco = normalizarChaveStatusFiltro(prod.status);

        if (statusSel === 'baixo') return statusCalc === 'baixo' || statusBanco === 'baixo';
        if (statusSel === 'normal') return statusCalc === 'normal' || statusBanco === 'normal';
        if (statusSel === 'sem') return statusCalc === 'sem' || qtd <= 0;

        return statusCalc === statusSel || statusBanco === statusSel;
    });
}

function renderizarLinhasTabela(produtos) {
    if (!tabelaCorpo) return;

    const base = Array.isArray(produtos) ? produtos : listaProdutosCache;
    const colspan = obterColspanTabela();
    const totalBanco = Array.isArray(listaProdutosCache) ? listaProdutosCache.length : 0;

    // Se o usuário chamou renderizarLinhasTabela(listaProdutosCache) com o cache cheio
    // e o filtro ainda assim zerar por causa de texto preso no input de busca, limpa só se não houver foco no input.
    let filtrados = aplicarFiltrosLocais(base);
    const elBusca = document.getElementById('busca-produto')
        || document.getElementById('input-busca')
        || (typeof inputBusca !== 'undefined' ? inputBusca : null);

    if (filtrados.length === 0 && totalBanco > 0 && elBusca && elBusca.value && document.activeElement !== elBusca) {
        const elFiltroStatus = document.getElementById('filtro-status')
            || document.getElementById('filtroStatus');
        const statusAtual = normalizarChaveStatusFiltro(elFiltroStatus ? elFiltroStatus.value : 'todos');
        if (statusAtual === 'todos') {
            elBusca.value = '';
            filtrados = aplicarFiltrosLocais(base);
        }
    }

    if (totalRegistros) {
        totalRegistros.textContent = filtrados.length !== totalBanco
            ? `${filtrados.length} de ${totalBanco}`
            : String(totalBanco);
    }

    if (!Array.isArray(filtrados) || filtrados.length === 0) {
        tabelaCorpo.innerHTML = `<tr><td colspan="${colspan}" style="text-align:center;padding:1rem;">Nenhum produto encontrado.</td></tr>`;
        return;
    }

    tabelaCorpo.innerHTML = filtrados.map((prod) => {
        const id = String(prod.id ?? '');
        const idCurto = id.length > 8 ? `${id.slice(0, 8)}…` : (id || '-');
        const nome = prod.produto || prod.nome || '-';
        const patrimonio = prod.patrimonio || '-';
        const categoria = prod.categoria || '-';
        const localizacao = prod.localizacao || '-';
        const unidade = prod.un_medida || prod.unidade || 'UN';
        const quantidade = Number(prod.quantidade) || 0;
        const loteValidade = formatarLoteValidadeTabela(prod.numero_lote, prod.validade);
        const status = calcularStatusProduto(quantidade, prod.estoque_minimo);

        return `
            <tr data-id="${escaparHtmlTabela(id)}">
                <td title="${escaparHtmlTabela(id)}" style="white-space:nowrap;font-family:monospace;font-size:12px;">${escaparHtmlTabela(idCurto)}</td>
                <td style="font-weight:600;min-width:180px;">${escaparHtmlTabela(nome)}</td>
                <td style="white-space:nowrap;">${escaparHtmlTabela(patrimonio)}</td>
                <td style="white-space:nowrap;">${escaparHtmlTabela(categoria)}</td>
                <td style="white-space:nowrap;">${escaparHtmlTabela(localizacao)}</td>
                <td style="white-space:nowrap;font-weight:700;">${escaparHtmlTabela(quantidade)}</td>
                <td style="white-space:nowrap;">${escaparHtmlTabela(unidade)}</td>
                <td style="white-space:nowrap;" title="${escaparHtmlTabela(loteValidade)}">
                    <span class="badge-status ${status.classe}">${escaparHtmlTabela(status.texto)}</span>
                </td>
                <td style="white-space:nowrap;">
                    <div class="acoes-linha">
                        <button type="button" class="btn-acao-editar" data-id="${escaparHtmlTabela(id)}" title="Editar">Editar</button>
                        <button type="button" class="btn-acao-excluir" data-id="${escaparHtmlTabela(id)}" title="Excluir">Excluir</button>
                    </div>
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

        const normalizada = lista.map((prod) => {
            const lotes = lotesPorProdutoCache.get(String(prod.id ?? '').trim()) || [];
            const qtdBanco = Number(prod.quantidade) || 0;
            if (lotes.length > 0) {
                const somaLotes = lotes.reduce((acc, l) => acc + (Number(l.quantidade_atual) || 0), 0);
                const lotePrincipal = lotes[0];
                return {
                    ...prod,
                    quantidade: somaLotes > 0 ? somaLotes : qtdBanco,
                    numero_lote: lotePrincipal.numero_lote || prod.numero_lote,
                    validade: lotePrincipal.validade || prod.validade
                };
            }
            return { ...prod, quantidade: qtdBanco };
        });

        listaProdutosCache = normalizada;
        window.listaProdutosCache = listaProdutosCache;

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
    const elBusca = document.getElementById('busca-produto')
        || document.getElementById('input-busca')
        || (typeof inputBusca !== 'undefined' ? inputBusca : null);

    if (elBusca && elBusca.dataset.filtroTabelaAnexado !== '1') {
        elBusca.dataset.filtroTabelaAnexado = '1';
        elBusca.addEventListener('input', () => renderizarLinhasTabela(listaProdutosCache));
    }

    const elFiltroStatus = document.getElementById('filtro-status')
        || document.getElementById('filtroStatus')
        || (typeof filtroStatus !== 'undefined' ? filtroStatus : null);

    if (elFiltroStatus && elFiltroStatus.dataset.filtroTabelaAnexado !== '1') {
        elFiltroStatus.dataset.filtroTabelaAnexado = '1';
        elFiltroStatus.addEventListener('change', () => renderizarLinhasTabela(listaProdutosCache));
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
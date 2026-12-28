let listaProdutosCache = [];
let listaLotesCache = [];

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

function escaparHtmlTabela(valor) {
    return String(valor ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function obterNomeProdutoRegistro(p) {
    return String(p?.produto ?? p?.nome ?? '').trim();
}

function obterUnidadeProdutoRegistro(p) {
    return String(p?.un_medida ?? p?.unidade ?? 'UN').trim();
}

function produtoEstaVencido(validadeStr) {
    if (!validadeStr) return false;
    const limpa = String(validadeStr).trim().slice(0, 10);
    const match = limpa.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match) return false;

    const dataValidade = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 23, 59, 59);
    return dataValidade < new Date();
}

function calcularStatusProduto(produto) {
    const qtd = Number(produto.quantidade) || 0;
    const minimo = Number(produto.estoque_minimo) || 0;

    if (produtoEstaVencido(produto.validade)) {
        return { codigo: 'vencido', rotulo: 'Vencido', classe: 'status-vencido' };
    }
    if (qtd <= 0) {
        return { codigo: 'zerado', rotulo: 'Sem Estoque', classe: 'status-zerado' };
    }
    if (qtd <= minimo) {
        return { codigo: 'baixo', rotulo: 'Estoque Baixo', classe: 'status-baixo' };
    }
    return { codigo: 'normal', rotulo: 'Normal', classe: 'status-normal' };
}

function atualizarCardsResumo(produtos) {
    const totalProdutos = produtos.length;
    let totalEstoqueBaixo = 0;
    let totalVencidos = 0;

    for (const p of produtos) {
        const status = calcularStatusProduto(p);
        if (status.codigo === 'vencido') {
            totalVencidos++;
        } else if (status.codigo === 'baixo' || status.codigo === 'zerado') {
            totalEstoqueBaixo++;
        }
    }

    const elTotal = document.getElementById('total-produtos')
        || document.querySelector('[data-card="total-produtos"]');
    if (elTotal) elTotal.textContent = String(totalProdutos);

    const elBaixo = document.getElementById('estoque-baixo')
        || document.querySelector('[data-card="estoque-baixo"]');
    if (elBaixo) elBaixo.textContent = String(totalEstoqueBaixo);

    const elVencidos = document.getElementById('produtos-vencidos')
        || document.querySelector('[data-card="produtos-vencidos"]');
    if (elVencidos) elVencidos.textContent = String(totalVencidos);
}

function atualizarContadorRegistros(exibidos, total) {
    const elContador = typeof totalRegistros !== 'undefined' && totalRegistros
        ? totalRegistros
        : document.querySelector('.total-registros');

    if (elContador) {
        elContador.textContent = exibidos === total
            ? `Exibindo ${total} registro${total === 1 ? '' : 's'}`
            : `Exibindo ${exibidos} de ${total} registro${total === 1 ? '' : 's'}`;
    }
}

function renderizarLinhasTabela(produtos) {
    const tbody = typeof tabelaCorpo !== 'undefined' && tabelaCorpo
        ? tabelaCorpo
        : document.getElementById('tabela-corpo');

    if (!tbody) return;

    const termoBusca = (
        (typeof inputBusca !== 'undefined' && inputBusca ? inputBusca.value : document.getElementById('id-nome')?.value) || ''
    ).trim().toLowerCase();

    const statusFiltro = (
        (typeof filtroStatus !== 'undefined' && filtroStatus ? filtroStatus.value : document.getElementById('filtro-status')?.value) || 'todos'
    ).trim().toLowerCase();

    const filtrados = produtos.filter((p) => {
        const statusObj = calcularStatusProduto(p);

        if (statusFiltro && statusFiltro !== 'todos') {
            if (statusFiltro === 'baixo' && statusObj.codigo !== 'baixo' && statusObj.codigo !== 'zerado') {
                return false;
            }
            if (statusFiltro === 'vencido' && statusObj.codigo !== 'vencido') {
                return false;
            }
            if (statusFiltro === 'normal' && statusObj.codigo !== 'normal') {
                return false;
            }
        }

        if (termoBusca) {
            const lotesDoProduto = Array.isArray(p._lotes)
                ? p._lotes.map(l => String(l.numero_lote || '')).join(' ')
                : '';

            const textoPesquisavel = [
                p.id,
                obterNomeProdutoRegistro(p),
                p.patrimonio,
                p.categoria,
                p.localizacao,
                p.numero_lote,
                p.codigo_barras,
                lotesDoProduto
            ].map(v => String(v ?? '').toLowerCase()).join(' ');

            if (!textoPesquisavel.includes(termoBusca)) {
                return false;
            }
        }

        return true;
    });

    atualizarContadorRegistros(filtrados.length, produtos.length);

    if (filtrados.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="9" style="text-align:center;padding:1.5rem;color:#64748b;">
                    Nenhum produto encontrado para o filtro aplicado.
                </td>
            </tr>
        `;
        return;
    }

    tbody.innerHTML = filtrados.map((p) => {
        const statusObj = calcularStatusProduto(p);
        const nomeExibicao = obterNomeProdutoRegistro(p) || '-';
        const unidadeExibicao = obterUnidadeProdutoRegistro(p);
        const qtdLotes = Array.isArray(p._lotes) ? p._lotes.length : 0;
        const badgeLote = qtdLotes > 1
            ? `<small style="display:block;color:#475569;">${qtdLotes} lotes ativos</small>`
            : (p.numero_lote ? `<small style="display:block;color:#475569;">Lote: ${escaparHtmlTabela(p.numero_lote)}</small>` : '');

        return `
            <tr data-produto-id="${escaparHtmlTabela(p.id)}">
                <td>${escaparHtmlTabela(p.id)}</td>
                <td>
                    <strong>${escaparHtmlTabela(nomeExibicao)}</strong>
                    ${badgeLote}
                </td>
                <td>${escaparHtmlTabela(p.patrimonio || '-')}</td>
                <td>${escaparHtmlTabela(p.categoria || '-')}</td>
                <td>${escaparHtmlTabela(p.localizacao || '-')}</td>
                <td><strong>${escaparHtmlTabela(p.quantidade ?? 0)}</strong></td>
                <td>${escaparHtmlTabela(unidadeExibicao)}</td>
                <td><span class="badge-status ${statusObj.classe}">${statusObj.rotulo}</span></td>
                <td class="acoes-tabela">
                    <button type="button" class="btn-editar-produto" data-id="${escaparHtmlTabela(p.id)}" title="Editar">Editar</button>
                    <button type="button" class="btn-excluir-produto" data-id="${escaparHtmlTabela(p.id)}" title="Excluir">Excluir</button>
                </td>
            </tr>
        `;
    }).join('');

    tbody.querySelectorAll('.btn-editar-produto').forEach((btn) => {
        btn.addEventListener('click', () => {
            const id = btn.getAttribute('data-id');
            const prod = listaProdutosCache.find(item => String(item.id) === String(id));
            if (prod && typeof iniciarEdicaoProduto === 'function') {
                iniciarEdicaoProduto(prod);
            }
        });
    });

    tbody.querySelectorAll('.btn-excluir-produto').forEach((btn) => {
        btn.addEventListener('click', () => {
            const id = btn.getAttribute('data-id');
            const prod = listaProdutosCache.find(item => String(item.id) === String(id));
            if (prod && typeof excluirProdutoPorId === 'function') {
                excluirProdutoPorId(prod);
            }
        });
    });
}

async function sincronizarSaldosDivergentes(produtosParaSincronizar) {
    if (!Array.isArray(produtosParaSincronizar) || produtosParaSincronizar.length === 0) return;

    const headers = obterHeadersTabela({
        'Content-Type': 'application/json',
        Prefer: 'return=minimal'
    });

    for (const item of produtosParaSincronizar) {
        const patch = { quantidade: item.quantidade };
        if (item.numero_lote !== undefined) patch.numero_lote = item.numero_lote;
        if (item.validade !== undefined) patch.validade = item.validade;

        await fetch(`${SUPABASE_URL}/rest/v1/produtos?id=eq.${encodeURIComponent(String(item.id))}`, {
            method: 'PATCH',
            headers,
            body: JSON.stringify(patch)
        }).catch(() => {});
    }
}

buscarProdutos = async function (forcarAtualizacao = false) {
    try {
        if (typeof SUPABASE_URL === 'undefined' || typeof SUPABASE_KEY === 'undefined') {
            return listaProdutosCache;
        }

        const headers = obterHeadersTabela();

        const [respProdutos, respLotes] = await Promise.all([
            fetch(`${SUPABASE_URL}/rest/v1/produtos?select=*&order=id.desc`, {
                method: 'GET',
                headers
            }),
            fetch(`${SUPABASE_URL}/rest/v1/lotes_produto?select=*&order=validade.asc.nullslast,id.asc`, {
                method: 'GET',
                headers
            })
        ]);

        if (!respProdutos.ok) {
            console.error('Erro ao buscar produtos:', respProdutos.status);
            return listaProdutosCache;
        }

        const produtosBrutos = await respProdutos.json();
        const lotesBrutos = respLotes.ok ? await respLotes.json() : [];

        listaLotesCache = Array.isArray(lotesBrutos) ? lotesBrutos : [];

        const mapaLotesPorProduto = new Map();
        for (const lote of listaLotesCache) {
            const pid = String(lote.produto_id ?? '');
            if (!pid) continue;
            if (!mapaLotesPorProduto.has(pid)) {
                mapaLotesPorProduto.set(pid, []);
            }
            mapaLotesPorProduto.get(pid).push(lote);
        }

        const divergentes = [];

        const produtosConsolidados = (Array.isArray(produtosBrutos) ? produtosBrutos : []).map((prod) => {
            const pid = String(prod.id ?? '');
            const todosLotesProd = mapaLotesPorProduto.get(pid) || [];
            const lotesAtivos = todosLotesProd.filter(l => (Number(l.quantidade_atual) || 0) > 0);
            const nomeNormalizado = obterNomeProdutoRegistro(prod);
            const unidadeNormalizada = obterUnidadeProdutoRegistro(prod);

            if (todosLotesProd.length > 0) {
                const somaLotes = lotesAtivos.reduce((acc, l) => acc + (Number(l.quantidade_atual) || 0), 0);
                const lotePrincipal = lotesAtivos[0] || todosLotesProd[0];

                const prodAtualizado = {
                    ...prod,
                    produto: nomeNormalizado,
                    nome: nomeNormalizado,
                    un_medida: unidadeNormalizada,
                    unidade: unidadeNormalizada,
                    quantidade: somaLotes,
                    numero_lote: lotePrincipal?.numero_lote || prod.numero_lote || null,
                    validade: lotePrincipal?.validade || prod.validade || null,
                    _lotes: lotesAtivos
                };

                if (Number(prod.quantidade) !== somaLotes) {
                    divergentes.push({
                        id: prod.id,
                        quantidade: somaLotes,
                        numero_lote: prodAtualizado.numero_lote,
                        validade: prodAtualizado.validade
                    });
                }

                return prodAtualizado;
            }

            return {
                ...prod,
                produto: nomeNormalizado,
                nome: nomeNormalizado,
                un_medida: unidadeNormalizada,
                unidade: unidadeNormalizada,
                quantidade: Number(prod.quantidade) || 0,
                _lotes: []
            };
        });

        listaProdutosCache = produtosConsolidados;
        window.listaProdutosCache = listaProdutosCache;

        if (divergentes.length > 0) {
            sincronizarSaldosDivergentes(divergentes);
        }

        atualizarCardsResumo(listaProdutosCache);
        renderizarLinhasTabela(listaProdutosCache);

        return listaProdutosCache;
    } catch (erro) {
        console.error('Erro na requisição ao buscar produtos:', erro);
        return listaProdutosCache;
    }
};

function iniciarTabelaProdutos() {
    const campoBusca = typeof inputBusca !== 'undefined' && inputBusca
        ? inputBusca
        : document.getElementById('id-nome');

    if (campoBusca && campoBusca.dataset.buscaAnexada !== '1') {
        campoBusca.dataset.buscaAnexada = '1';
        campoBusca.addEventListener('input', () => renderizarLinhasTabela(listaProdutosCache));
    }

    const selectStatus = typeof filtroStatus !== 'undefined' && filtroStatus
        ? filtroStatus
        : document.getElementById('filtro-status');

    if (selectStatus && selectStatus.dataset.filtroAnexado !== '1') {
        selectStatus.dataset.filtroAnexado = '1';
        selectStatus.addEventListener('change', () => renderizarLinhasTabela(listaProdutosCache));
    }

    buscarProdutos(true);
}

window.buscarProdutos = buscarProdutos;
window.iniciarTabelaProdutos = iniciarTabelaProdutos;
window.listaProdutosCache = listaProdutosCache;

let idEmEdicao = null;
let idParaExcluir = null;
let produtoOriginalEmEdicao = null;

function obterTokenValidoProdutos() {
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

function obterHeadersProdutos(extra = {}) {
    const tokenValido = obterTokenValidoProdutos();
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

function normalizarValidadeParaLote(valor) {
    const v = String(valor || '').trim();
    if (!v) return null;

    if (/^\d{4}-\d{2}-\d{2}$/.test(v)) {
        return v;
    }

    const br = v.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    if (br) {
        return `${br[3]}-${br[2]}-${br[1]}`;
    }

    const data = new Date(v);
    if (!Number.isNaN(data.getTime())) {
        return data.toISOString().slice(0, 10);
    }

    return null;
}

function formatarProdutoIdLote(id) {
    const num = Number(id);
    return Number.isFinite(num) ? num : id;
}

function gerarNumeroLoteAutomatico() {
    const agora = new Date();
    const ano = agora.getFullYear();
    const mes = String(agora.getMonth() + 1).padStart(2, '0');
    const dia = String(agora.getDate()).padStart(2, '0');
    const rand = Math.floor(1000 + Math.random() * 9000);
    return `LT-${ano}${mes}${dia}-${rand}`;
}

async function sugerirProximoNumeroLote() {
    try {
        if (typeof SUPABASE_URL === 'undefined' || typeof SUPABASE_KEY === 'undefined') {
            return gerarNumeroLoteAutomatico();
        }

        const resp = await fetch(
            `${SUPABASE_URL}/rest/v1/lotes_produto?select=numero_lote&numero_lote=not.is.null&order=id.desc&limit=50`,
            {
                method: 'GET',
                headers: obterHeadersProdutos()
            }
        );

        if (!resp.ok) return gerarNumeroLoteAutomatico();

        const lista = await resp.json();
        if (!Array.isArray(lista) || lista.length === 0) {
            return gerarNumeroLoteAutomatico();
        }

        let maiorSeq = 0;
        for (const item of lista) {
            const match = String(item.numero_lote || '').match(/(\d+)$/);
            if (match) {
                const n = parseInt(match[1], 10);
                if (Number.isFinite(n) && n > maiorSeq && n < 9999999) {
                    maiorSeq = n;
                }
            }
        }

        if (maiorSeq > 0) {
            return `LT-${String(maiorSeq + 1).padStart(4, '0')}`;
        }

        return gerarNumeroLoteAutomatico();
    } catch (e) {
        return gerarNumeroLoteAutomatico();
    }
}

async function preencherInputLoteSugerido() {
    const inputLote = document.getElementById('numero-lote')
        || document.getElementById('lote')
        || document.querySelector('input[name="numero_lote"]');

    if (!inputLote || idEmEdicao) return;
    if (String(inputLote.value || '').trim() !== '') return;

    const sugestao = await sugerirProximoNumeroLote();
    if (String(inputLote.value || '').trim() === '') {
        inputLote.value = sugestao;
    }
}

function prepararFormularioCadastro() {
    idEmEdicao = null;
    idParaExcluir = null;
    produtoOriginalEmEdicao = null;

    if (typeof formularioCadastro !== 'undefined' && formularioCadastro) {
        formularioCadastro.reset();
    }

    const tituloModal = document.querySelector('.container-cadastro-produto h3')
        || document.querySelector('#container-cadastro h3');
    if (tituloModal) {
        tituloModal.textContent = 'Cadastrar Novo Produto';
    }

    const btnSalvar = document.querySelector('.cadastrar-btn button[type="submit"]')
        || document.querySelector('.cadastrar-btn button')
        || document.querySelector('#formulario-cadastro button[type="submit"]');
    if (btnSalvar) {
        btnSalvar.textContent = 'Cadastrar Produto';
    }

    const campoLote = document.getElementById('numero-lote')
        || document.getElementById('lote')
        || document.querySelector('input[name="numero_lote"]');
    if (campoLote) {
        campoLote.closest('.form-group, .campo-grupo, div')?.style?.removeProperty('display');
    }

    const campoValidade = document.getElementById('validade')
        || document.querySelector('input[name="validade"]');
    if (campoValidade) {
        campoValidade.closest('.form-group, .campo-grupo, div')?.style?.removeProperty('display');
    }

    preencherInputLoteSugerido();
}

async function sincronizarProdutoComLotes(produtoId, fallbackDados = {}) {
    const pid = formatarProdutoIdLote(produtoId);
    const headers = obterHeadersProdutos({
        'Content-Type': 'application/json',
        Prefer: 'return=minimal'
    });

    const respLotes = await fetch(
        `${SUPABASE_URL}/rest/v1/lotes_produto?select=id,numero_lote,validade,quantidade_atual&produto_id=eq.${encodeURIComponent(String(pid))}&quantidade_atual=gt.0&order=validade.asc.nullslast,id.asc`,
        {
            method: 'GET',
            headers: obterHeadersProdutos()
        }
    );

    if (!respLotes.ok) return null;

    const lotesAtivos = await respLotes.json();
    if (!Array.isArray(lotesAtivos)) return null;

    const somaTotal = lotesAtivos.reduce((acc, item) => acc + (Number(item.quantidade_atual) || 0), 0);
    const lotePrincipal = lotesAtivos[0] || null;

    const patchProduto = {
        quantidade: somaTotal
    };

    if (lotePrincipal) {
        patchProduto.numero_lote = lotePrincipal.numero_lote || fallbackDados.numero_lote || null;
        patchProduto.validade = lotePrincipal.validade || fallbackDados.validade || null;
    } else {
        if (Object.prototype.hasOwnProperty.call(fallbackDados, 'numero_lote')) {
            patchProduto.numero_lote = fallbackDados.numero_lote;
        }
        if (Object.prototype.hasOwnProperty.call(fallbackDados, 'validade')) {
            patchProduto.validade = fallbackDados.validade;
        }
    }

    await fetch(`${SUPABASE_URL}/rest/v1/produtos?id=eq.${encodeURIComponent(String(pid))}`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify(patchProduto)
    }).catch(() => {});

    return {
        somaTotal,
        lotePrincipal,
        lotesAtivos
    };
}

async function salvarOuAtualizarLotesNaEdicao(produtoId, novaQtdTotal, numeroLoteInformado, validadeNormalizada) {
    const pid = formatarProdutoIdLote(produtoId);
    const headers = obterHeadersProdutos({
        'Content-Type': 'application/json',
        Prefer: 'return=minimal'
    });

    const respLotes = await fetch(
        `${SUPABASE_URL}/rest/v1/lotes_produto?select=*&produto_id=eq.${encodeURIComponent(String(pid))}&order=validade.asc.nullslast,id.asc`,
        {
            method: 'GET',
            headers: obterHeadersProdutos()
        }
    );

    if (!respLotes.ok) return;

    const todosLotes = await respLotes.json();
    if (!Array.isArray(todosLotes) || todosLotes.length === 0) {
        if (novaQtdTotal > 0 || numeroLoteInformado || validadeNormalizada) {
            await fetch(`${SUPABASE_URL}/rest/v1/lotes_produto`, {
                method: 'POST',
                headers,
                body: JSON.stringify({
                    produto_id: pid,
                    numero_lote: numeroLoteInformado || gerarNumeroLoteAutomatico(),
                    validade: validadeNormalizada || null,
                    quantidade_inicial: novaQtdTotal,
                    quantidade_atual: novaQtdTotal
                })
            });
        }
        return;
    }

    const lotesAtivos = todosLotes.filter(l => (Number(l.quantidade_atual) || 0) > 0);
    const listaTrabalho = lotesAtivos.length > 0 ? lotesAtivos : [todosLotes[0]];
    const somaAtualLotes = listaTrabalho.reduce((acc, l) => acc + (Number(l.quantidade_atual) || 0), 0);
    const diferenca = novaQtdTotal - somaAtualLotes;

    const loteAlvo = (numeroLoteInformado
        ? listaTrabalho.find(l => String(l.numero_lote || '').trim() === numeroLoteInformado)
        : null) || listaTrabalho[0];

    const patchPrincipal = {};
    if (numeroLoteInformado) {
        patchPrincipal.numero_lote = numeroLoteInformado;
    }
    if (validadeNormalizada !== undefined) {
        patchPrincipal.validade = validadeNormalizada;
    }

    if (diferenca === 0) {
        if (Object.keys(patchPrincipal).length > 0) {
            await fetch(`${SUPABASE_URL}/rest/v1/lotes_produto?id=eq.${encodeURIComponent(String(loteAlvo.id))}`, {
                method: 'PATCH',
                headers,
                body: JSON.stringify(patchPrincipal)
            });
        }
        return;
    }

    if (diferenca > 0) {
        const novaQtdLoteAlvo = (Number(loteAlvo.quantidade_atual) || 0) + diferenca;
        patchPrincipal.quantidade_atual = novaQtdLoteAlvo;
        if (Number(loteAlvo.quantidade_inicial || 0) < novaQtdLoteAlvo) {
            patchPrincipal.quantidade_inicial = novaQtdLoteAlvo;
        }

        await fetch(`${SUPABASE_URL}/rest/v1/lotes_produto?id=eq.${encodeURIComponent(String(loteAlvo.id))}`, {
            method: 'PATCH',
            headers,
            body: JSON.stringify(patchPrincipal)
        });
        return;
    }

    let restanteParaAbater = Math.abs(diferenca);
    for (let i = listaTrabalho.length - 1; i >= 0; i--) {
        const lote = listaTrabalho[i];
        const saldoLote = Number(lote.quantidade_atual) || 0;
        const abate = Math.min(saldoLote, restanteParaAbater);
        const novoSaldoLote = Math.max(0, saldoLote - abate);
        restanteParaAbater -= abate;

        const patchItem = {
            quantidade_atual: novoSaldoLote
        };

        if (lote.id === loteAlvo.id) {
            Object.assign(patchItem, patchPrincipal);
        }

        await fetch(`${SUPABASE_URL}/rest/v1/lotes_produto?id=eq.${encodeURIComponent(String(lote.id))}`, {
            method: 'PATCH',
            headers,
            body: JSON.stringify(patchItem)
        });
    }
}

function lerCamposFormularioProduto() {
    const produtoNome = (
        document.getElementById('nome')?.value
        || document.getElementById('produto')?.value
        || document.querySelector('input[name="produto"], input[name="nome"]')?.value
        || ''
    ).trim();

    const patrimonio = (
        document.getElementById('patrimonio')?.value
        || document.querySelector('input[name="patrimonio"]')?.value
        || ''
    ).trim();

    const categoria = (
        document.getElementById('categoria')?.value
        || document.querySelector('select[name="categoria"], input[name="categoria"]')?.value
        || ''
    ).trim();

    const localizacao = (
        document.getElementById('localizacao')?.value
        || document.querySelector('input[name="localizacao"]')?.value
        || ''
    ).trim();

    const unMedida = (
        document.getElementById('unidade')?.value
        || document.getElementById('un_medida')?.value
        || document.querySelector('select[name="un_medida"], select[name="unidade"], input[name="un_medida"], input[name="unidade"]')?.value
        || 'UN'
    ).trim();

    const quantidadeBruta = document.getElementById('quantidade')?.value
        ?? document.querySelector('input[name="quantidade"]')?.value
        ?? '0';
    const quantidade = Math.max(0, Number(quantidadeBruta) || 0);

    const estoqueMinimoBruto = document.getElementById('estoque-minimo')?.value
        ?? document.getElementById('estoque_minimo')?.value
        ?? document.querySelector('input[name="estoque_minimo"]')?.value
        ?? '0';
    const estoque_minimo = Math.max(0, Number(estoqueMinimoBruto) || 0);

    const numeroLote = (
        document.getElementById('numero-lote')?.value
        || document.getElementById('lote')?.value
        || document.querySelector('input[name="numero_lote"]')?.value
        || ''
    ).trim();

    const validadeRaw = (
        document.getElementById('validade')?.value
        || document.querySelector('input[name="validade"]')?.value
        || ''
    ).trim();
    const validade = normalizarValidadeParaLote(validadeRaw);

    const codigoBarras = (
        document.getElementById('codigo-barras')?.value
        || document.getElementById('codigo_barras')?.value
        || document.querySelector('input[name="codigo_barras"]')?.value
        || ''
    ).trim();

    return {
        produto: produtoNome,
        patrimonio: patrimonio || null,
        categoria: categoria || null,
        localizacao: localizacao || null,
        un_medida: unMedida || 'UN',
        quantidade,
        estoque_minimo,
        numero_lote: numeroLote || null,
        validade,
        codigo_barras: codigoBarras || null
    };
}

async function iniciarEdicaoProduto(produtoObj) {
    if (!produtoObj || produtoObj.id === undefined || produtoObj.id === null) return;

    window.modoMovimentacaoAtivo = false;
    const form = typeof formularioCadastro !== 'undefined' && formularioCadastro
        ? formularioCadastro
        : document.querySelector('.form-cadastro');
    if (form) {
        delete form.dataset.modo;
    }

    idEmEdicao = produtoObj.id;
    produtoOriginalEmEdicao = { ...produtoObj };

    const setValor = (seletores, valor) => {
        for (const sel of seletores) {
            const el = document.querySelector(sel);
            if (el) {
                el.value = valor ?? '';
                return;
            }
        }
    };

    setValor(['#nome', '#produto', 'input[name="produto"]', 'input[name="nome"]'], produtoObj.produto ?? produtoObj.nome ?? '');
    setValor(['#patrimonio', 'input[name="patrimonio"]'], produtoObj.patrimonio || '');
    setValor(['#categoria', 'select[name="categoria"]', 'input[name="categoria"]'], produtoObj.categoria || '');
    setValor(['#localizacao', 'input[name="localizacao"]'], produtoObj.localizacao || '');
    setValor(['#unidade', '#un_medida', 'select[name="un_medida"]', 'select[name="unidade"]', 'input[name="un_medida"]', 'input[name="unidade"]'], produtoObj.un_medida ?? produtoObj.unidade ?? 'UN');
    setValor(['#quantidade', 'input[name="quantidade"]'], produtoObj.quantidade ?? 0);
    setValor(['#estoque-minimo', '#estoque_minimo', 'input[name="estoque_minimo"]'], produtoObj.estoque_minimo ?? 0);
    setValor(['#numero-lote', '#lote', 'input[name="numero_lote"]'], produtoObj.numero_lote || '');
    setValor(['#validade', 'input[name="validade"]'], normalizarValidadeParaLote(produtoObj.validade) || '');
    setValor(['#codigo-barras', '#codigo_barras', 'input[name="codigo_barras"]'], produtoObj.codigo_barras || '');

    const tituloModal = document.querySelector('.container-cadastro-produto h3')
        || document.querySelector('#container-cadastro h3');
    if (tituloModal) {
        tituloModal.textContent = `Editar Produto #${produtoObj.id}`;
    }

    const btnSalvar = document.querySelector('.cadastrar-btn button[type="submit"]')
        || document.querySelector('.cadastrar-btn button')
        || document.querySelector('#formulario-cadastro button[type="submit"]');
    if (btnSalvar) {
        btnSalvar.textContent = 'Salvar Alterações';
    }

    const secao = document.querySelector('.container-cadastro-produto')
        || document.getElementById('container-cadastro');
    if (secao) {
        secao.style.display = 'flex';
        secao.style.flexDirection = 'column';
        secao.style.justifyContent = 'center';
        secao.style.alignItems = 'center';
        secao.style.position = 'fixed';
        secao.style.top = '0';
        secao.style.left = '0';
        secao.style.width = '100vw';
        secao.style.height = '100vh';
        secao.style.overflowY = 'auto';
        secao.style.padding = '1.5rem';
        secao.style.zIndex = '999';
        secao.style.background = 'rgba(0, 0, 0, 0.65)';
        secao.style.margin = '0';
        secao.style.maxWidth = 'none';
        secao.style.borderRadius = '0';
    }
}

async function cadastrarOuEditarProduto(event) {
    if (event && typeof event.preventDefault === 'function') {
        event.preventDefault();
    }

    const form = typeof formularioCadastro !== 'undefined' && formularioCadastro
        ? formularioCadastro
        : document.querySelector('.form-cadastro');
    const modoForm = form?.dataset?.modo || '';
    if ((typeof window.modoMovimentacaoAtivo !== 'undefined' && window.modoMovimentacaoAtivo) || modoForm === 'entrada' || modoForm === 'saida') {
        return;
    }

    const dados = lerCamposFormularioProduto();
    if (!dados.produto) {
        alert('Informe o nome do produto.');
        return;
    }

    const responsavelAtual = typeof obterNomeUsuarioAtual === 'function'
        ? obterNomeUsuarioAtual()
        : (localStorage.getItem('usuarioNome') || 'Sistema');

    const headers = obterHeadersProdutos({
        'Content-Type': 'application/json',
        Prefer: 'return=representation'
    });

    try {
        if (idEmEdicao !== null && idEmEdicao !== undefined) {
            const pid = formatarProdutoIdLote(idEmEdicao);
            const payloadEdicao = {
                produto: dados.produto,
                patrimonio: dados.patrimonio,
                categoria: dados.categoria,
                localizacao: dados.localizacao,
                un_medida: dados.un_medida,
                quantidade: dados.quantidade,
                estoque_minimo: dados.estoque_minimo,
                numero_lote: dados.numero_lote,
                validade: dados.validade,
                codigo_barras: dados.codigo_barras
            };

            const resp = await fetch(
                `${SUPABASE_URL}/rest/v1/produtos?id=eq.${encodeURIComponent(String(pid))}`,
                {
                    method: 'PATCH',
                    headers,
                    body: JSON.stringify(payloadEdicao)
                }
            );

            if (!resp.ok) {
                const erroTexto = await resp.text().catch(() => '');
                alert(`Erro ao atualizar produto (${resp.status}): ${erroTexto}`);
                return;
            }

            await salvarOuAtualizarLotesNaEdicao(
                pid,
                dados.quantidade,
                dados.numero_lote,
                dados.validade
            );

            await sincronizarProdutoComLotes(pid, {
                numero_lote: dados.numero_lote,
                validade: dados.validade
            });

            if (typeof registrarHistoricoEstoque === 'function') {
                await registrarHistoricoEstoque({
                    tipo: 'EDIÇÃO',
                    produto_id: pid,
                    produto_nome: dados.produto,
                    quantidade: dados.quantidade,
                    unidade: dados.un_medida,
                    detalhe: dados.numero_lote ? `Lote: ${dados.numero_lote}` : 'Produto atualizado'
                });
            }

            alert('Produto atualizado com sucesso!');
        } else {
            const loteNovo = dados.numero_lote || await sugerirProximoNumeroLote();
            const payloadNovo = {
                produto: dados.produto,
                patrimonio: dados.patrimonio,
                categoria: dados.categoria,
                localizacao: dados.localizacao,
                un_medida: dados.un_medida,
                quantidade: dados.quantidade,
                estoque_minimo: dados.estoque_minimo,
                numero_lote: loteNovo,
                validade: dados.validade,
                codigo_barras: dados.codigo_barras,
                cadastrado_por: responsavelAtual
            };

            const resp = await fetch(`${SUPABASE_URL}/rest/v1/produtos`, {
                method: 'POST',
                headers,
                body: JSON.stringify(payloadNovo)
            });

            if (!resp.ok) {
                const erroTexto = await resp.text().catch(() => '');
                alert(`Erro ao cadastrar produto (${resp.status}): ${erroTexto}`);
                return;
            }

            const criados = await resp.json().catch(() => []);
            const produtoCriado = Array.isArray(criados) ? criados[0] : criados;

            if (produtoCriado && produtoCriado.id !== undefined) {
                const pid = formatarProdutoIdLote(produtoCriado.id);
                const respLote = await fetch(`${SUPABASE_URL}/rest/v1/lotes_produto`, {
                    method: 'POST',
                    headers: obterHeadersProdutos({
                        'Content-Type': 'application/json',
                        Prefer: 'return=minimal'
                    }),
                    body: JSON.stringify({
                        produto_id: pid,
                        numero_lote: loteNovo,
                        validade: dados.validade,
                        quantidade_inicial: dados.quantidade,
                        quantidade_atual: dados.quantidade
                    })
                });

                if (!respLote.ok) {
                    const erroLote = await respLote.text().catch(() => '');
                    alert(`Produto cadastrado, mas houve erro ao salvar o lote (${respLote.status}): ${erroLote}`);
                }

                await sincronizarProdutoComLotes(pid, {
                    numero_lote: loteNovo,
                    validade: dados.validade
                });

                if (typeof registrarHistoricoEstoque === 'function') {
                    await registrarHistoricoEstoque({
                        tipo: 'CADASTRO',
                        produto_id: pid,
                        produto_nome: dados.produto,
                        quantidade: dados.quantidade,
                        unidade: dados.un_medida,
                        detalhe: `Lote inicial: ${loteNovo}`
                    });
                }
            }

            alert('Produto cadastrado com sucesso!');
        }

        const secao = document.querySelector('.container-cadastro-produto')
            || document.getElementById('container-cadastro');
        if (secao) secao.style.display = 'none';

        prepararFormularioCadastro();

        if (typeof buscarProdutos === 'function') {
            await buscarProdutos(true);
        }
        if (typeof renderizarHistoricoEstoque === 'function') {
            await renderizarHistoricoEstoque();
        }
        if (typeof atualizarTotaisMesCards === 'function') {
            await atualizarTotaisMesCards();
        }
    } catch (erro) {
        console.error('Erro ao salvar produto:', erro);
        alert('Erro de conexão ao salvar o produto.');
    }
}

async function excluirProdutoPorId(produtoObj) {
    if (!produtoObj || produtoObj.id === undefined || produtoObj.id === null) return;

    const pid = formatarProdutoIdLote(produtoObj.id);
    const nomeProd = produtoObj.produto ?? produtoObj.nome ?? `Produto #${pid}`;
    const confirmar = confirm(`Deseja realmente excluir o produto "${nomeProd}"?`);
    if (!confirmar) return;

    try {
        const resp = await fetch(
            `${SUPABASE_URL}/rest/v1/produtos?id=eq.${encodeURIComponent(String(pid))}`,
            {
                method: 'DELETE',
                headers: obterHeadersProdutos({ Prefer: 'return=minimal' })
            }
        );

        if (!resp.ok) {
            const erroTexto = await resp.text().catch(() => '');
            alert(`Erro ao excluir produto (${resp.status}): ${erroTexto}`);
            return;
        }

        await fetch(
            `${SUPABASE_URL}/rest/v1/lotes_produto?produto_id=eq.${encodeURIComponent(String(pid))}`,
            {
                method: 'DELETE',
                headers: obterHeadersProdutos({ Prefer: 'return=minimal' })
            }
        ).catch(() => {});

        if (typeof registrarHistoricoEstoque === 'function') {
            await registrarHistoricoEstoque({
                tipo: 'EXCLUSÃO',
                produto_id: pid,
                produto_nome: nomeProd,
                quantidade: produtoObj.quantidade ?? 0,
                unidade: produtoObj.un_medida ?? produtoObj.unidade ?? 'UN',
                detalhe: 'Produto excluído do inventário'
            });
        }

        if (typeof buscarProdutos === 'function') {
            await buscarProdutos(true);
        }
        if (typeof renderizarHistoricoEstoque === 'function') {
            await renderizarHistoricoEstoque();
        }
        if (typeof atualizarTotaisMesCards === 'function') {
            await atualizarTotaisMesCards();
        }
    } catch (erro) {
        console.error('Erro ao excluir produto:', erro);
        alert('Erro de conexão ao excluir o produto.');
    }
}

function inicializarEventosProdutos() {
    const form = typeof formularioCadastro !== 'undefined' && formularioCadastro
        ? formularioCadastro
        : document.querySelector('.form-cadastro');

    if (form && form.dataset.submitProdutosAnexado !== '1') {
        form.dataset.submitProdutosAnexado = '1';
        form.addEventListener('submit', cadastrarOuEditarProduto);
    }

    preencherInputLoteSugerido();
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', inicializarEventosProdutos);
} else {
    inicializarEventosProdutos();
}

window.prepararFormularioCadastro = prepararFormularioCadastro;
window.iniciarEdicaoProduto = iniciarEdicaoProduto;
window.excluirProdutoPorId = excluirProdutoPorId;
window.sincronizarProdutoComLotes = sincronizarProdutoComLotes;
window.normalizarValidadeParaLote = normalizarValidadeParaLote;
window.formatarProdutoIdLote = formatarProdutoIdLote;
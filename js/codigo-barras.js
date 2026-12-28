function iniciarLeitorCodigoBarras() {
    if (window.__leitorCodigoBarrasAtivo) return;
    window.__leitorCodigoBarrasAtivo = true;

    const formAlvo = (typeof formularioCadastro !== 'undefined' && formularioCadastro)
        ? formularioCadastro
        : document.querySelector('.container-cadastro-produto form, #form-cadastro, form');

    if (!formAlvo) return;

    const limpar = (v) => String(v || '').replace(/[\r\n\t\s]+/g, '').trim();
    const normalizar = (v) => limpar(v).replace(/^0+/, '');
    const fila = new Map();
    const lotesDisponiveisCache = new Map();

    const obterTokenValido = () => {
        if (typeof obterTokenValidoProdutos === 'function') {
            return obterTokenValidoProdutos();
        }
        const rawToken = localStorage.getItem('tokenEstoque') || (typeof token !== 'undefined' ? token : '');
        if (rawToken && rawToken !== 'null' && rawToken !== 'undefined' && rawToken.split('.').length === 3) {
            try {
                const payload = JSON.parse(atob(rawToken.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
                if (!payload.exp || (payload.exp * 1000) > Date.now()) {
                    return rawToken;
                }
            } catch (_) {}
        }
        return SUPABASE_KEY;
    };

    const formatarProdutoId = (idBruto) => {
        if (typeof formatarProdutoIdLote === 'function') {
            return formatarProdutoIdLote(idBruto);
        }
        const str = String(idBruto ?? '').trim();
        if (/^\d+$/.test(str)) return Number(str);
        return str;
    };

    const normalizarValidade = (validadeBruta) => {
        if (typeof normalizarValidadeParaLote === 'function') {
            return normalizarValidadeParaLote(validadeBruta);
        }
        const limpo = String(validadeBruta ?? '').trim();
        if (!limpo || /indeterminado/i.test(limpo)) return null;
        const matchISO = limpo.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})$/);
        if (matchISO) {
            return `${matchISO[1]}-${String(Number(matchISO[2])).padStart(2, '0')}-${String(Number(matchISO[3])).padStart(2, '0')}`;
        }
        const matchBR = limpo.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/);
        if (matchBR) {
            let ano = Number(matchBR[3]);
            if (ano < 100) ano += 2000;
            return `${ano}-${String(Number(matchBR[2])).padStart(2, '0')}-${String(Number(matchBR[1])).padStart(2, '0')}`;
        }
        return limpo;
    };

    const obterContainerModal = () => formAlvo.closest('.container-cadastro-produto') || formAlvo;

    const modoTexto = () => {
        const container = obterContainerModal();
        const titulo = container?.querySelector('#titulo-form, h2, h3')?.textContent || '';
        const modoForm = formAlvo?.dataset?.modo || container?.dataset?.modo || '';
        return `${modoForm} ${titulo}`;
    };

    const ehSaida = () => /sa[ií]da|retir/i.test(modoTexto());
    const ehEntrada = () => /entrada/i.test(modoTexto());
    const ehMov = () => ehSaida() || ehEntrada();

    const h = (t, a = {}, f = []) => {
        const e = document.createElement(t);
        Object.entries(a).forEach(([k, v]) => {
            if (k === 'text') e.textContent = v;
            else if (k === 'on') Object.entries(v).forEach(([ev, fn]) => e.addEventListener(ev, fn));
            else e.setAttribute(k, v);
        });
        e.append(...f);
        return e;
    };

    const APROVADORES_SAIDA = [
        'thiago.bernardes@londrina.pr.gov.br',
        '8b55eb51-13e2-4e47-9569-d748c97e0000',
        'thaisa.gabriela@londrina.pr.gov.br',
        '2e2676ef-3941-4564-b078-2bf29f15c004'
    ];

    const normalizarTextoPermissao = (v) => String(v || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .trim()
        .toLowerCase();

    const ehAprovadorSaida = () => {
        let emailToken = '';
        let subToken = '';
        try {
            const rawToken = obterTokenValido();
            if (rawToken && rawToken !== SUPABASE_KEY && rawToken.split('.').length === 3) {
                const payload = JSON.parse(atob(rawToken.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
                emailToken = payload.email || '';
                subToken = payload.sub || '';
            }
        } catch (_) {}

        const refsUsuario = [
            localStorage.getItem('usuarioEmail'),
            localStorage.getItem('usuarioId'),
            emailToken,
            subToken
        ].map(normalizarTextoPermissao).filter(Boolean);

        const aprovadoresNorm = APROVADORES_SAIDA.map(normalizarTextoPermissao);
        return refsUsuario.some((ref) => aprovadoresNorm.includes(ref));
    };

    const montarFiltroCodigo = (codigoRaw) => {
        const limpo = limpar(codigoRaw);
        const semZeros = normalizar(limpo);
        const candidatos = Array.from(new Set([limpo, semZeros, `0${limpo}`].filter(Boolean)));
        return candidatos.map((c) => `codigo_barras.eq.${encodeURIComponent(c)}`).join(',');
    };

    const boxExistente = document.getElementById('lote-bipe');
    if (boxExistente) boxExistente.remove();

    const box = h('div', {
        id: 'lote-bipe',
        style: 'display:none;width:100%;margin-top:12px;padding:12px;border:1px solid #cbd5e1;border-radius:8px;background:#f8fafc;box-sizing:border-box'
    });
    const listaEl = h('div', { style: 'display:grid;gap:6px;margin:8px 0' });
    const campoLoteEl = h('input', {
        type: 'text',
        id: 'numero-lote-mov',
        placeholder: 'Número do lote (opcional)',
        style: 'flex:1;min-width:160px;padding:6px 8px;border:1px solid #cbd5e1;border-radius:6px;background:#fff;font-size:12px'
    });
    const selectLoteSaidaEl = h('select', {
        id: 'lote-saida-select',
        style: 'display:none;flex:1;min-width:180px;padding:6px 8px;border:1px solid #cbd5e1;border-radius:6px;background:#fff;font-size:12px'
    }, [h('option', { value: '', text: 'Saída automática (validade/lote)' })]);

    const btnAdicionar = h('button', {
        type: 'button',
        text: 'Adicionar ao lote',
        style: 'padding:7px 12px;border:1px solid #202b3a;border-radius:6px;background:#fff;color:#202b3a;font-weight:700;cursor:pointer'
    });
    const btnAplicar = h('button', {
        type: 'button',
        text: 'Aplicar lote',
        style: 'display:none;padding:7px 14px;border:0;border-radius:6px;background:#202b3a;color:#fff;font-weight:700;cursor:pointer'
    });
    const btnLimpar = h('button', {
        type: 'button',
        text: 'Limpar',
        style: 'display:none;padding:7px 10px;border:1px solid #cbd5e1;border-radius:6px;background:#fff;cursor:pointer'
    });

    box.append(
        h('strong', { text: 'Movimentação em lote (vários produtos)' }),
        h('div', { style: 'display:flex;gap:8px;flex-wrap:wrap;margin-top:6px' }, [campoLoteEl, selectLoteSaidaEl]),
        listaEl,
        h('div', { style: 'display:flex;gap:8px;flex-wrap:wrap;margin-top:6px' }, [btnAdicionar, btnAplicar, btnLimpar])
    );

    const areaBotoesForm = formAlvo.querySelector('.cadastrar-btn');
    if (areaBotoesForm) {
        areaBotoesForm.insertAdjacentElement('beforebegin', box);
    } else {
        formAlvo.appendChild(box);
    }

    async function carregarLotesDoProduto(produtoId, authToken) {
        if (!produtoId) return [];
        const resp = await fetch(
            `${SUPABASE_URL}/rest/v1/lotes_produto?produto_id=eq.${encodeURIComponent(String(produtoId))}&quantidade_atual=gt.0&order=validade.asc.nullslast,id.asc`,
            { headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${authToken}` } }
        );
        if (!resp.ok) return [];
        const dados = await resp.json();
        const lista = Array.isArray(dados) ? dados : [];
        lotesDisponiveisCache.set(String(produtoId), lista);
        return lista;
    }

    async function sincronizarSaldoProdutoComLotes(produtoId, headers, saldoFallback = null) {
        const respLotes = await fetch(
            `${SUPABASE_URL}/rest/v1/lotes_produto?select=quantidade_atual,numero_lote,validade&produto_id=eq.${encodeURIComponent(String(produtoId))}&quantidade_atual=gt.0&order=validade.asc.nullslast,id.asc`,
            { headers }
        );
        if (!respLotes.ok) return saldoFallback;
        const lotesAtivos = await respLotes.json();
        if (!Array.isArray(lotesAtivos)) return saldoFallback;

        const somaLotes = lotesAtivos.reduce((acc, item) => acc + (Number(item.quantidade_atual) || 0), 0);
        const novoSaldo = lotesAtivos.length > 0 ? somaLotes : (saldoFallback ?? 0);
        const lotePrincipal = lotesAtivos[0] || null;

        const patchProd = { quantidade: novoSaldo };
        if (lotePrincipal) {
            patchProd.numero_lote = lotePrincipal.numero_lote || null;
            if (lotePrincipal.validade) patchProd.validade = lotePrincipal.validade;
        }

        await fetch(`${SUPABASE_URL}/rest/v1/produtos?id=eq.${encodeURIComponent(String(produtoId))}`, {
            method: 'PATCH',
            headers,
            body: JSON.stringify(patchProd)
        }).catch(() => {});

        return novoSaldo;
    }

    async function atualizarOpcoesLoteSaida(produtoId, loteSelecionado = '') {
        if (!ehSaida()) {
            selectLoteSaidaEl.style.display = 'none';
            campoLoteEl.style.display = 'inline-block';
            return;
        }
        selectLoteSaidaEl.style.display = 'inline-block';
        campoLoteEl.style.display = 'none';
        const authToken = obterTokenValido();
        const lotes = produtoId ? await carregarLotesDoProduto(produtoId, authToken) : [];
        selectLoteSaidaEl.replaceChildren(h('option', { value: '', text: 'Saída automática (validade/lote)' }));
        lotes.forEach((lote) => {
            const numLote = limpar(lote.numero_lote) || `Lote #${lote.id}`;
            const rotulo = `${numLote}${lote.validade ? ` (Val: ${lote.validade})` : ''} - Saldo: ${Number(lote.quantidade_atual) || 0}`;
            selectLoteSaidaEl.appendChild(h('option', { value: String(lote.id), text: rotulo }));
        });
        if (loteSelecionado) selectLoteSaidaEl.value = String(loteSelecionado);
    }

    const modalVisivel = () => {
        const container = obterContainerModal();
        if (!container) return false;
        return getComputedStyle(container).display !== 'none';
    };

    const atualizarVisibilidadeBox = (forcarModo = '') => {
        const modoAtivo = forcarModo || modoTexto();
        const isSaida = /sa[ií]da|retir/i.test(modoAtivo);
        const isEntrada = /entrada/i.test(modoAtivo);
        const isMov = isSaida || isEntrada;
        const deveMostrar = (modalVisivel() && isMov) || fila.size > 0;

        box.style.display = deveMostrar ? 'block' : 'none';
        if (!deveMostrar) return;

        if (isSaida) {
            selectLoteSaidaEl.style.display = 'inline-block';
            campoLoteEl.style.display = 'none';
        } else {
            selectLoteSaidaEl.style.display = 'none';
            campoLoteEl.style.display = 'inline-block';
        }
    };

    const agendarSincronizacaoVisibilidade = (forcarModo = '') => {
        atualizarVisibilidadeBox(forcarModo);
        requestAnimationFrame(() => atualizarVisibilidadeBox(forcarModo));
        setTimeout(() => atualizarVisibilidadeBox(forcarModo), 20);
        setTimeout(() => atualizarVisibilidadeBox(forcarModo), 120);
    };

    const renderFila = () => {
        atualizarVisibilidadeBox();
        btnAplicar.style.display = btnLimpar.style.display = fila.size ? 'inline-block' : 'none';
        listaEl.replaceChildren(...Array.from(fila.values(), (it) => {
            const maxItem = ehSaida() ? Math.max(Number(it.maxLote ?? it.estoque), 1) : 999999;
            const inp = h('input', { type: 'number', min: '1', value: String(it.qtd), style: 'width:64px;padding:4px' });
            if (ehSaida()) inp.max = String(maxItem);
            inp.addEventListener('input', () => {
                it.qtd = Math.max(1, Math.min(maxItem, parseInt(inp.value, 10) || 1));
                inp.value = String(it.qtd);
            });
            const selLoteLinha = ehSaida()
                ? h('select', { style: 'max-width:165px;padding:4px;font-size:11px' }, [h('option', { value: '', text: 'Auto (validade)' })])
                : null;
            if (selLoteLinha) {
                const lotesProd = lotesDisponiveisCache.get(String(it.id)) || [];
                lotesProd.forEach((lote) => {
                    const numLote = limpar(lote.numero_lote) || `Lote #${lote.id}`;
                    selLoteLinha.appendChild(h('option', { value: String(lote.id), text: `${numLote} (${Number(lote.quantidade_atual) || 0})` }));
                });
                selLoteLinha.value = it.loteId || '';
                selLoteLinha.addEventListener('change', () => {
                    it.loteId = selLoteLinha.value;
                    const escolhido = lotesProd.find((l) => String(l.id) === String(it.loteId));
                    if (escolhido) {
                        it.numero_lote = limpar(escolhido.numero_lote) || `Lote #${escolhido.id}`;
                        it.maxLote = Number(escolhido.quantidade_atual) || 0;
                        if (it.qtd > it.maxLote && it.maxLote > 0) {
                            it.qtd = it.maxLote;
                            inp.value = String(it.qtd);
                        }
                    } else {
                        it.numero_lote = '';
                        it.maxLote = it.estoque;
                    }
                });
            }
            const infoLoteTxt = !ehSaida() && it.numero_lote ? ` | Lote: ${it.numero_lote}` : '';
            const btnRemover = h('button', {
                type: 'button',
                text: '×',
                style: 'padding:2px 7px;border:1px solid #cbd5e1;border-radius:4px;background:#fff;cursor:pointer',
                on: { click: () => { fila.delete(it.chave); renderFila(); } }
            });
            const filhosDir = selLoteLinha ? [selLoteLinha, inp, btnRemover] : [inp, btnRemover];
            return h(
                'div',
                { style: 'display:flex;align-items:center;justify-content:space-between;gap:8px;background:#fff;padding:6px 8px;border:1px solid #e2e8f0;border-radius:6px;font-size:12px' },
                [h('span', { text: `${it.produto} (atual: ${it.estoque}${infoLoteTxt})` }), h('div', { style: 'display:flex;align-items:center;gap:6px' }, filhosDir)]
            );
        }));
    };

    const resetarLeitor = () => {
        fila.clear();
        if (campoLoteEl) campoLoteEl.value = '';
        if (selectLoteSaidaEl) selectLoteSaidaEl.value = '';
        renderFila();
    };

    btnLimpar.addEventListener('click', () => {
        resetarLeitor();
        agendarSincronizacaoVisibilidade();
    });

    document.addEventListener('click', (e) => {
        const alvo = e.target.closest('button, a');
        if (!alvo) return;
        const id = alvo.id || '';
        const txt = (alvo.textContent || '').trim();

        if (id === 'btn-entrada' || /nova\s+entrada/i.test(txt)) {
            formAlvo.dataset.modo = 'entrada';
            resetarLeitor();
            agendarSincronizacaoVisibilidade('entrada');
        } else if (id === 'btn-saida' || /nova\s+sa[ií]da/i.test(txt)) {
            formAlvo.dataset.modo = 'saida';
            resetarLeitor();
            agendarSincronizacaoVisibilidade('saida');
        } else if (id === 'btn-cadastrar' || id === 'btn-cadastro' || /cadastrar\s+produto/i.test(txt) || alvo.classList.contains('editar')) {
            delete formAlvo.dataset.modo;
            resetarLeitor();
            box.style.display = 'none';
        }
    });

    formAlvo.addEventListener('reset', resetarLeitor);

    const alvoObservacao = obterContainerModal();
    if (alvoObservacao && typeof MutationObserver !== 'undefined') {
        const observador = new MutationObserver(() => atualizarVisibilidadeBox());
        observador.observe(alvoObservacao, {
            attributes: true,
            childList: true,
            subtree: true,
            attributeFilter: ['style', 'class', 'data-modo']
        });
    }

    agendarSincronizacaoVisibilidade();

    async function buscarProdutoPorNomeOuId(termoRaw, authToken) {
        const termo = String(termoRaw || '').replace(/\s+/g, ' ').trim();
        if (!termo) return null;

        const resp = await fetch(
            `${SUPABASE_URL}/rest/v1/produtos?select=*&produto=ilike.${encodeURIComponent(termo)}`,
            { headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${authToken}` } }
        );
        if (!resp.ok) {
            const detalheErro = await resp.text().catch(() => '');
            throw new Error(`Erro ao buscar produto (${resp.status}): ${detalheErro}`);
        }
        const lista = await resp.json();
        if (!Array.isArray(lista) || lista.length === 0) return null;

        const normalizarNome = (s) => String(s || '').replace(/\s+/g, ' ').trim().toLowerCase();
        return lista.find((item) => normalizarNome(item.produto) === normalizarNome(termo)) || lista[0];
    }

    document.getElementById('produto')?.addEventListener('change', async (e) => {
        if (!ehSaida()) return;
        const nomeProd = String(e.target?.value || '').trim();
        if (!nomeProd) {
            await atualizarOpcoesLoteSaida('');
            return;
        }
        try {
            const authToken = obterTokenValido();
            const prod = await buscarProdutoPorNomeOuId(nomeProd, authToken);
            await atualizarOpcoesLoteSaida(prod?.id || '');
        } catch (_) {}
    });

    async function salvarEntradaLoteNoBanco(it, headers, dadosExtra) {
        const codigoLote = limpar(it.codigo_barras || document.getElementById('codigo-barras')?.value || '');
        const numeroLote = limpar(it.numero_lote || dadosExtra.numero_lote || '');
        const validadeLote = normalizarValidade(dadosExtra.validade || '');
        const seiLote = limpar(dadosExtra.sei || '');
        const empenhoLote = limpar(dadosExtra.empenho || '');
        const qtdEntrada = Number(it.qtd) || 0;

        if (numeroLote) {
            const respExistente = await fetch(
                `${SUPABASE_URL}/rest/v1/lotes_produto?select=*&produto_id=eq.${encodeURIComponent(String(it.id))}&numero_lote=eq.${encodeURIComponent(numeroLote)}&limit=1`,
                { headers }
            );
            if (respExistente.ok) {
                const existentes = await respExistente.json();
                const loteMesmoNumero = Array.isArray(existentes) ? existentes.at(0) : null;
                if (loteMesmoNumero?.id) {
                    const novaInicial = (Number(loteMesmoNumero.quantidade_inicial) || 0) + qtdEntrada;
                    const novaAtual = (Number(loteMesmoNumero.quantidade_atual) || 0) + qtdEntrada;
                    const respPatch = await fetch(
                        `${SUPABASE_URL}/rest/v1/lotes_produto?id=eq.${encodeURIComponent(String(loteMesmoNumero.id))}`,
                        {
                            method: 'PATCH',
                            headers,
                            body: JSON.stringify({
                                codigo_barras: codigoLote || loteMesmoNumero.codigo_barras || null,
                                validade: validadeLote || loteMesmoNumero.validade || null,
                                sei: seiLote || loteMesmoNumero.sei || null,
                                empenho: empenhoLote || loteMesmoNumero.empenho || null,
                                quantidade_inicial: novaInicial,
                                quantidade_atual: novaAtual
                            })
                        }
                    );
                    if (!respPatch.ok) {
                        throw new Error(`Erro ao atualizar lote "${numeroLote}" de "${it.produto}" (${respPatch.status}).`);
                    }
                    return;
                }
            }
        }

        const payload = {
            produto_id: formatarProdutoId(it.id),
            codigo_barras: codigoLote || null,
            numero_lote: numeroLote || null,
            validade: validadeLote || null,
            sei: seiLote || null,
            empenho: empenhoLote || null,
            quantidade_inicial: qtdEntrada,
            quantidade_atual: qtdEntrada
        };

        const respLote = await fetch(`${SUPABASE_URL}/rest/v1/lotes_produto`, {
            method: 'POST',
            headers,
            body: JSON.stringify(payload)
        });

        if (!respLote.ok) {
            const detalhe = await respLote.text().catch(() => '');
            throw new Error(`Erro ao salvar lote de "${it.produto}" (${respLote.status}): ${detalhe}`);
        }
    }

    async function baixarLotesNaSaida(it, headers) {
        const urlBusca = `${SUPABASE_URL}/rest/v1/lotes_produto?produto_id=eq.${encodeURIComponent(String(it.id))}&quantidade_atual=gt.0&order=validade.asc.nullslast,id.asc`;
        const respBusca = await fetch(urlBusca, { headers });
        if (!respBusca.ok) {
            throw new Error(`Erro ao consultar lotes de "${it.produto}" (${respBusca.status}).`);
        }

        const lotes = await respBusca.json();
        if (!Array.isArray(lotes) || !lotes.length) {
            return it.numero_lote ? [limpar(it.numero_lote)] : [];
        }

        let lotesOrdenados = [...lotes];
        if (it.loteId) {
            lotesOrdenados.sort((a, b) => (String(a.id) === String(it.loteId) ? -1 : String(b.id) === String(it.loteId) ? 1 : 0));
        } else if (it.numero_lote) {
            const alvo = limpar(it.numero_lote).toLowerCase();
            lotesOrdenados.sort((a, b) => (limpar(a.numero_lote).toLowerCase() === alvo ? -1 : limpar(b.numero_lote).toLowerCase() === alvo ? 1 : 0));
        }

        let restante = Number(it.qtd) || 0;
        const lotesBaixados = [];
        for (const lote of lotesOrdenados) {
            if (restante <= 0) break;
            const atualLote = Number(lote.quantidade_atual) || 0;
            if (atualLote <= 0) continue;

            const baixar = Math.min(atualLote, restante);
            const novaQtdLote = atualLote - baixar;

            const respPatchLote = await fetch(`${SUPABASE_URL}/rest/v1/lotes_produto?id=eq.${encodeURIComponent(lote.id)}`, {
                method: 'PATCH',
                headers,
                body: JSON.stringify({ quantidade_atual: novaQtdLote })
            });

            if (!respPatchLote.ok) {
                throw new Error(`Erro ao baixar lote #${lote.id} de "${it.produto}" (${respPatchLote.status}).`);
            }

            lotesBaixados.push(limpar(lote.numero_lote) || `Lote #${lote.id}`);
            restante -= baixar;
        }
        return lotesBaixados;
    }

    async function inserirEntregaComFallbackColunas(payloadBase, headers) {
        let payloadAtual = { ...payloadBase };
        for (let tentativa = 0; tentativa < 3; tentativa++) {
            const res = await fetch(`${SUPABASE_URL}/rest/v1/entregas_unidade`, {
                method: 'POST',
                headers,
                body: JSON.stringify(payloadAtual)
            });
            if (res.ok) return res;

            const erroTxt = await res.text().catch(() => '');
            if (res.status === 400 && /lote_id|numero_lote/i.test(erroTxt)) {
                if (/lote_id/i.test(erroTxt)) delete payloadAtual.lote_id;
                if (/numero_lote/i.test(erroTxt)) delete payloadAtual.numero_lote;
                continue;
            }
            throw new Error(`Erro ao salvar entrega (${res.status}): ${erroTxt}`);
        }
        throw new Error('Não foi possível salvar a entrega na tabela entregas_unidade.');
    }

    async function confirmarSaidaPendente(entregaId) {
        if (!ehAprovadorSaida()) {
            alert('Apenas usuários aprovadores podem confirmar saídas pendentes.');
            return;
        }
        const authToken = obterTokenValido();
        const headers = {
            apikey: SUPABASE_KEY,
            Authorization: `Bearer ${authToken}`,
            'Content-Type': 'application/json',
            Prefer: 'return=representation'
        };

        const respBusca = await fetch(`${SUPABASE_URL}/rest/v1/entregas_unidade?id=eq.${encodeURIComponent(String(entregaId))}&limit=1`, { headers });
        if (!respBusca.ok) throw new Error(`Erro ao consultar saída pendente (${respBusca.status}).`);
        const rows = await respBusca.json();
        const entrega = Array.isArray(rows) ? rows.at(0) : null;
        if (!entrega || entrega.status_aprovacao !== 'pendente') return;

        const prod = await buscarProdutoPorNomeOuId(String(entrega.material || ''), authToken);
        if (!prod) throw new Error(`Produto "${entrega.material}" não encontrado.`);

        const qtdSaida = Number(entrega.quantidade_entregue) || 0;
        const lotesAtuais = await carregarLotesDoProduto(prod.id, authToken);
        const somaLotes = lotesAtuais.reduce((acc, l) => acc + (Number(l.quantidade_atual) || 0), 0);
        const saldoBase = lotesAtuais.length > 0 ? somaLotes : (Number(prod.quantidade) || 0);

        if (saldoBase < qtdSaida) {
            alert(`Saldo insuficiente para "${prod.produto}". Atual no banco: ${saldoBase}, Solicitado: ${qtdSaida}.`);
            return;
        }

        const loteSalvoEntrega = limpar(entrega.numero_lote || entrega.lote || prod.numero_lote || '');
        const loteIdSalvo = limpar(entrega.lote_id || '');
        const aprovador = typeof obterNomeUsuarioAtual === 'function' ? obterNomeUsuarioAtual() : 'Aprovador';

        const respPatchEntrega = await fetch(`${SUPABASE_URL}/rest/v1/entregas_unidade?id=eq.${encodeURIComponent(String(entregaId))}`, {
            method: 'PATCH',
            headers,
            body: JSON.stringify({ status_aprovacao: 'aprovado', aprovado_por: aprovador })
        });
        if (!respPatchEntrega.ok) {
            const detalhePatch = await respPatchEntrega.text().catch(() => '');
            throw new Error(`Erro ao confirmar entrega #${entregaId} (${respPatchEntrega.status}): ${detalhePatch}`);
        }
        const entregaAtualizada = await respPatchEntrega.json().catch(() => []);
        if (!Array.isArray(entregaAtualizada) || entregaAtualizada.length === 0) {
            throw new Error('O Supabase bloqueou a atualização da saída pendente (RLS). Rode o SQL de política UPDATE na tabela entregas_unidade.');
        }

        const baixados = await baixarLotesNaSaida(
            { id: prod.id, produto: prod.produto, qtd: qtdSaida, loteId: loteIdSalvo, numero_lote: loteSalvoEntrega },
            headers
        );

        const novaQtd = await sincronizarSaldoProdutoComLotes(prod.id, headers, Math.max(0, saldoBase - qtdSaida));

        const loteComprovante = baixados.length ? baixados.join(', ') : loteSalvoEntrega;
        const detalheLote = loteComprovante ? ` [Lote: ${loteComprovante}]` : '';
        await registrarHistoricoEstoque(
            'Movimentação',
            `Saída CONFIRMADA por ${aprovador}: ${qtdSaida} em "${prod.produto}"${detalheLote} (saldo: ${saldoBase} -> ${novaQtd}).`
        );

        if (typeof gerarComprovanteSaida === 'function') {
            gerarComprovanteSaida({
                id: entrega.id,
                criado_em: entrega.criado_em,
                competencia: entrega.competencia,
                unidadeNome: '',
                itens: [{ material: prod.produto, quantidade: qtdSaida, numero_lote: loteComprovante, lote: loteComprovante }],
                responsavel: `${entrega.responsavel || ''} (Conf.: ${aprovador})`
            });
        }

        if (typeof buscarProdutos === 'function') {
            await buscarProdutos(true);
        }
        if (typeof atualizarSeloSaidasPendentes === 'function') {
            await atualizarSeloSaidasPendentes();
        }
    }

    window.confirmarSaidaPendente = confirmarSaidaPendente;

    btnAdicionar.addEventListener('click', async () => {
        if (!ehMov()) return;
        const inputProduto = document.getElementById('produto');
        const inputQtd = document.getElementById('quantidade');
        const nomeProduto = String(inputProduto?.value || '').trim();
        const qtdAdd = parseInt(inputQtd?.value || '1', 10);

        if (!nomeProduto || isNaN(qtdAdd) || qtdAdd <= 0) {
            alert('Informe o produto e uma quantidade maior que zero.');
            return;
        }
        try {
            const authToken = obterTokenValido();
            const encontrado = await buscarProdutoPorNomeOuId(nomeProduto, authToken);
            if (!encontrado) {
                alert(`Produto "${nomeProduto}" não encontrado.`);
                return;
            }
            const lotesProd = await carregarLotesDoProduto(encontrado.id, authToken);
            const somaLotes = lotesProd.reduce((acc, l) => acc + (Number(l.quantidade_atual) || 0), 0);
            const disponivel = lotesProd.length > 0 ? somaLotes : (Number(encontrado.quantidade) || 0);

            let loteIdSel = '';
            let numLoteDigitado = limpar(campoLoteEl.value || encontrado.numero_lote || '');
            let maxLoteAtual = disponivel;

            if (ehSaida()) {
                await atualizarOpcoesLoteSaida(encontrado.id, selectLoteSaidaEl.value);
                loteIdSel = limpar(selectLoteSaidaEl.value);
                if (loteIdSel) {
                    const loteObj = lotesProd.find((l) => String(l.id) === String(loteIdSel));
                    if (loteObj) {
                        numLoteDigitado = limpar(loteObj.numero_lote) || `Lote #${loteObj.id}`;
                        maxLoteAtual = Number(loteObj.quantidade_atual) || 0;
                    }
                }
            }

            const chave = ehSaida()
                ? `id:${encontrado.id}|lote:${loteIdSel || 'auto'}`
                : `id:${encontrado.id}|num:${numLoteDigitado || 'sem-lote'}`;
            const novaQtd = (fila.get(chave)?.qtd || 0) + qtdAdd;
            if (ehSaida() && (novaQtd > disponivel || novaQtd > maxLoteAtual)) {
                alert(`Estoque disponível para "${encontrado.produto}": ${loteIdSel ? maxLoteAtual : disponivel}.`);
                return;
            }
            const codDigitado = limpar(document.getElementById('codigo-barras')?.value || encontrado.codigo_barras || '');
            fila.set(chave, {
                id: encontrado.id,
                chave,
                produto: encontrado.produto || '',
                un_medida: encontrado.un_medida || '',
                estoque: disponivel,
                maxLote: maxLoteAtual,
                qtd: novaQtd,
                codigo_barras: codDigitado,
                numero_lote: numLoteDigitado,
                loteId: loteIdSel
            });
            if (inputProduto) inputProduto.value = '';
            if (inputQtd) inputQtd.value = '1';
            if (campoLoteEl) campoLoteEl.value = '';
            renderFila();
            inputProduto?.focus();
        } catch (err) {
            console.error('Erro ao adicionar item ao lote:', err);
            alert(err.message || 'Erro ao buscar produto.');
        }
    });

    btnAplicar.addEventListener('click', async () => {
        if (!fila.size) return;
        const saida = ehSaida();
        const unidadeSelectEl = document.getElementById('unidadeSelect');
        const unidadeIdSaida = unidadeSelectEl ? unidadeSelectEl.value : '';
        const unidadeNomeSaida = unidadeSelectEl && unidadeSelectEl.selectedIndex >= 0
            ? unidadeSelectEl.options.item(unidadeSelectEl.selectedIndex)?.text || ''
            : '';

        if (saida && !unidadeIdSaida) {
            alert('Escolha a unidade antes de aplicar o lote.');
            return;
        }
        btnAplicar.disabled = true;
        const authToken = obterTokenValido();
        const headers = {
            apikey: SUPABASE_KEY,
            Authorization: `Bearer ${authToken}`,
            'Content-Type': 'application/json',
            Prefer: 'return=representation'
        };
        const agora = new Date();
        const competencia = `${agora.getFullYear()}-${String(agora.getMonth() + 1).padStart(2, '0')}`;
        const operador = typeof obterNomeUsuarioAtual === 'function' ? obterNomeUsuarioAtual() : 'Operador';
        const saidaPendente = saida && !ehAprovadorSaida();
        const dadosExtraEntrada = {
            numero_lote: campoLoteEl?.value || '',
            validade: document.getElementById('validade')?.value || '',
            sei: document.getElementById('sei')?.value || '',
            empenho: document.getElementById('empenho')?.value || ''
        };
        const itensComprovante = [];
        let primeiroRegistro = {};

        try {
            for (const it of fila.values()) {
                const lotesBanco = await carregarLotesDoProduto(it.id, authToken);
                const somaBanco = lotesBanco.reduce((acc, l) => acc + (Number(l.quantidade_atual) || 0), 0);
                const saldoAtualBanco = lotesBanco.length > 0 ? somaBanco : it.estoque;

                if (saida && saldoAtualBanco < it.qtd) {
                    throw new Error(`Saldo insuficiente no banco para "${it.produto}". Disponível: ${saldoAtualBanco}, Solicitado: ${it.qtd}.`);
                }

                let loteTextoComprovante = limpar(it.numero_lote);
                let novaQtd = saldoAtualBanco;

                if (saida) {
                    if (!saidaPendente) {
                        const baixados = await baixarLotesNaSaida(it, headers);
                        if (baixados.length) loteTextoComprovante = baixados.join(', ');
                        novaQtd = await sincronizarSaldoProdutoComLotes(it.id, headers, Math.max(0, saldoAtualBanco - it.qtd));
                    }

                    const payloadEntrega = {
                        unidade_id: unidadeIdSaida,
                        competencia,
                        material: it.produto,
                        unidade_medida: it.un_medida || '',
                        quantidade_entregue: it.qtd,
                        responsavel: operador,
                        status_aprovacao: saidaPendente ? 'pendente' : 'aprovado',
                        aprovado_por: saidaPendente ? null : operador,
                        lote_id: it.loteId ? formatarProdutoId(it.loteId) : null,
                        numero_lote: loteTextoComprovante || null
                    };

                    const resEntrega = await inserirEntregaComFallbackColunas(payloadEntrega, headers);
                    const salvosEntrega = await resEntrega.json();
                    const registroEntrega = (Array.isArray(salvosEntrega) && salvosEntrega.at(0)) || {};
                    if (!primeiroRegistro.id) primeiroRegistro = registroEntrega;
                    itensComprovante.push({ material: it.produto, quantidade: it.qtd, numero_lote: loteTextoComprovante, lote: loteTextoComprovante });
                } else {
                    await salvarEntradaLoteNoBanco(it, headers, dadosExtraEntrada);
                    novaQtd = await sincronizarSaldoProdutoComLotes(it.id, headers, saldoAtualBanco + it.qtd);
                }

                const detalheLote = loteTextoComprovante ? ` [Lote: ${loteTextoComprovante}]` : '';
                const tipoHist = saidaPendente ? 'Saída Pendente' : 'Movimentação';
                const textoHist = saidaPendente
                    ? `Saída PENDENTE de confirmação (${operador}): ${it.qtd} em "${it.produto}"${detalheLote}${unidadeNomeSaida ? ` -> ${unidadeNomeSaida}` : ''} (saldo mantido em ${saldoAtualBanco}).`
                    : `${saida ? 'Saída' : 'Entrada'} de ${it.qtd} em "${it.produto}"${detalheLote}${saida && unidadeNomeSaida ? ` -> ${unidadeNomeSaida}` : ''} (saldo: ${saldoAtualBanco} -> ${novaQtd}).`;
                const historicoRegistrado = await registrarHistoricoEstoque(tipoHist, textoHist);

                if (!historicoRegistrado) {
                    throw new Error(
                        `O estoque de "${it.produto}" foi atualizado, mas o histórico não foi registrado. Não repita a movimentação sem conferir o saldo.`
                    );
                }
            }

            if (saidaPendente) {
                alert('Saída lançada e enviada para confirmação. O estoque só será baixado após aprovação.');
            } else if (saida && itensComprovante.length && typeof gerarComprovanteSaida === 'function') {
                gerarComprovanteSaida({
                    id: primeiroRegistro.id,
                    criado_em: primeiroRegistro.criado_em,
                    competencia,
                    unidadeNome: unidadeNomeSaida,
                    itens: itensComprovante,
                    responsavel: operador
                });
            }

            resetarLeitor();
            if (typeof secaoCadastro !== 'undefined' && secaoCadastro) {
                secaoCadastro.style.display = 'none';
            }
            if (typeof buscarProdutos === 'function') {
                await buscarProdutos(true);
            }
            if (typeof atualizarSeloSaidasPendentes === 'function') {
                await atualizarSeloSaidasPendentes();
            }
        } catch (err) {
            alert(err.message);
        } finally {
            btnAplicar.disabled = false;
        }
    });

    async function processarCodigoBarras(codigoBruto) {
        const inputCodigo = document.getElementById('codigo-barras');
        const codigo = limpar(codigoBruto);
        if (!codigo) return;
        if (inputCodigo) inputCodigo.value = codigo;

        const inputProduto = document.getElementById('produto');
        const inputQtd = document.getElementById('quantidade');
        const filtro = montarFiltroCodigo(codigo);
        const authToken = obterTokenValido();

        try {
            let encontrado = null;
            let loteBipado = null;
            const respLote = await fetch(
                `${SUPABASE_URL}/rest/v1/lotes_produto?select=*&or=(${filtro})&quantidade_atual=gt.0&order=validade.asc.nullslast,id.asc&limit=1`,
                { headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${authToken}` } }
            );
            if (respLote.ok) {
                const lotesAchados = await respLote.json();
                const loteItem = Array.isArray(lotesAchados) ? lotesAchados.at(0) : null;
                if (loteItem?.produto_id) {
                    loteBipado = loteItem;
                    const respProdPorLote = await fetch(
                        `${SUPABASE_URL}/rest/v1/produtos?select=*&id=eq.${encodeURIComponent(loteItem.produto_id)}&limit=1`,
                        { headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${authToken}` } }
                    );
                    if (respProdPorLote.ok) {
                        const prodsLote = await respProdPorLote.json();
                        encontrado = Array.isArray(prodsLote) ? prodsLote.at(0) : null;
                    }
                }
            }

            if (!encontrado) {
                const resp = await fetch(
                    `${SUPABASE_URL}/rest/v1/produtos?select=*&or=(${filtro})&limit=1`,
                    { headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${authToken}` } }
                );
                if (!resp.ok) {
                    const erro = await resp.json().catch(() => ({}));
                    alert(erro.code === 'PGRST303' ? 'Sua sessão expirou. Faça login novamente.' : `Erro ao buscar código (${resp.status}).`);
                    return;
                }
                const lista = await resp.json();
                encontrado = Array.isArray(lista) ? lista.at(0) : null;
            }

            if (!encontrado) {
                alert(`Nenhum produto cadastrado com o código "${codigo}".`);
                inputCodigo?.select();
                return;
            }

            const lotesProd = await carregarLotesDoProduto(encontrado.id, authToken);
            const somaLotes = lotesProd.reduce((acc, l) => acc + (Number(l.quantidade_atual) || 0), 0);
            const disponivel = lotesProd.length > 0 ? somaLotes : (Number(encontrado.quantidade) || 0);

            const numLoteBipe = limpar(loteBipado?.numero_lote || campoLoteEl.value || encontrado.numero_lote || '');
            const loteIdBipe = loteBipado?.id ? String(loteBipado.id) : '';
            const maxLoteBipe = loteBipado ? (Number(loteBipado.quantidade_atual) || disponivel) : disponivel;
            const chave = ehSaida()
                ? `id:${encontrado.id}|lote:${loteIdBipe || 'auto'}`
                : `id:${encontrado.id}|num:${numLoteBipe || 'sem-lote'}`;

            if (ehSaida()) {
                await atualizarOpcoesLoteSaida(encontrado.id, loteIdBipe);
            }
            if (ehSaida() && disponivel <= 0) {
                alert(`"${encontrado.produto}" está sem estoque.`);
                inputCodigo?.select();
                return;
            }
            if (ehMov() && fila.has(chave)) {
                const item = fila.get(chave);
                if (ehSaida() && (item.qtd + 1 > item.estoque || item.qtd + 1 > item.maxLote)) {
                    alert(`Estoque disponível: ${item.loteId ? item.maxLote : item.estoque}.`);
                    inputCodigo?.select();
                    return;
                }
                item.qtd += 1;
                item.codigo_barras = codigo || item.codigo_barras;
                if (numLoteBipe) item.numero_lote = numLoteBipe;
                if (inputProduto) inputProduto.value = item.produto;
                if (inputQtd) inputQtd.value = String(item.qtd);
                renderFila();
                if (inputCodigo) {
                    inputCodigo.value = '';
                    inputCodigo.focus();
                }
                return;
            }
            if (inputProduto) inputProduto.value = encontrado.produto || '';
            if (inputQtd) inputQtd.value = '1';
            if (ehMov()) {
                fila.set(chave, {
                    id: encontrado.id,
                    chave,
                    produto: encontrado.produto || '',
                    un_medida: encontrado.un_medida || '',
                    estoque: disponivel,
                    maxLote: maxLoteBipe,
                    qtd: 1,
                    codigo_barras: codigo,
                    numero_lote: numLoteBipe,
                    loteId: loteIdBipe
                });
                renderFila();
                if (inputCodigo) {
                    inputCodigo.value = '';
                    inputCodigo.focus();
                }
            } else {
                inputCodigo?.select();
            }
        } catch (err) {
            console.error('Erro ao buscar código de barras:', err);
            alert('Erro ao consultar o código de barras.');
        }
    }

    function aplicarBinarizacaoOtsu(ctx, w, h) {
        const imgData = ctx.getImageData(0, 0, w, h);
        const data = imgData.data;
        const hist = new Uint32Array(256);
        const total = w * h;

        for (let i = 0; i < data.length; i += 4) {
            const lum = (data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114) | 0;
            data[i] = lum;
            hist[lum]++;
        }

        let somaTotal = 0;
        for (let t = 0; t < 256; t++) somaTotal += t * hist[t];

        let somaFundo = 0;
        let pesoFundo = 0;
        let maxVar = 0;
        let limiar = 128;

        for (let t = 0; t < 256; t++) {
            pesoFundo += hist[t];
            if (pesoFundo === 0) continue;
            const pesoFrente = total - pesoFundo;
            if (pesoFrente === 0) break;

            somaFundo += t * hist[t];
            const mediaFundo = somaFundo / pesoFundo;
            const mediaFrente = (somaTotal - somaFundo) / pesoFrente;
            const varEntre = pesoFundo * pesoFrente * (mediaFundo - mediaFrente) ** 2;

            if (varEntre > maxVar) {
                maxVar = varEntre;
                limiar = t;
            }
        }

        for (let i = 0; i < data.length; i += 4) {
            const v = data[i] >= limiar ? 255 : 0;
            data[i] = data[i + 1] = data[i + 2] = v;
        }
        ctx.putImageData(imgData, 0, 0);
    }

    async function decodificarImagemComPreProcessamento(arquivo) {
        const imgUrl = URL.createObjectURL(arquivo);
        const img = new Image();
        await new Promise((resolve, reject) => {
            img.onload = resolve;
            img.onerror = reject;
            img.src = imgUrl;
        });

        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d', { willReadFrequently: true });

        const containerTemp = document.createElement('div');
        containerTemp.id = 'leitor-temp-oculto-' + Date.now();
        containerTemp.style.display = 'none';
        document.body.appendChild(containerTemp);

        const recortes = [
            { sx: 0, sy: 0, sw: img.naturalWidth, sh: img.naturalHeight },
            {
                sx: Math.round(img.naturalWidth * 0.15),
                sy: Math.round(img.naturalHeight * 0.25),
                sw: Math.round(img.naturalWidth * 0.70),
                sh: Math.round(img.naturalHeight * 0.50)
            }
        ];
        const angulos = [0, 90, -90];
        const modos = ['natural', 'binario'];

        const testarCanvas = async () => {
            if ('BarcodeDetector' in window) {
                try {
                    const detector = new window.BarcodeDetector({
                        formats: ['ean_13', 'ean_8', 'code_128', 'code_39', 'upc_a', 'upc_e', 'itf', 'qr_code']
                    });
                    const achados = await detector.detect(canvas);
                    if (Array.isArray(achados) && achados.length > 0 && achados[0].rawValue) {
                        return achados[0].rawValue;
                    }
                } catch (_) {}
            }

            if (typeof Html5Qrcode !== 'undefined') {
                const blob = await new Promise((res) => canvas.toBlob(res, 'image/png'));
                if (blob) {
                    const fileProcessado = new File([blob], 'codigo.png', { type: 'image/png' });
                    const leitor = new Html5Qrcode(containerTemp.id, {
                        experimentalFeatures: { useBarCodeDetectorIfSupported: false },
                        verbose: false
                    });
                    try {
                        const texto = await leitor.scanFile(fileProcessado, false);
                        leitor.clear();
                        if (texto) return texto;
                    } catch (_) {
                        try { leitor.clear(); } catch (__) {}
                    }
                }
            }
            return null;
        };

        try {
            for (const rec of recortes) {
                const maxLado = 1100;
                const proporcao = Math.min(1, maxLado / Math.max(rec.sw, rec.sh));
                const w = Math.round(rec.sw * proporcao);
                const hImg = Math.round(rec.sh * proporcao);

                for (const angulo of angulos) {
                    for (const modo of modos) {
                        if (angulo === 0) {
                            canvas.width = w;
                            canvas.height = hImg;
                        } else {
                            canvas.width = hImg;
                            canvas.height = w;
                        }

                        ctx.save();
                        ctx.fillStyle = '#ffffff';
                        ctx.fillRect(0, 0, canvas.width, canvas.height);
                        ctx.translate(canvas.width / 2, canvas.height / 2);
                        ctx.rotate((angulo * Math.PI) / 180);
                        ctx.drawImage(img, rec.sx, rec.sy, rec.sw, rec.sh, -w / 2, -hImg / 2, w, hImg);
                        ctx.restore();

                        if (modo === 'binario') {
                            aplicarBinarizacaoOtsu(ctx, canvas.width, canvas.height);
                        }

                        const resultado = await testarCanvas();
                        if (resultado) return resultado;
                    }
                }
            }
            return null;
        } finally {
            URL.revokeObjectURL(imgUrl);
            containerTemp.remove();
        }
    }

    const montarScannerCameraDinamico = () => {
        const inputCodigo = document.getElementById('codigo-barras');
        if (!inputCodigo || document.getElementById('btn-abrir-camera')) return;

        let html5QrCode = null;
        let cameraAtiva = false;
        let bloqueioLeitura = false;
        let lanternaLigada = false;

        const btnCamera = h('button', {
            type: 'button',
            id: 'btn-abrir-camera',
            text: '📷 Ler com Câmera',
            style: 'margin-top:6px;padding:8px 12px;border:1px solid #202b3a;border-radius:6px;background:#202b3a;color:#fff;font-size:12px;font-weight:700;cursor:pointer;width:fit-content;'
        });

        const btnFotoCodigo = h('button', {
            type: 'button',
            id: 'btn-foto-codigo',
            text: '📸 Tirar Foto do Código',
            style: 'margin-top:6px;margin-left:6px;padding:8px 12px;border:1px solid #1e3a8a;border-radius:6px;background:#1e3a8a;color:#fff;font-size:12px;font-weight:700;cursor:pointer;width:fit-content;'
        });

        const inputFotoArquivo = h('input', {
            type: 'file',
            accept: 'image/*',
            capture: 'environment',
            style: 'display:none;'
        });

        const btnLanterna = h('button', {
            type: 'button',
            id: 'btn-lanterna-camera',
            text: '🔦 Flash',
            style: 'display:none;margin-top:6px;margin-left:6px;padding:8px 12px;border:1px solid #cbd5e1;border-radius:6px;background:#fff;color:#202b3a;font-size:12px;font-weight:700;cursor:pointer;width:fit-content;'
        });

        const statusCamera = h('div', {
            id: 'status-camera-leitura',
            style: 'display:none;margin-top:6px;padding:6px 10px;border-radius:6px;background:#eff6ff;border:1px solid #bfdbfe;font-size:12px;font-weight:700;color:#1e3a8a;'
        });

        const boxCamera = h('div', {
            id: 'leitor-camera',
            style: 'display:none;width:100%;max-width:460px;margin-top:8px;border:2px solid #202b3a;border-radius:8px;overflow:hidden;background:#000;'
        });

        const mostrarStatus = (msg, erro = false) => {
            statusCamera.style.display = 'block';
            statusCamera.style.background = erro ? '#fef2f2' : '#eff6ff';
            statusCamera.style.borderColor = erro ? '#fecaca' : '#bfdbfe';
            statusCamera.style.color = erro ? '#991b1b' : '#1e3a8a';
            statusCamera.textContent = msg;
        };

        const fecharCamera = async () => {
            if (html5QrCode && cameraAtiva) {
                try {
                    await html5QrCode.stop();
                    html5QrCode.clear();
                } catch (_) {}
            }
            cameraAtiva = false;
            bloqueioLeitura = false;
            lanternaLigada = false;
            boxCamera.style.display = 'none';
            btnLanterna.style.display = 'none';
            btnLanterna.textContent = '🔦 Flash';
            btnCamera.textContent = '📷 Ler com Câmera';
        };

        const concluirLeitura = async (codigoLido) => {
            const limpo = limpar(codigoLido);
            if (!limpo) return;
            mostrarStatus(`Código lido: ${limpo}. Buscando produto...`);
            if (navigator.vibrate) navigator.vibrate(150);
            await fecharCamera();
            await processarCodigoBarras(limpo);
            mostrarStatus(`Última leitura: ${limpo}`);
        };

        btnFotoCodigo.addEventListener('click', () => {
            inputFotoArquivo.value = '';
            inputFotoArquivo.click();
        });

        inputFotoArquivo.addEventListener('change', async (e) => {
            const arquivo = e.target?.files?.[0];
            if (!arquivo) return;

            mostrarStatus('Recortando e aumentando contraste das barras...');
            await fecharCamera();

            try {
                const codigoEncontrado = await decodificarImagemComPreProcessamento(arquivo);
                if (codigoEncontrado) {
                    await concluirLeitura(codigoEncontrado);
                } else {
                    mostrarStatus('Não foi possível ler o código na foto. Tente aproximar mais as barras ou evitar brilho sobre o código.', true);
                }
            } catch (err) {
                mostrarStatus('Erro ao analisar a foto: ' + (err?.message || err), true);
            }
        });

        btnLanterna.addEventListener('click', async () => {
            if (!html5QrCode || !cameraAtiva) return;
            try {
                lanternaLigada = !lanternaLigada;
                await html5QrCode.applyVideoConstraints({
                    advanced: [{ torch: lanternaLigada }]
                });
                btnLanterna.textContent = lanternaLigada ? '💡 Flash Ligado' : '🔦 Flash';
            } catch (_) {
                alert('Lanterna não suportada neste aparelho.');
            }
        });

        btnCamera.addEventListener('click', async () => {
            if (cameraAtiva) {
                await fecharCamera();
                return;
            }
            if (typeof Html5Qrcode === 'undefined') {
                alert('Biblioteca da câmera ainda não carregou.');
                return;
            }

            boxCamera.style.display = 'block';
            mostrarStatus('Abrindo câmera ao vivo...');
            btnCamera.textContent = '❌ Fechar Câmera';

            html5QrCode = new Html5Qrcode('leitor-camera', {
                experimentalFeatures: { useBarCodeDetectorIfSupported: false },
                verbose: false
            });

            try {
                await html5QrCode.start(
                    { facingMode: 'environment' },
                    {
                        fps: 10,
                        videoConstraints: {
                            facingMode: 'environment',
                            width: { ideal: 1280 },
                            height: { ideal: 720 }
                        }
                    },
                    async (codigoLido) => {
                        if (bloqueioLeitura) return;
                        bloqueioLeitura = true;
                        await concluirLeitura(codigoLido);
                    }
                );
                cameraAtiva = true;
                btnLanterna.style.display = 'inline-block';
                mostrarStatus('Aponte para o código de barras (ou use "Tirar Foto do Código").');
            } catch (err) {
                await fecharCamera();
                mostrarStatus('Erro ao abrir câmera: ' + (err?.message || err), true);
            }
        });

        document.getElementById('fecharForm')?.addEventListener('click', fecharCamera);
        document.getElementById('btn-fechar-form')?.addEventListener('click', fecharCamera);
        formAlvo.addEventListener('reset', fecharCamera);

        inputCodigo.insertAdjacentElement('afterend', boxCamera);
        inputCodigo.insertAdjacentElement('afterend', statusCamera);
        inputCodigo.insertAdjacentElement('afterend', inputFotoArquivo);
        inputCodigo.insertAdjacentElement('afterend', btnLanterna);
        inputCodigo.insertAdjacentElement('afterend', btnFotoCodigo);
        inputCodigo.insertAdjacentElement('afterend', btnCamera);
    };

    montarScannerCameraDinamico();

    document.addEventListener('keydown', async (e) => {
        const inputCodigo = e.target;
        if (!inputCodigo || inputCodigo.id !== 'codigo-barras' || e.key !== 'Enter') return;
        e.preventDefault();
        e.stopPropagation();
        await processarCodigoBarras(inputCodigo.value);
    }, true);
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', iniciarLeitorCodigoBarras);
} else {
    iniciarLeitorCodigoBarras();
}

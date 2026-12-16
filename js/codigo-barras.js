function iniciarLeitorCodigoBarras() {
    const limpar = (v) => String(v || '').replace(/[\r\n\t]+/g, '').trim(), normalizar = (v) => limpar(v).replace(/^0+/, ''), fila = new Map(), lotesDisponiveisCache = new Map(), modoTexto = () => `${formularioCadastro?.dataset?.modo || ''} ${document.querySelector('#titulo-form, h2, .container-cadastro-produto h3')?.textContent || ''}`;
    const ehSaida = () => /sa[ií]da|retir/i.test(modoTexto()), ehMov = () => ehSaida() || /entrada/i.test(modoTexto()), h = (t, a = {}, f = new Array()) => { const e = document.createElement(t); Object.entries(a).forEach(([k, v]) => (k === 'text' ? (e.textContent = v) : k === 'on' ? Object.entries(v).forEach(([ev, fn]) => e.addEventListener(ev, fn)) : e.setAttribute(k, v))); e.append(...f); return e; };
    const APROVADORES_SAIDA = [
        'thiago.bernardes@londrina.pr.gov.br',
        '8b55eb51-13e2-4e47-9569-d748c97e0000',
        'thiago'
    ];
    const ehAprovadorSaida = () => {
        const refUsuario = String(
            localStorage.getItem('usuarioEmail') ||
            localStorage.getItem('usuarioId') ||
            obterNomeUsuarioAtual() ||
            ''
        ).trim().toLowerCase();
        return APROVADORES_SAIDA.some((item) => refUsuario && refUsuario.includes(String(item).toLowerCase()));
    };

    const box = h('div', { id: 'lote-bipe', style: 'display:none;margin-top:10px;padding:10px;border:1px solid #cbd5e1;border-radius:8px;background:#f8fafc' }), listaEl = h('div', { style: 'display:grid;gap:6px;margin:8px 0' });
    const campoLoteEl = h('input', { type: 'text', id: 'numero-lote-mov', placeholder: 'Número do lote (opcional)', style: 'flex:1;min-width:160px;padding:6px 8px;border:1px solid #cbd5e1;border-radius:6px;background:#fff;font-size:12px' });
    const selectLoteSaidaEl = h('select', { id: 'lote-saida-select', style: 'display:none;flex:1;min-width:180px;padding:6px 8px;border:1px solid #cbd5e1;border-radius:6px;background:#fff;font-size:12px' }, [h('option', { value: '', text: 'Saída automática (validade/lote)' })]);
    const btnAdicionar = h('button', { type: 'button', text: 'Adicionar ao lote', style: 'padding:7px 10px;border:1px solid #202b3a;border-radius:6px;background:#fff;color:#202b3a;font-weight:700;cursor:pointer' }), btnAplicar = h('button', { type: 'button', text: 'Aplicar lote', style: 'padding:7px 12px;border:0;border-radius:6px;background:#202b3a;color:#fff;font-weight:700;cursor:pointer' }), btnLimpar = h('button', { type: 'button', text: 'Limpar', style: 'padding:7px 10px;border:1px solid #cbd5e1;border-radius:6px;background:#fff;cursor:pointer' });
    box.append(h('strong', { text: 'Lote bipado' }), h('div', { style: 'display:flex;gap:8px;flex-wrap:wrap;margin-top:6px' }, [campoLoteEl, selectLoteSaidaEl]), listaEl, h('div', { style: 'display:flex;gap:8px;flex-wrap:wrap' }, Array.of(btnAdicionar, btnAplicar, btnLimpar)));
    formularioCadastro?.append(box);

    async function carregarLotesDoProduto(produtoId, authToken) {
        if (!produtoId) return [];
        const resp = await fetch(`${SUPABASE_URL}/rest/v1/lotes_produto?produto_id=eq.${encodeURIComponent(String(produtoId))}&quantidade_atual=gt.0&order=validade.asc.nullslast,id.asc`, {
            headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${authToken}` }
        });
        if (!resp.ok) return [];
        const dados = await resp.json();
        const lista = Array.isArray(dados) ? dados : [];
        lotesDisponiveisCache.set(String(produtoId), lista);
        return lista;
    }

    async function atualizarOpcoesLoteSaida(produtoId, loteSelecionado = '') {
        if (!ehSaida()) {
            selectLoteSaidaEl.style.display = 'none';
            campoLoteEl.style.display = 'inline-block';
            return;
        }
        selectLoteSaidaEl.style.display = 'inline-block';
        campoLoteEl.style.display = 'none';
        const authToken = localStorage.getItem('tokenEstoque') || SUPABASE_KEY;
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
        if (!formularioCadastro) return false;
        const container = formularioCadastro.closest('.container-cadastro-produto') || formularioCadastro;
        return getComputedStyle(container).display !== 'none';
    };

    const atualizarVisibilidadeBox = (forcarModo = '') => {
        const modoAtivo = forcarModo || modoTexto();
        const isSaida = /sa[ií]da|retir/i.test(modoAtivo);
        const isMov = isSaida || /entrada/i.test(modoAtivo);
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
        setTimeout(() => atualizarVisibilidadeBox(forcarModo), 0);
        setTimeout(() => atualizarVisibilidadeBox(forcarModo), 80);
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
            const selLoteLinha = ehSaida() ? h('select', { style: 'max-width:165px;padding:4px;font-size:11px' }, [h('option', { value: '', text: 'Auto (validade)' })]) : null;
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
            const filhosDir = selLoteLinha ? [selLoteLinha, inp, h('button', { type: 'button', text: '×', on: { click: () => { fila.delete(it.chave); renderFila(); } } })] : [inp, h('button', { type: 'button', text: '×', on: { click: () => { fila.delete(it.chave); renderFila(); } } })];
            return h('div', { style: 'display:flex;align-items:center;justify-content:space-between;gap:8px;background:#fff;padding:6px 8px;border:1px solid #e2e8f0;border-radius:6px;font-size:12px' }, Array.of(h('span', { text: `${it.produto} (atual: ${it.estoque}${infoLoteTxt})` }), h('div', { style: 'display:flex;align-items:center;gap:6px' }, filhosDir)));
        }));
    };

    const resetarLeitor = () => {
        fila.clear();
        if (campoLoteEl) campoLoteEl.value = '';
        if (selectLoteSaidaEl) selectLoteSaidaEl.value = '';
        setTimeout(renderFila, 0);
        setTimeout(renderFila, 60);
        setTimeout(renderFila, 250);
        setTimeout(renderFila, 800);
    };

    const btnEntradaEl = document.getElementById('btn-entrada');
    const btnSaidaEl = document.getElementById('btn-saida');

    btnEntradaEl?.addEventListener('click', () => {
        resetarLeitor();
        agendarSincronizacaoVisibilidade('entrada');
    });
    btnSaidaEl?.addEventListener('click', () => {
        resetarLeitor();
        agendarSincronizacaoVisibilidade('saida');
    });
    Array.of(btnLimpar, btnCadastrar).forEach((el) => {
        el?.addEventListener('click', resetarLeitor);
        el?.addEventListener('click', () => agendarSincronizacaoVisibilidade());
    });
    formularioCadastro?.addEventListener('reset', resetarLeitor);
    formularioCadastro?.addEventListener('change', () => agendarSincronizacaoVisibilidade());
    document.addEventListener('DOMContentLoaded', () => agendarSincronizacaoVisibilidade());

    const alvoObservacao = formularioCadastro?.closest('.container-cadastro-produto') || formularioCadastro;
    if (alvoObservacao && typeof MutationObserver !== 'undefined') {
        const observador = new MutationObserver(() => atualizarVisibilidadeBox());
        observador.observe(alvoObservacao, { attributes: true, childList: true, subtree: true, attributeFilter: ['style', 'class', 'data-modo'] });
    }

    agendarSincronizacaoVisibilidade();

    document.getElementById('produto')?.addEventListener('change', async (e) => {
        if (!ehSaida()) return;
        const nomeProd = limpar(e.target?.value);
        if (!nomeProd) {
            await atualizarOpcoesLoteSaida('');
            return;
        }
        const authToken = localStorage.getItem('tokenEstoque') || SUPABASE_KEY;
        const resp = await fetch(`${SUPABASE_URL}/rest/v1/produtos?select=id,produto&produto=ilike.${encodeURIComponent(nomeProd)}&limit=1`, {
            headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${authToken}` }
        });
        if (!resp.ok) return;
        const lista = await resp.json();
        const prod = Array.isArray(lista) ? lista.at(0) : null;
        await atualizarOpcoesLoteSaida(prod?.id || '');
    });

    async function salvarEntradaLoteNoBanco(it, headers, dadosExtra) {
        const codigoLote = limpar(it.codigo_barras || document.getElementById('codigo-barras')?.value || '');
        const numeroLote = limpar(it.numero_lote || dadosExtra.numero_lote || '');
        const validadeLote = limpar(dadosExtra.validade || '');
        const seiLote = limpar(dadosExtra.sei || '');
        const empenhoLote = limpar(dadosExtra.empenho || '');

        const payload = {
            produto_id: String(it.id),
            codigo_barras: codigoLote || null,
            numero_lote: numeroLote || null,
            validade: validadeLote || null,
            sei: seiLote || null,
            empenho: empenhoLote || null,
            quantidade_inicial: Number(it.qtd) || 0,
            quantidade_atual: Number(it.qtd) || 0
        };

        const respLote = await fetch(`${SUPABASE_URL}/rest/v1/lotes_produto`, {
            method: 'POST',
            headers,
            body: JSON.stringify(payload)
        });

        if (!respLote.ok) {
            throw new Error(`Erro ao salvar lote de "${it.produto}" (${respLote.status}).`);
        }
    }

    async function baixarLotesNaSaida(it, headers) {
        const urlBusca = `${SUPABASE_URL}/rest/v1/lotes_produto?produto_id=eq.${encodeURIComponent(String(it.id))}&quantidade_atual=gt.0&order=validade.asc.nullslast,id.asc`;
        const respBusca = await fetch(urlBusca, { headers });
        if (!respBusca.ok) {
            throw new Error(`Erro ao consultar lotes de "${it.produto}" (${respBusca.status}).`);
        }

        const lotes = await respBusca.json();
        if (!Array.isArray(lotes) || !lotes.length) return [];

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

    async function confirmarSaidaPendente(entregaId) {
        if (!ehAprovadorSaida()) {
            alert('Apenas usuários aprovadores podem confirmar saídas pendentes.');
            return;
        }
        const authToken = localStorage.getItem('tokenEstoque') || SUPABASE_KEY;
        const headers = { apikey: SUPABASE_KEY, Authorization: `Bearer ${authToken}`, 'Content-Type': 'application/json', Prefer: 'return=representation' };

        const respBusca = await fetch(`${SUPABASE_URL}/rest/v1/entregas_unidade?id=eq.${encodeURIComponent(String(entregaId))}&limit=1`, { headers });
        if (!respBusca.ok) throw new Error(`Erro ao consultar saída pendente (${respBusca.status}).`);
        const rows = await respBusca.json();
        const entrega = Array.isArray(rows) ? rows.at(0) : null;
        if (!entrega || entrega.status_aprovacao !== 'pendente') return;

        const respProd = await fetch(`${SUPABASE_URL}/rest/v1/produtos?select=id,produto,quantidade&produto=ilike.${encodeURIComponent(String(entrega.material || ''))}&limit=1`, { headers });
        if (!respProd.ok) throw new Error(`Erro ao localizar produto "${entrega.material}".`);
        const prods = await respProd.json();
        const prod = Array.isArray(prods) ? prods.at(0) : null;
        if (!prod) throw new Error(`Produto "${entrega.material}" não encontrado.`);

        const qtdSaida = Number(entrega.quantidade_entregue) || 0;
        const saldoAtual = Number(prod.quantidade) || 0;
        const novaQtd = Math.max(0, saldoAtual - qtdSaida);

        const respPatchProd = await fetch(`${SUPABASE_URL}/rest/v1/produtos?id=eq.${encodeURIComponent(prod.id)}`, {
            method: 'PATCH',
            headers,
            body: JSON.stringify({ quantidade: novaQtd })
        });
        if (!respPatchProd.ok) throw new Error(`Erro ao atualizar saldo de "${prod.produto}".`);

        const baixados = await baixarLotesNaSaida({ id: prod.id, produto: prod.produto, qtd: qtdSaida, loteId: '', numero_lote: '' }, headers);
        const aprovador = obterNomeUsuarioAtual();

        const respPatchEntrega = await fetch(`${SUPABASE_URL}/rest/v1/entregas_unidade?id=eq.${encodeURIComponent(String(entregaId))}`, {
            method: 'PATCH',
            headers,
            body: JSON.stringify({ status_aprovacao: 'aprovado', aprovado_por: aprovador })
        });
        if (!respPatchEntrega.ok) throw new Error(`Erro ao confirmar entrega #${entregaId}.`);

        const detalheLote = baixados.length ? ` [Lote: ${baixados.join(', ')}]` : '';
        await registrarHistoricoEstoque(
            'Movimentação',
            `Saída CONFIRMADA por ${aprovador}: ${qtdSaida} em "${prod.produto}"${detalheLote} (saldo: ${saldoAtual} -> ${novaQtd}).`
        );

        gerarComprovanteSaida({
            id: entrega.id,
            criado_em: entrega.criado_em,
            competencia: entrega.competencia,
            unidadeNome: '',
            itens: [{ material: prod.produto, quantidade: qtdSaida, numero_lote: baixados.join(', '), lote: baixados.join(', ') }],
            responsavel: `${entrega.responsavel || ''} (Conf.: ${aprovador})`
        });
        location.reload();
    }

    window.confirmarSaidaPendente = confirmarSaidaPendente;

    btnAdicionar.addEventListener('click', async () => {
        if (!ehMov()) return;
        const inputProduto = document.getElementById('produto'), nomeProduto = limpar(inputProduto?.value), qtdAdd = parseInt(inputQuantidadeCadastrada?.value || '1', 10);
        if (!nomeProduto || isNaN(qtdAdd) || qtdAdd <= 0) {
            alert('Informe o produto e uma quantidade maior que zero.');
            return;
        }
        try {
            const authToken = localStorage.getItem('tokenEstoque') || SUPABASE_KEY, resp = await fetch(`${SUPABASE_URL}/rest/v1/produtos?select=id,produto,quantidade,codigo_barras&produto=ilike.${encodeURIComponent(nomeProduto)}`, { headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${authToken}` } });
            if (!resp.ok) {
                alert(`Erro ao buscar produto (${resp.status}).`);
                return;
            }
            const lista = await resp.json(), encontrado = Array.isArray(lista) ? lista.find((item) => String(item.produto || '').trim().toLowerCase() === nomeProduto.toLowerCase()) : null;
            if (!encontrado) {
                alert(`Produto "${nomeProduto}" não encontrado.`);
                return;
            }
            const disponivel = Number(encontrado.quantidade) || 0;
            let loteIdSel = '';
            let numLoteDigitado = limpar(campoLoteEl.value);
            let maxLoteAtual = disponivel;

            if (ehSaida()) {
                const lotesProd = await carregarLotesDoProduto(encontrado.id, authToken);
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

            const chave = ehSaida() ? `id:${encontrado.id}|lote:${loteIdSel || 'auto'}` : `id:${encontrado.id}|num:${numLoteDigitado || 'sem-lote'}`;
            const novaQtd = (fila.get(chave)?.qtd || 0) + qtdAdd;
            if (ehSaida() && (novaQtd > disponivel || (loteIdSel && novaQtd > maxLoteAtual))) {
                alert(`Estoque disponível para "${encontrado.produto}": ${loteIdSel ? maxLoteAtual : disponivel}.`);
                return;
            }
            const codDigitado = limpar(document.getElementById('codigo-barras')?.value || encontrado.codigo_barras || '');
            fila.set(chave, { id: encontrado.id, chave, produto: encontrado.produto || '', estoque: disponivel, maxLote: maxLoteAtual, qtd: novaQtd, codigo_barras: codDigitado, numero_lote: numLoteDigitado, loteId: loteIdSel });
            if (inputProduto) inputProduto.value = '';
            if (inputQuantidadeCadastrada) inputQuantidadeCadastrada.value = '1';
            if (campoLoteEl) campoLoteEl.value = '';
            renderFila();
            inputProduto?.focus();
        } catch (err) {
            console.error('Erro ao adicionar item ao lote:', err);
        }
    });

    btnAplicar.addEventListener('click', async () => {
        if (!fila.size) return;
        const saida = ehSaida(), unidadeSelectEl = document.getElementById('unidadeSelect'), unidadeIdSaida = unidadeSelectEl ? unidadeSelectEl.value : '', unidadeNomeSaida = unidadeSelectEl && unidadeSelectEl.selectedIndex >= 0 ? unidadeSelectEl.options.item(unidadeSelectEl.selectedIndex)?.text || '' : '';
        if (saida && !unidadeIdSaida) {
            alert('Escolha a unidade antes de aplicar o lote.');
            return;
        }
        btnAplicar.disabled = true;
        const authToken = localStorage.getItem('tokenEstoque') || SUPABASE_KEY, headers = { apikey: SUPABASE_KEY, Authorization: `Bearer ${authToken}`, 'Content-Type': 'application/json', Prefer: 'return=representation' }, agora = new Date(), competencia = `${agora.getFullYear()}-${String(agora.getMonth() + 1).padStart(2, '0')}`, operador = obterNomeUsuarioAtual();
        const saidaPendente = saida && !ehAprovadorSaida();
        const dadosExtraEntrada = {
            numero_lote: campoLoteEl?.value || '',
            validade: document.getElementById('validade')?.value || '',
            sei: document.getElementById('sei')?.value || '',
            empenho: document.getElementById('empenho')?.value || ''
        };
        const itensComprovante = new Array();
        let primeiroRegistro = {};

        try {
            for (const it of fila.values()) {
                const nova = saida
                    ? (saidaPendente ? it.estoque : Math.max(0, it.estoque - it.qtd))
                    : it.estoque + it.qtd;

                if (!saidaPendente) {
                    const resp = await fetch(`${SUPABASE_URL}/rest/v1/produtos?id=eq.${encodeURIComponent(it.id)}`, { method: 'PATCH', headers, body: JSON.stringify({ quantidade: nova }) });
                    if (!resp.ok) throw new Error(`Erro ao atualizar "${it.produto}" (${resp.status}).`);
                }

                let loteTextoComprovante = limpar(it.numero_lote);
                if (saida) {
                    if (!saidaPendente) {
                        const baixados = await baixarLotesNaSaida(it, headers);
                        if (baixados.length) loteTextoComprovante = baixados.join(', ');
                    }
                    const payloadEntrega = {
                        unidade_id: unidadeIdSaida,
                        competencia,
                        material: it.produto,
                        unidade_medida: '',
                        quantidade_entregue: it.qtd,
                        responsavel: operador,
                        status_aprovacao: saidaPendente ? 'pendente' : 'aprovado',
                        aprovado_por: saidaPendente ? null : operador
                    };
                    const resEntrega = await fetch(`${SUPABASE_URL}/rest/v1/entregas_unidade`, { method: 'POST', headers, body: JSON.stringify(payloadEntrega) });
                    if (!resEntrega.ok) throw new Error(`Erro ao salvar entrega de "${it.produto}" (${resEntrega.status}).`);
                    const salvosEntrega = await resEntrega.json(), registroEntrega = (Array.isArray(salvosEntrega) && salvosEntrega.at(0)) || {};
                    if (!primeiroRegistro.id) primeiroRegistro = registroEntrega;
                    itensComprovante.push({ material: it.produto, quantidade: it.qtd, numero_lote: loteTextoComprovante, lote: loteTextoComprovante });
                } else {
                    await salvarEntradaLoteNoBanco(it, headers, dadosExtraEntrada);
                }

                const detalheLote = loteTextoComprovante ? ` [Lote: ${loteTextoComprovante}]` : '';
                const tipoHist = saidaPendente ? 'Saída Pendente' : 'Movimentação';
                const textoHist = saidaPendente
                    ? `Saída PENDENTE de confirmação (${operador}): ${it.qtd} em "${it.produto}"${detalheLote}${unidadeNomeSaida ? ` -> ${unidadeNomeSaida}` : ''} (saldo mantido em ${it.estoque}).`
                    : `${saida ? 'Saída' : 'Entrada'} de ${it.qtd} em "${it.produto}"${detalheLote}${saida && unidadeNomeSaida ? ` -> ${unidadeNomeSaida}` : ''} (saldo: ${it.estoque} -> ${nova}).`;
                const historicoRegistrado = await registrarHistoricoEstoque(tipoHist, textoHist);

                if (!historicoRegistrado) {
                    throw new Error(
                        `O estoque de "${it.produto}" foi atualizado, mas o histórico não foi registrado. Não repita a movimentação sem conferir o saldo.`
                    );
                }
            }

            if (saidaPendente) {
                alert('Saída lançada e enviada para confirmação. O estoque só será baixado após aprovação.');
            } else if (saida && itensComprovante.length) {
                gerarComprovanteSaida({ id: primeiroRegistro.id, criado_em: primeiroRegistro.criado_em, competencia, unidadeNome: unidadeNomeSaida, itens: itensComprovante, responsavel: operador });
            }

            await new Promise((resolve) => setTimeout(resolve, 450));
            resetarLeitor();
            location.reload();
        } catch (err) {
            alert(err.message);
        } finally {
            btnAplicar.disabled = false;
        }
    });

    document.addEventListener('keydown', async (e) => {
        const inputCodigo = e.target;
        if (!inputCodigo || inputCodigo.id !== 'codigo-barras' || e.key !== 'Enter') return;
        e.preventDefault();
        e.stopPropagation();
        const codigo = limpar(inputCodigo.value);
        if (!codigo) return;
        const inputProduto = document.getElementById('produto'), semZeros = normalizar(codigo), candidatos = Array.from(new Set(Array.of(codigo, semZeros, `0${codigo}`).filter(Boolean))), filtro = candidatos.map((c) => `codigo_barras.eq.${encodeURIComponent(c)}`).join(','), authToken = localStorage.getItem('tokenEstoque') || SUPABASE_KEY;
        try {
            let encontrado = null;
            let loteBipado = null;
            const respLote = await fetch(`${SUPABASE_URL}/rest/v1/lotes_produto?select=id,produto_id,numero_lote,codigo_barras,quantidade_atual&or=(${filtro})&quantidade_atual=gt.0&order=validade.asc.nullslast,id.asc&limit=1`, { headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${authToken}` } });
            if (respLote.ok) {
                const lotesAchados = await respLote.json();
                const loteItem = Array.isArray(lotesAchados) ? lotesAchados.at(0) : null;
                if (loteItem?.produto_id) {
                    loteBipado = loteItem;
                    const respProdPorLote = await fetch(`${SUPABASE_URL}/rest/v1/produtos?select=id,produto,quantidade,codigo_barras&id=eq.${encodeURIComponent(loteItem.produto_id)}&limit=1`, { headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${authToken}` } });
                    if (respProdPorLote.ok) {
                        const prodsLote = await respProdPorLote.json();
                        encontrado = Array.isArray(prodsLote) ? prodsLote.at(0) : null;
                    }
                }
            }

            if (!encontrado) {
                const resp = await fetch(`${SUPABASE_URL}/rest/v1/produtos?select=id,produto,quantidade,codigo_barras&or=(${filtro})&limit=1`, { headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${authToken}` } });
                if (!resp.ok) {
                    const erro = await resp.json().catch(() => ({}));
                    alert(erro.code === 'PGRST303' ? 'Sua sessão expirou. Faça login novamente.' : `Erro ao buscar código (${resp.status}).`);
                    return;
                }
                const lista = await resp.json(), encontradoProd = Array.isArray(lista) ? lista.at(0) : null;
                encontrado = encontradoProd || null;
            }

            if (!encontrado) {
                alert(`Nenhum produto cadastrado com o código "${codigo}".`);
                inputCodigo.select();
                return;
            }
            const disponivel = Number(encontrado.quantidade) || 0;
            const numLoteBipe = limpar(loteBipado?.numero_lote || campoLoteEl.value || '');
            const loteIdBipe = loteBipado?.id ? String(loteBipado.id) : '';
            const maxLoteBipe = loteBipado ? (Number(loteBipado.quantidade_atual) || disponivel) : disponivel;
            const chave = ehSaida() ? `id:${encontrado.id}|lote:${loteIdBipe || 'auto'}` : `id:${encontrado.id}|num:${numLoteBipe || 'sem-lote'}`;
            if (ehSaida()) {
                await atualizarOpcoesLoteSaida(encontrado.id, loteIdBipe);
            }
            if (ehSaida() && disponivel <= 0) {
                alert(`"${encontrado.produto}" está sem estoque.`);
                inputCodigo.select();
                return;
            }
            if (ehMov() && fila.has(chave)) {
                const item = fila.get(chave);
                if (ehSaida() && (item.qtd + 1 > item.estoque || (item.loteId && item.qtd + 1 > item.maxLote))) {
                    alert(`Estoque disponível: ${item.loteId ? item.maxLote : item.estoque}.`);
                    inputCodigo.select();
                    return;
                }
                item.qtd += 1;
                item.codigo_barras = codigo || item.codigo_barras;
                if (numLoteBipe) item.numero_lote = numLoteBipe;
                if (inputProduto) inputProduto.value = item.produto;
                if (inputQuantidadeCadastrada) inputQuantidadeCadastrada.value = String(item.qtd);
                renderFila();
                inputCodigo.value = '';
                inputCodigo.focus();
                return;
            }
            if (inputProduto) inputProduto.value = encontrado.produto || '';
            if (inputQuantidadeCadastrada) inputQuantidadeCadastrada.value = '1';
            if (ehMov()) {
                fila.set(chave, { id: encontrado.id, chave, produto: encontrado.produto || '', estoque: disponivel, maxLote: maxLoteBipe, qtd: 1, codigo_barras: codigo, numero_lote: numLoteBipe, loteId: loteIdBipe });
                renderFila();
                inputCodigo.value = '';
                inputCodigo.focus();
            } else {
                inputCodigo.select();
            }
        } catch (err) {
            console.error('Erro ao buscar código de barras:', err);
        }
    }, true);
}
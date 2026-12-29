let resumoGeralBanco = null;

function obterTokenValidoTabela() {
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
}

function normalizarTextoBusca(texto) {
    return String(texto || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .trim();
}

function obterInfoValidadeTabela(validadeStr) {
    if (!validadeStr) return { vencido: false, diasVencido: 0 };
    const limpo = String(validadeStr).trim();
    if (!limpo || /indeterminado/i.test(limpo)) return { vencido: false, diasVencido: 0 };
    let dia, mes, ano;
    const matchBR = limpo.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/);
    const matchISO = limpo.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})$/);
    if (matchBR) {
        dia = parseInt(matchBR[1], 10);
        mes = parseInt(matchBR[2], 10);
        ano = parseInt(matchBR[3], 10);
        if (ano < 100) ano += 2000;
    } else if (matchISO) {
        ano = parseInt(matchISO[1], 10);
        mes = parseInt(matchISO[2], 10);
        dia = parseInt(matchISO[3], 10);
    } else {
        return { vencido: false, diasVencido: 0 };
    }
    const dataValidade = new Date(ano, mes - 1, dia);
    dataValidade.setHours(0, 0, 0, 0);
    if (isNaN(dataValidade.getTime())) return { vencido: false, diasVencido: 0 };
    const hoje = new Date();
    hoje.setHours(0, 0, 0, 0);
    const diffDias = Math.floor((hoje.getTime() - dataValidade.getTime()) / (1000 * 60 * 60 * 24));
    return { vencido: diffDias > 0, diasVencido: diffDias };
}

function verificarProdutoVencido(validadeStr) {
    return obterInfoValidadeTabela(validadeStr).vencido;
}

function atualizarCardsResumo(lista) {
    const cards = document.querySelectorAll('.resumo-cards .card');
    if (!cards || cards.length === 0) return;

    if (!resumoGeralBanco) return;

    const dadosCards = [
        { valor: resumoGeralBanco.totalProdutos, detalhe: 'Total de produtos cadastrados' },
        { valor: resumoGeralBanco.estoqueBaixo, detalhe: 'Abaixo ou no limite mínimo' },
        { valor: totalEntradasMes, detalhe: 'Unidades que entraram no mês' },
        { valor: totalSaidasMes, detalhe: 'Unidades que saíram no mês' },
        { valor: resumoGeralBanco.totalVencidos, detalhe: resumoGeralBanco.totalVencidos === 1 ? '1 produto com validade expirada' : 'Produtos com validade expirada' }
    ];

    cards.forEach((card, indice) => {
        if (!dadosCards[indice]) return;
        const valorEl = card.querySelector('.card-valor');
        const detalheEl = card.querySelector('.card-detalhe');
        if (valorEl) valorEl.textContent = dadosCards[indice].valor;
        if (detalheEl) detalheEl.textContent = dadosCards[indice].detalhe;
    });
}

function iniciarTabelaProdutos() {
    const LIMITE_ULTIMOS_30 = 30;
    let produtosCache = [];
    let lotesPorProdutoCache = new Map();
    let listaAtualRenderizada = [];
    let limiteTabela = LIMITE_ULTIMOS_30;
    let ultimaLista = [];

    function montarHeadersSupabase() {
        return {
            'Content-Type': 'application/json',
            'apikey': SUPABASE_KEY,
            'Authorization': `Bearer ${obterTokenValidoTabela()}`
        };
    }

    function parseDataValidadeTimestamp(validadeStr) {
        if (!validadeStr) return null;
        const limpo = String(validadeStr).trim();
        if (!limpo || /indeterminado/i.test(limpo)) return null;
        let dia, mes, ano;
        const matchBR = limpo.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/);
        const matchISO = limpo.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})$/);
        if (matchBR) {
            dia = parseInt(matchBR[1], 10);
            mes = parseInt(matchBR[2], 10);
            ano = parseInt(matchBR[3], 10);
            if (ano < 100) ano += 2000;
        } else if (matchISO) {
            ano = parseInt(matchISO[1], 10);
            mes = parseInt(matchISO[2], 10);
            dia = parseInt(matchISO[3], 10);
        } else {
            return null;
        }
        const data = new Date(ano, mes - 1, dia);
        data.setHours(0, 0, 0, 0);
        return isNaN(data.getTime()) ? null : data.getTime();
    }

    async function sincronizarSaldosLotesNoBanco(listaProdutos, todosLotesRaw) {
        if (!Array.isArray(listaProdutos) || !Array.isArray(todosLotesRaw)) return false;

        const headersPatch = {
            ...montarHeadersSupabase(),
            'Prefer': 'return=minimal'
        };

        const lotesPorProd = new Map();
        todosLotesRaw.forEach((l) => {
            const pid = String(l.produto_id ?? '').trim();
            if (!pid) return;
            if (!lotesPorProd.has(pid)) lotesPorProd.set(pid, []);
            lotesPorProd.get(pid).push(l);
        });

        let houveAlteracao = false;

        for (const prod of listaProdutos) {
            const pid = String(prod.id ?? '').trim();
            if (!pid) continue;
            const qtdRealBanco = Math.max(0, Number(prod.quantidade ?? 0));
            const lotesDoProd = lotesPorProd.get(pid) || [];
            if (lotesDoProd.length === 0) continue;

            const lotesAtivos = lotesDoProd.filter((l) => Number(l.quantidade_atual ?? 0) > 0);
            const somaAtivos = lotesAtivos.reduce((acc, l) => acc + Number(l.quantidade_atual ?? 0), 0);

            if (qtdRealBanco === 0 && somaAtivos > 0) {
                for (const l of lotesAtivos) {
                    const r = await fetch(`${SUPABASE_URL}/rest/v1/lotes_produto?id=eq.${encodeURIComponent(l.id)}`, {
                        method: 'PATCH',
                        headers: headersPatch,
                        body: JSON.stringify({ quantidade_atual: 0 })
                    });
                    if (r.ok) {
                        l.quantidade_atual = 0;
                        houveAlteracao = true;
                    }
                }
            } else if (qtdRealBanco > 0 && lotesAtivos.length === 1 && somaAtivos !== qtdRealBanco) {
                const unico = lotesAtivos[0];
                const r = await fetch(`${SUPABASE_URL}/rest/v1/lotes_produto?id=eq.${encodeURIComponent(unico.id)}`, {
                    method: 'PATCH',
                    headers: headersPatch,
                    body: JSON.stringify({ quantidade_atual: qtdRealBanco })
                });
                if (r.ok) {
                    unico.quantidade_atual = qtdRealBanco;
                    houveAlteracao = true;
                }
            } else if (qtdRealBanco > 0 && lotesAtivos.length === 0 && lotesDoProd.length > 0) {
                const maisRecente = [...lotesDoProd].sort((a, b) => Number(b.id ?? 0) - Number(a.id ?? 0))[0];
                const r = await fetch(`${SUPABASE_URL}/rest/v1/lotes_produto?id=eq.${encodeURIComponent(maisRecente.id)}`, {
                    method: 'PATCH',
                    headers: headersPatch,
                    body: JSON.stringify({ quantidade_atual: qtdRealBanco })
                });
                if (r.ok) {
                    maisRecente.quantidade_atual = qtdRealBanco;
                    houveAlteracao = true;
                }
            }
        }

        return houveAlteracao;
    }

    function montarRotuloLoteTabela(lote) {
        if (!lote) return '';
        const partes = [];
        const numLote = String(lote.numero_lote || '').trim();
        const qtdLote = Number(lote.quantidade_atual ?? 0);
        if (numLote) {
            partes.push(qtdLote > 0 ? `Lote: ${numLote} (${qtdLote})` : `Lote: ${numLote}`);
        } else if (lote.id !== undefined && lote.id !== null) {
            partes.push(`Lote #${lote.id}${qtdLote > 0 ? ` (${qtdLote})` : ''}`);
        }
        if (lote.validade) partes.push(`Val: ${lote.validade}`);
        return partes.join(' | ');
    }

    function montarMapaLotesTabela(linhas) {
        const mapa = new Map();
        if (!Array.isArray(linhas)) return mapa;

        linhas.forEach((lote) => {
            const prodId = String(lote.produto_id ?? '').trim();
            if (!prodId) return;
            const atual = mapa.get(prodId) || { validadeProxima: '', menorData: Infinity, qtdLotes: 0, lotesLista: [] };
            atual.qtdLotes += Number(lote.quantidade_atual ?? 0);
            const rotulo = montarRotuloLoteTabela(lote);
            if (rotulo) atual.lotesLista.push(rotulo);
            const ts = parseDataValidadeTimestamp(lote.validade);
            if (ts !== null && ts < atual.menorData) {
                atual.menorData = ts;
                atual.validadeProxima = lote.validade;
            }
            mapa.set(prodId, atual);
        });
        return mapa;
    }

    function enriquecerProdutosComLotes(listaProdutos, mapaLotes) {
        return listaProdutos.map((item) => {
            const infoLote = mapaLotes.get(String(item.id ?? '').trim());
            const validadeEfetiva = infoLote?.validadeProxima || item.validade;
            let loteDescricao = '';

            if (infoLote?.lotesLista?.length) {
                loteDescricao = infoLote.lotesLista.join(' • ');
            } else if (item.numero_lote) {
                loteDescricao = `Lote: ${item.numero_lote}${item.validade ? ` | Val: ${item.validade}` : ''}`;
            } else if (item.validade) {
                loteDescricao = `Sem lote | Val: ${item.validade}`;
            }

            return { ...item, validade_lote_ativa: validadeEfetiva, total_lotes_ativos: infoLote ? infoLote.qtdLotes : 0, lote_ativo_descricao: loteDescricao };
        });
    }

    function criarBadgeStatus(quantidade, estoqueMinimo = 30, statusItem = 'ativo') {
        const qtd = Number(quantidade ?? 0);
        const minimo = Number(estoqueMinimo ?? 30);
        const statusNormalizado = String(statusItem || 'ativo').toLowerCase().trim();
        if (qtd <= 0 || statusNormalizado === 'inativo' || statusNormalizado === 'comprar') return '<span class="badge baixo">Comprar</span>';
        if (qtd <= minimo) return '<span class="badge baixo">Estoque Baixo</span>';
        return '<span class="badge normal">Ok</span>';
    }

    if (tabelaCorpo) {
        tabelaCorpo.addEventListener('click', (e) => {
            if (!acoesEditarExcluir) return;
            const btnEditar = e.target.closest('.btn-acao.editar');
            const btnExcluir = e.target.closest('.btn-acao.excluir');
            if (btnEditar || btnExcluir) acoesEditarExcluir.configurarAcoesTabela(listaAtualRenderizada);
        });
    }

    function renderizarTabela(lista) {
        if (!tabelaCorpo) return;
        listaAtualRenderizada = Array.isArray(lista) ? lista : [];
        tabelaCorpo.innerHTML = '';
        if (listaAtualRenderizada.length === 0) {
            tabelaCorpo.innerHTML = `<tr><td colspan="9" style="text-align: center; padding: 20px;">Nenhum produto encontrado.</td></tr>`;
            if (totalRegistros) totalRegistros.textContent = `Exibindo 0 registros`;
            atualizarCardsResumo(listaAtualRenderizada);
            return;
        }
        const fragment = document.createDocumentFragment();
        listaAtualRenderizada.forEach((item) => {
            const qtd = Number(item.quantidade ?? 0);
            const minimo = Number(item.estoque_minimo ?? 30);
            const idSupabase = item.id ?? '-';
            const nomeBase = item.produto || '-';
            const infoValidade = obterInfoValidadeTabela(item.validade_lote_ativa ?? item.validade);
            let produtoHtml = nomeBase;
            if (infoValidade.vencido) {
                const textoDias = infoValidade.diasVencido === 1 ? 'vencido há 1 dia' : `vencido há ${infoValidade.diasVencido} dias`;
                produtoHtml = `<span class="produto-vencido">${nomeBase} (vencido) <small class="dias-vencido">(${textoDias})</small></span>`;
            }
            if (item.lote_ativo_descricao) produtoHtml += `<br><small class="lote-info-tabela">${item.lote_ativo_descricao}</small>`;
            const tr = document.createElement('tr');
            if (infoValidade.vencido) tr.classList.add('linha-vencida');
            tr.innerHTML = `<td class="col-id">#${idSupabase}</td><td class="col-produto">${produtoHtml}</td><td>${item.patrimonio || '-'}</td><td>${item.categoria || '-'}</td><td>${item.localizacao || '-'}</td><td class="col-qtd">${qtd}</td><td>${item.un_medida || '-'}</td><td>${criarBadgeStatus(qtd, minimo, item.status)}</td><td class="col-acoes"><button type="button" class="btn-acao editar" data-id="${idSupabase}">Editar</button><button type="button" class="btn-acao excluir" data-id="${idSupabase}">Excluir</button></td>`;
            fragment.appendChild(tr);
        });
        tabelaCorpo.appendChild(fragment);
        if (totalRegistros) totalRegistros.textContent = `Exibindo ${listaAtualRenderizada.length} de ${ultimaLista.length} registros`;
        atualizarCardsResumo(listaAtualRenderizada);
        if (acoesEditarExcluir) acoesEditarExcluir.configurarAcoesTabela(listaAtualRenderizada);
    }

    const btnMais = document.createElement('button');
    btnMais.type = 'button';
    btnMais.style.cssText = 'display:none;margin:10px auto;padding:8px 14px;border:1px solid #cbd5e1;border-radius:8px;background:#fff;font-weight:700;cursor:pointer';
    btnMais.addEventListener('click', () => { limiteTabela += LIMITE_ULTIMOS_30; desenhar(); });

    function desenhar() {
        const visiveis = ultimaLista.slice(0, limiteTabela);
        renderizarTabela(visiveis);
        const tbody = document.querySelector('tbody');
        const host = tbody?.closest('table')?.parentElement;
        if (host && !btnMais.parentElement) host.append(btnMais);
        const faltam = ultimaLista.length - visiveis.length;
        btnMais.style.display = faltam > 0 ? 'block' : 'none';
        btnMais.textContent = `Mostrar mais (${faltam})`;
    }

    async function atualizarTotaisMesCards() {
        try {
            const agora = new Date();
            const competenciaAtual = `${agora.getFullYear()}-${String(agora.getMonth() + 1).padStart(2, '0')}`;
            const inicioMes = new Date(agora.getFullYear(), agora.getMonth(), 1).toISOString();
            const fimMes = new Date(agora.getFullYear(), agora.getMonth() + 1, 1).toISOString();
            const headers = montarHeadersSupabase();

            const [respSaidas, respMovs, respTodosProdutos, respTodosLotes] = await Promise.all([
                fetch(`${SUPABASE_URL}/rest/v1/entregas_unidade?select=*&competencia=eq.${encodeURIComponent(competenciaAtual)}`, { method: 'GET', headers }),
                fetch(`${SUPABASE_URL}/rest/v1/movimentacoes_estoque?select=*&and=(created_at.gte.${encodeURIComponent(inicioMes)},created_at.lt.${encodeURIComponent(fimMes)})&order=id.desc`, { method: 'GET', headers }),
                fetch(`${SUPABASE_URL}/rest/v1/produtos?select=*`, { method: 'GET', headers }),
                fetch(`${SUPABASE_URL}/rest/v1/lotes_produto?select=*`, { method: 'GET', headers })
            ]);

            if (respTodosProdutos.ok) {
                const todosProdutos = await respTodosProdutos.json();
                const todosLotesRaw = respTodosLotes.ok ? await respTodosLotes.json() : [];
                const todosLotes = Array.isArray(todosLotesRaw) ? todosLotesRaw.filter((l) => Number(l.quantidade_atual ?? l.quantidade ?? 0) > 0) : [];
                const mapaLotesGeral = montarMapaLotesTabela(todosLotes);
                const produtosCompletos = enriquecerProdutosComLotes(Array.isArray(todosProdutos) ? todosProdutos : [], mapaLotesGeral);

                resumoGeralBanco = {
                    totalProdutos: produtosCompletos.length,
                    estoqueBaixo: produtosCompletos.filter((item) => {
                        const qtd = Number(item.quantidade ?? 0);
                        const minimo = Number(item.estoque_minimo ?? 30);
                        return qtd <= minimo;
                    }).length,
                    totalVencidos: produtosCompletos.filter((item) => verificarProdutoVencido(item.validade_lote_ativa ?? item.validade)).length
                };
            }

            let saidasEntregas = 0;
            let qtdLinhasEntregas = 0;
            if (respSaidas.ok) {
                const linhasSaidas = await respSaidas.json();
                if (Array.isArray(linhasSaidas)) {
                    const aprovadas = linhasSaidas.filter((item) => String(item.status_aprovacao || '').toLowerCase() !== 'pendente');
                    qtdLinhasEntregas = aprovadas.length;
                    saidasEntregas = aprovadas.reduce((acc, item) => acc + (Number(item.quantidade_entregue ?? item.quantidade ?? 0) || 0), 0);
                }
            }

            let entradasMovs = 0;
            let saidasMovs = 0;
            if (respMovs.ok) {
                const linhasMovs = await respMovs.json();
                if (Array.isArray(linhasMovs)) {
                    for (const item of linhasMovs) {
                        const detalheRaw = String(item.detalhe || '');
                        const detalheSemLote = detalheRaw.replace(/\[lote:[^\]]*\]/gi, '');
                        const detalhe = normalizarTextoBusca(detalheSemLote);
                        const tipo = normalizarTextoBusca(item.tipo);

                        if (detalhe.includes('pendente') || tipo.includes('pendente') || tipo.includes('edicao') || tipo.includes('exclusao') || detalheRaw.includes('"depois"') || detalheRaw.includes('"antes"')) continue;

                        if (tipo.includes('cadastro')) {
                            const matchJson = detalheRaw.match(/Dados:\s*(\{[\s\S]*\})/);
                            if (matchJson) {
                                try {
                                    const dadosCad = JSON.parse(matchJson[1]);
                                    entradasMovs += Number(dadosCad.quantidade ?? 0) || 0;
                                    continue;
                                } catch (e) {}
                            }
                            entradasMovs += Number(item.quantidade ?? item.qtd ?? 0) || 0;
                            continue;
                        }

                        const ehEntrada = tipo.includes('entrada') || /^entrada\b/.test(detalhe);
                        const ehSaida = tipo.includes('saida') || tipo.includes('retir') || tipo.includes('entrega') || tipo.includes('baixa') || /^saida\b/.test(detalhe);
                        if (!ehEntrada && !ehSaida) continue;

                        const mDireto = detalhe.match(/\b(?:entrada|saida|retirada|entrega|baixa)\s+(?:de|em)\s+(\d+)\b/);
                        const mSaldo = detalhe.match(/\(saldo[^)]*?(\d+)\s*->\s*(\d+)\)/);
                        const qtdColuna = Number(item.quantidade ?? item.qtd ?? 0) || 0;

                        let qtdItem = 0;
                        if (mDireto) {
                            qtdItem = Number(mDireto[1]) || 0;
                        } else if (qtdColuna > 0) {
                            qtdItem = qtdColuna;
                        } else if (mSaldo) {
                            const antes = Number(mSaldo[1]) || 0;
                            const depois = Number(mSaldo[2]) || 0;
                            qtdItem = ehSaida ? Math.max(0, antes - depois) : Math.max(0, depois - antes);
                        }

                        if (ehEntrada) entradasMovs += qtdItem;
                        else if (ehSaida) saidasMovs += qtdItem;
                    }
                }
            }

            totalEntradasMes = entradasMovs;
            totalSaidasMes = qtdLinhasEntregas > 0 ? saidasEntregas : saidasMovs;
            atualizarCardsResumo(ultimaLista);
        } catch (err) {
            console.error('Erro ao atualizar totais do mês nos cards:', err);
        }
    }

    buscarProdutos = async function (forcarBanco = true) {
        try {
            const termo = inputBusca ? normalizarTextoBusca(inputBusca.value).replace(/^#/, '') : '';
            const statusSel = filtroBusca ? filtroBusca.value : 'todosItens';
            const temFiltroAtivo = Boolean(termo) || statusSel !== 'todosItens';

            if (forcarBanco || temFiltroAtivo || !produtosCache.length) {
                const headers = montarHeadersSupabase();
                const urlProdutos = `${SUPABASE_URL}/rest/v1/produtos?select=*&order=id.desc`;

                const [resProd, resLotes] = await Promise.all([
                    fetch(urlProdutos, { method: 'GET', headers }),
                    fetch(`${SUPABASE_URL}/rest/v1/lotes_produto?select=*&order=id.desc`, { method: 'GET', headers })
                ]);

                if (!resProd.ok) return console.error('Erro ao buscar produtos:', resProd.status, await resProd.text());
                const todos = await resProd.json();
                const linhasLotesRaw = resLotes.ok ? await resLotes.json() : [];

                if (forcarBanco && Array.isArray(todos) && Array.isArray(linhasLotesRaw)) {
                    await sincronizarSaldosLotesNoBanco(todos, linhasLotesRaw);
                }

                const linhasLotes = Array.isArray(linhasLotesRaw) ? linhasLotesRaw.filter((l) => Number(l.quantidade_atual ?? l.quantidade ?? 0) > 0) : [];

                lotesPorProdutoCache = montarMapaLotesTabela(linhasLotes);
                produtosCache = enriquecerProdutosComLotes(Array.isArray(todos) ? todos : [], lotesPorProdutoCache);
            }

            let listaFiltrada = [...produtosCache];

            if (termo) {
                listaFiltrada = listaFiltrada.filter((item) => {
                    const nome = normalizarTextoBusca(item.produto);
                    const pat = normalizarTextoBusca(item.patrimonio);
                    const idStr = normalizarTextoBusca(item.id);
                    const cat = normalizarTextoBusca(item.categoria);
                    const loc = normalizarTextoBusca(item.localizacao);
                    return nome.includes(termo) || pat.includes(termo) || idStr.includes(termo) || cat.includes(termo) || loc.includes(termo);
                });
            }

            if (statusSel === 'estoqueBaixo' || statusSel === 'estoqueNormal') {
                listaFiltrada = listaFiltrada.filter((item) => {
                    const qtd = Number(item.quantidade ?? 0);
                    const min = Number(item.estoque_minimo ?? 30);
                    return statusSel === 'estoqueBaixo' ? qtd <= min : qtd > min;
                });
            }

            ultimaLista = listaFiltrada;
            limiteTabela = temFiltroAtivo ? Math.max(LIMITE_ULTIMOS_30, listaFiltrada.length) : LIMITE_ULTIMOS_30;
            desenhar();

            if (forcarBanco && !temFiltroAtivo) {
                await atualizarTotaisMesCards();
            }
        } catch (e) {
            console.error('Erro na requisição ao buscar produtos:', e);
        }
    };

    let timerFiltro;
    if (inputBusca) {
        inputBusca.addEventListener('input', () => {
            clearTimeout(timerFiltro);
            timerFiltro = setTimeout(() => buscarProdutos(false), 300);
        });
    }
    if (filtroBusca) {
        filtroBusca.addEventListener('change', () => buscarProdutos(false));
    }

    buscarProdutos();
    return { buscarProdutos };
}

function obterTokenValidoRelatorio() {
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

function normalizarTextoRelatorio(texto) {
    return String(texto || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .trim();
}

function parseDataValidadeRelatorio(validadeStr) {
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
    return isNaN(data.getTime()) ? null : data;
}

async function fetchTodasPaginasSupabase(urlBase, headers) {
    const tamanhoPagina = 1000;
    let offset = 0;
    let acumulado = [];
    const separador = urlBase.includes('?') ? '&' : '?';

    while (true) {
        const resp = await fetch(`${urlBase}${separador}limit=${tamanhoPagina}&offset=${offset}`, {
            method: 'GET',
            headers
        });
        if (!resp.ok) {
            if (offset === 0) throw new Error(`Erro HTTP ${resp.status}`);
            break;
        }
        const lote = await resp.json();
        if (!Array.isArray(lote) || lote.length === 0) break;
        acumulado = acumulado.concat(lote);
        if (lote.length < tamanhoPagina) break;
        offset += tamanhoPagina;
    }
    return acumulado;
}

async function atualizarSeloSaidasPendentes() {
    try {
        const botoes = Array.from(document.querySelectorAll('button, a')).filter((el) => {
            const id = el.id || '';
            const txt = normalizarTextoRelatorio(el.textContent || '');
            return id === 'btn-relatorios' || id === 'btn-relatorio' || id === 'mostrarRelatorio' || txt.includes('mostrar relatorio');
        });

        if (!botoes.length) return;

        const authToken = obterTokenValidoRelatorio();
        const resp = await fetch(
            `${SUPABASE_URL}/rest/v1/entregas_unidade?select=id&status_aprovacao=eq.pendente`,
            {
                method: 'GET',
                headers: {
                    'Content-Type': 'application/json',
                    'apikey': SUPABASE_KEY,
                    'Authorization': `Bearer ${authToken}`
                }
            }
        );

        if (!resp.ok) return;
        const pendentes = await resp.json();
        const total = Array.isArray(pendentes) ? pendentes.length : 0;

        botoes.forEach((btn) => {
            if (getComputedStyle(btn).position === 'static') {
                btn.style.position = 'relative';
            }
            btn.style.overflow = 'visible';

            let badge = btn.querySelector('.badge-saidas-pendentes');
            if (total <= 0) {
                if (badge) badge.remove();
                return;
            }

            if (!badge) {
                badge = document.createElement('span');
                badge.className = 'badge-saidas-pendentes';
                badge.style.cssText = [
                    'position:absolute',
                    'top:-8px',
                    'right:-8px',
                    'min-width:20px',
                    'height:20px',
                    'padding:0 6px',
                    'border-radius:999px',
                    'background:#dc2626',
                    'color:#ffffff',
                    'font-size:11px',
                    'font-weight:800',
                    'line-height:20px',
                    'text-align:center',
                    'box-shadow:0 2px 6px rgba(220,38,38,0.45)',
                    'border:2px solid #ffffff',
                    'pointer-events:none',
                    'z-index:10'
                ].join(';');
                btn.appendChild(badge);
            }

            badge.textContent = String(total);
            btn.title = total === 1
                ? '1 saída pendente aguardando confirmação'
                : `${total} saídas pendentes aguardando confirmação`;
        });
    } catch (_) {}
}

window.atualizarSeloSaidasPendentes = atualizarSeloSaidasPendentes;

function iniciarRelatoriosEstoque() {
    if (window.__relatoriosEstoqueIniciado) return;
    window.__relatoriosEstoqueIniciado = true;

    let abaAtivaRelatorio = 'geral';

    let modalRelatorio = document.getElementById('modal-relatorio-estoque');
    if (!modalRelatorio) {
        modalRelatorio = document.createElement('div');
        modalRelatorio.id = 'modal-relatorio-estoque';
        modalRelatorio.style.cssText = 'display:none;position:fixed;inset:0;background:rgba(15,23,42,0.75);z-index:9999;overflow-y:auto;padding:20px;';
        document.body.appendChild(modalRelatorio);
    }

    function ativarBotoesConfirmarSaidaPendente(container, filtrosAtuais) {
        if (!container) return;
        container.querySelectorAll('.btn-confirmar-saida-pendente').forEach((btn) => {
            btn.addEventListener('click', async () => {
                const idEntrega = btn.dataset.id;
                if (!idEntrega) return;

                btn.disabled = true;
                btn.textContent = 'Aprovando...';

                try {
                    if (typeof window.confirmarSaidaPendente !== 'function') {
                        throw new Error('O módulo de movimentação/código de barras não foi carregado. Recarregue a página antes de confirmar.');
                    }
                    await window.confirmarSaidaPendente(idEntrega);
                    await atualizarSeloSaidasPendentes();
                    await abrirRelatorio(filtrosAtuais);
                } catch (err) {
                    console.error('Erro ao confirmar saída pendente:', err);
                    alert(err.message || 'Erro ao confirmar saída pendente.');
                    btn.disabled = false;
                    btn.textContent = 'Confirmar';
                }
            });
        });
    }

    function aplicarTrocaAba(novaAba) {
        abaAtivaRelatorio = novaAba;
        const painelGeral = document.getElementById('painel-aba-geral');
        const painelUnidades = document.getElementById('painel-aba-unidades');
        const btnAbaGeral = document.getElementById('tab-rel-geral');
        const btnAbaUnidades = document.getElementById('tab-rel-unidades');

        if (!painelGeral || !painelUnidades || !btnAbaGeral || !btnAbaUnidades) return;

        if (novaAba === 'unidades') {
            painelGeral.style.display = 'none';
            painelUnidades.style.display = 'block';
            btnAbaUnidades.style.background = '#202b3a';
            btnAbaUnidades.style.color = '#fff';
            btnAbaUnidades.style.borderColor = '#202b3a';
            btnAbaGeral.style.background = '#f8fafc';
            btnAbaGeral.style.color = '#334155';
            btnAbaGeral.style.borderColor = '#cbd5e1';
        } else {
            painelGeral.style.display = 'block';
            painelUnidades.style.display = 'none';
            btnAbaGeral.style.background = '#202b3a';
            btnAbaGeral.style.color = '#fff';
            btnAbaGeral.style.borderColor = '#202b3a';
            btnAbaUnidades.style.background = '#f8fafc';
            btnAbaUnidades.style.color = '#334155';
            btnAbaUnidades.style.borderColor = '#cbd5e1';
        }
    }

    async function abrirRelatorio(filtros = {}) {
        if (filtros.aba) abaAtivaRelatorio = filtros.aba;
        modalRelatorio.style.display = 'block';
        modalRelatorio.innerHTML = `
            <div style="max-width:1240px;margin:0 auto;background:#fff;border-radius:14px;padding:24px;box-shadow:0 20px 45px rgba(0,0,0,0.3);">
                <p style="margin:0;font-weight:700;color:#1e293b;">Carregando relatórios e indicadores de consumo por unidade...</p>
            </div>
        `;

        try {
            const authToken = obterTokenValidoRelatorio();
            const headers = {
                'Content-Type': 'application/json',
                'apikey': SUPABASE_KEY,
                'Authorization': `Bearer ${authToken}`
            };

            const [produtos, lotes, entregas, movimentacoes, unidades] = await Promise.all([
                fetchTodasPaginasSupabase(`${SUPABASE_URL}/rest/v1/produtos?select=*&order=produto.asc`, headers),
                fetchTodasPaginasSupabase(`${SUPABASE_URL}/rest/v1/lotes_produto?select=*&order=id.desc`, headers).catch(() => []),
                fetchTodasPaginasSupabase(`${SUPABASE_URL}/rest/v1/entregas_unidade?select=*&order=id.desc`, headers).catch(() => []),
                fetchTodasPaginasSupabase(`${SUPABASE_URL}/rest/v1/movimentacoes_estoque?select=*&order=created_at.desc`, headers).catch(() => []),
                fetchTodasPaginasSupabase(`${SUPABASE_URL}/rest/v1/unidades?select=*&order=nome.asc`, headers).catch(() => [])
            ]);

            const mapaUnidades = new Map();
            unidades.forEach((u) => mapaUnidades.set(String(u.id), u.nome || u.unidade || `Unidade #${u.id}`));

            const mapaProdutosPorNome = new Map();
            produtos.forEach((p) => {
                mapaProdutosPorNome.set(normalizarTextoRelatorio(p.produto), p);
            });

            const mapaLotesAtivos = new Map();
            lotes.forEach((l) => {
                const qtdL = Number(l.quantidade_atual ?? 0);
                if (qtdL <= 0) return;
                const pid = String(l.produto_id ?? '').trim();
                if (!pid) return;
                if (!mapaLotesAtivos.has(pid)) mapaLotesAtivos.set(pid, []);
                mapaLotesAtivos.get(pid).push(l);
            });

            const dataIni = filtros.dataInicio ? new Date(`${filtros.dataInicio}T00:00:00`) : null;
            const dataFim = filtros.dataFim ? new Date(`${filtros.dataFim}T23:59:59`) : null;
            const termoBusca = normalizarTextoRelatorio(filtros.busca || '');
            const unidadeFiltroId = String(filtros.unidadeId || '').trim();

            const hoje = new Date();
            hoje.setHours(0, 0, 0, 0);
            const em30Dias = new Date(hoje);
            em30Dias.setDate(em30Dias.getDate() + 30);

            const produtosEnriquecidos = produtos.map((p) => {
                const lotesProd = mapaLotesAtivos.get(String(p.id)) || [];
                let menorValidade = parseDataValidadeRelatorio(p.validade);
                let validadeStr = p.validade || '';

                lotesProd.forEach((l) => {
                    const dtLote = parseDataValidadeRelatorio(l.validade);
                    if (dtLote && (!menorValidade || dtLote < menorValidade)) {
                        menorValidade = dtLote;
                        validadeStr = l.validade;
                    }
                });

                const resumoLotes = lotesProd.length
                    ? lotesProd.map((l) => `${l.numero_lote || '#' + l.id} (${l.quantidade_atual})`).join(', ')
                    : (p.numero_lote || '-');

                return {
                    ...p,
                    _dataValidade: menorValidade,
                    _validadeExibicao: validadeStr || '-',
                    _resumoLotes: resumoLotes
                };
            });

            const produtosFiltrados = termoBusca
                ? produtosEnriquecidos.filter((p) =>
                    normalizarTextoRelatorio(p.produto).includes(termoBusca) ||
                    normalizarTextoRelatorio(p.categoria).includes(termoBusca) ||
                    normalizarTextoRelatorio(p.localizacao).includes(termoBusca) ||
                    normalizarTextoRelatorio(p._resumoLotes).includes(termoBusca)
                )
                : produtosEnriquecidos;

            const produtosVencidos = produtosFiltrados.filter((p) => p._dataValidade && p._dataValidade < hoje);
            const produtosVencer30 = produtosFiltrados.filter((p) => p._dataValidade && p._dataValidade >= hoje && p._dataValidade <= em30Dias);
            const produtosZerados = produtosFiltrados.filter((p) => Number(p.quantidade ?? 0) <= 0);
            const produtosBaixo = produtosFiltrados.filter((p) => Number(p.quantidade ?? 0) > 0 && Number(p.quantidade ?? 0) <= Number(p.estoque_minimo ?? 30));

            const filtrarEntrega = (item) => {
                if (unidadeFiltroId && String(item.unidade_id ?? '') !== unidadeFiltroId) return false;
                if (dataIni || dataFim) {
                    const rawDt = item.criado_em || item.created_at;
                    if (rawDt) {
                        const dt = new Date(rawDt);
                        if (!isNaN(dt.getTime())) {
                            if (dataIni && dt < dataIni) return false;
                            if (dataFim && dt > dataFim) return false;
                        }
                    } else if (item.competencia) {
                        const dtComp = new Date(`${item.competencia}-01T00:00:00`);
                        if (!isNaN(dtComp.getTime())) {
                            if (dataIni && dtComp < new Date(dataIni.getFullYear(), dataIni.getMonth(), 1)) return false;
                            if (dataFim && dtComp > new Date(dataFim.getFullYear(), dataFim.getMonth(), 31)) return false;
                        }
                    }
                }
                if (termoBusca) {
                    const nomeUnid = normalizarTextoRelatorio(mapaUnidades.get(String(item.unidade_id)) || '');
                    const mat = normalizarTextoRelatorio(item.material || '');
                    const resp = normalizarTextoRelatorio(item.responsavel || '');
                    if (!mat.includes(termoBusca) && !nomeUnid.includes(termoBusca) && !resp.includes(termoBusca)) return false;
                }
                return true;
            };

            const entregasFiltradas = (Array.isArray(entregas) ? entregas : []).filter(filtrarEntrega);
            const statusIgnorados = ['pendente', 'recusada', 'cancelada'];
            const pendentes = entregasFiltradas.filter((e) => String(e.status_aprovacao || '').toLowerCase() === 'pendente');
            const aprovadas = entregasFiltradas.filter((e) => !statusIgnorados.includes(String(e.status_aprovacao || '').toLowerCase()));

            atualizarSeloSaidasPendentes();

            const movsFiltradas = movimentacoes.filter((item) => {
                if (dataIni || dataFim) {
                    const rawDt = item.created_at || item.criado_em;
                    if (!rawDt) return false;
                    const dt = new Date(rawDt);
                    if (isNaN(dt.getTime())) return false;
                    if (dataIni && dt < dataIni) return false;
                    if (dataFim && dt > dataFim) return false;
                }
                if (termoBusca) {
                    const det = normalizarTextoRelatorio(item.detalhe || '');
                    const usr = normalizarTextoRelatorio(item.usuario || item.responsavel || '');
                    const tip = normalizarTextoRelatorio(item.tipo || '');
                    if (!det.includes(termoBusca) && !usr.includes(termoBusca) && !tip.includes(termoBusca)) return false;
                }
                return true;
            });

            const resumoPorUnidade = new Map();
            const consumoPorMaterialUnidade = new Map();
            const consumoPorCompetencia = new Map();
            const demandaGlobalPorMaterial = new Map();

            unidades.forEach((u) => {
                const uid = String(u.id);
                if (unidadeFiltroId && uid !== unidadeFiltroId) return;
                resumoPorUnidade.set(uid, {
                    unidadeId: uid,
                    unidadeNome: mapaUnidades.get(uid) || `Unidade #${uid}`,
                    totalPedidos: 0,
                    totalItensEntregues: 0,
                    totalPendente: 0,
                    materiaisDistintos: new Set(),
                    competenciasAtivas: new Set(),
                    ultimaEntrega: null,
                    rankingMateriais: new Map()
                });
            });

            let totalUnidadesEntreguesGeral = 0;

            aprovadas.forEach((e) => {
                const uid = String(e.unidade_id ?? 'sem-unidade');
                const unidNome = mapaUnidades.get(uid) || (uid === 'sem-unidade' ? 'Unidade não informada' : `Unidade #${uid}`);
                const qtd = Number(e.quantidade_entregue ?? e.quantidade ?? 0) || 0;
                const materialNome = String(e.material || 'Material não informado').trim();
                const comp = String(e.competencia || (e.criado_em ? String(e.criado_em).slice(0, 7) : 'Sem data')).trim();
                const dtEntrega = e.criado_em ? new Date(e.criado_em) : null;

                totalUnidadesEntreguesGeral += qtd;

                if (!resumoPorUnidade.has(uid)) {
                    resumoPorUnidade.set(uid, {
                        unidadeId: uid,
                        unidadeNome: unidNome,
                        totalPedidos: 0,
                        totalItensEntregues: 0,
                        totalPendente: 0,
                        materiaisDistintos: new Set(),
                        competenciasAtivas: new Set(),
                        ultimaEntrega: null,
                        rankingMateriais: new Map()
                    });
                }

                const statU = resumoPorUnidade.get(uid);
                statU.totalPedidos += 1;
                statU.totalItensEntregues += qtd;
                statU.materiaisDistintos.add(materialNome.toLowerCase());
                if (comp && comp !== 'Sem data') statU.competenciasAtivas.add(comp);
                if (dtEntrega && !isNaN(dtEntrega.getTime()) && (!statU.ultimaEntrega || dtEntrega > statU.ultimaEntrega)) {
                    statU.ultimaEntrega = dtEntrega;
                }
                statU.rankingMateriais.set(materialNome, (statU.rankingMateriais.get(materialNome) || 0) + qtd);

                const chaveMU = `${uid}||${materialNome.toLowerCase()}`;
                if (!consumoPorMaterialUnidade.has(chaveMU)) {
                    const prodRef = mapaProdutosPorNome.get(normalizarTextoRelatorio(materialNome));
                    consumoPorMaterialUnidade.set(chaveMU, {
                        unidadeNome: unidNome,
                        material: materialNome,
                        unMedida: e.unidade_medida || prodRef?.un_medida || '',
                        qtdTotal: 0,
                        ocorrencias: 0,
                        meses: new Set(),
                        estoqueAtualCentral: prodRef ? Number(prodRef.quantidade ?? 0) : null
                    });
                }
                const itemMU = consumoPorMaterialUnidade.get(chaveMU);
                itemMU.qtdTotal += qtd;
                itemMU.ocorrencias += 1;
                if (comp && comp !== 'Sem data') itemMU.meses.add(comp);

                consumoPorCompetencia.set(comp, (consumoPorCompetencia.get(comp) || 0) + qtd);

                const chaveMatGlobal = normalizarTextoRelatorio(materialNome);
                if (!demandaGlobalPorMaterial.has(chaveMatGlobal)) {
                    const prodRef = mapaProdutosPorNome.get(chaveMatGlobal);
                    demandaGlobalPorMaterial.set(chaveMatGlobal, {
                        material: prodRef?.produto || materialNome,
                        unMedida: prodRef?.un_medida || e.unidade_medida || '',
                        totalSaida: 0,
                        unidadesSolicitantes: new Set(),
                        mesesAtivos: new Set(),
                        estoqueAtual: prodRef ? Number(prodRef.quantidade ?? 0) : 0,
                        estoqueMinimo: prodRef ? Number(prodRef.estoque_minimo ?? 30) : 30
                    });
                }
                const dm = demandaGlobalPorMaterial.get(chaveMatGlobal);
                dm.totalSaida += qtd;
                dm.unidadesSolicitantes.add(unidNome);
                if (comp && comp !== 'Sem data') dm.mesesAtivos.add(comp);
            });

            pendentes.forEach((p) => {
                const uid = String(p.unidade_id ?? 'sem-unidade');
                const qtd = Number(p.quantidade_entregue ?? p.quantidade ?? 0) || 0;
                if (resumoPorUnidade.has(uid)) {
                    resumoPorUnidade.get(uid).totalPendente += qtd;
                }
            });

            const listaRankingUnidades = Array.from(resumoPorUnidade.values())
                .sort((a, b) => b.totalItensEntregues - a.totalItensEntregues);

            const unidadeTop = listaRankingUnidades.find((u) => u.totalItensEntregues > 0) || null;

            const listaMatrizConsumo = Array.from(consumoPorMaterialUnidade.values())
                .sort((a, b) => b.qtdTotal - a.qtdTotal);

            const listaDemandaPrevisao = Array.from(demandaGlobalPorMaterial.values())
                .map((d) => {
                    const qtdMeses = Math.max(1, d.mesesAtivos.size);
                    const mediaMensal = d.totalSaida / qtdMeses;
                    const coberturaMeses = mediaMensal > 0 ? (d.estoqueAtual / mediaMensal) : Infinity;
                    return {
                        ...d,
                        mediaMensal,
                        coberturaMeses
                    };
                })
                .sort((a, b) => b.totalSaida - a.totalSaida);

            const competenciasOrdenadas = Array.from(consumoPorCompetencia.entries())
                .filter(([k]) => k !== 'Sem data')
                .sort((a, b) => a[0].localeCompare(b[0]));

            const maiorConsumoMes = competenciasOrdenadas.reduce((max, [, v]) => Math.max(max, v), 0);

            const opcoesUnidadesHtml = [
                `<option value="">Todas as Unidades (${unidades.length})</option>`,
                ...unidades.map((u) => `<option value="${u.id}" ${String(u.id) === unidadeFiltroId ? 'selected' : ''}>${u.nome || u.unidade || 'Unidade #' + u.id}</option>`)
            ].join('');

            modalRelatorio.innerHTML = `
                <div style="max-width:1240px;margin:0 auto;background:#fff;border-radius:14px;padding:24px;box-shadow:0 20px 45px rgba(0,0,0,0.3);color:#0f172a;font-family:inherit;">
                    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px;border-bottom:1px solid #e2e8f0;padding-bottom:14px;">
                        <div>
                            <h2 style="margin:0;font-size:1.35rem;">Relatório Gerencial & Inteligência de Estoque</h2>
                            <small style="color:#64748b;">Base completa: ${produtos.length} produtos • ${unidades.length} unidades • ${entregas.length} entregas • ${movimentacoes.length} registros de auditoria</small>
                        </div>
                        <div style="display:flex;gap:8px;flex-wrap:wrap;">
                            <button type="button" id="btn-exportar-csv-relatorio" style="padding:8px 14px;border:1px solid #0f766e;border-radius:8px;background:#f0fdfa;color:#0f766e;font-weight:700;cursor:pointer;">Exportar Planilha</button>
                            <button type="button" id="btn-imprimir-relatorio" style="padding:8px 14px;border:1px solid #cbd5e1;border-radius:8px;background:#f8fafc;font-weight:700;cursor:pointer;">Imprimir</button>
                            <button type="button" id="btn-fechar-relatorio" style="padding:8px 14px;border:0;border-radius:8px;background:#ef4444;color:#fff;font-weight:700;cursor:pointer;">Fechar</button>
                        </div>
                    </div>

                    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:16px;border-bottom:2px solid #e2e8f0;padding-bottom:12px;">
                        <button type="button" id="tab-rel-geral" style="padding:9px 18px;border:1px solid #202b3a;border-radius:8px;background:#202b3a;color:#fff;font-weight:700;cursor:pointer;font-size:13px;">
                            Visão Geral & Inventário
                        </button>
                        <button type="button" id="tab-rel-unidades" style="padding:9px 18px;border:1px solid #cbd5e1;border-radius:8px;background:#f8fafc;color:#334155;font-weight:700;cursor:pointer;font-size:13px;">
                            Análise por Unidade, Demanda & Consumo (${listaRankingUnidades.length})
                        </button>
                    </div>

                    <div style="display:flex;gap:10px;flex-wrap:wrap;margin:16px 0;padding:12px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;align-items:end;">
                        <div>
                            <label style="display:block;font-size:12px;font-weight:700;margin-bottom:4px;">Data Início</label>
                            <input type="date" id="rel-data-ini" value="${filtros.dataInicio || ''}" style="padding:7px;border:1px solid #cbd5e1;border-radius:6px;">
                        </div>
                        <div>
                            <label style="display:block;font-size:12px;font-weight:700;margin-bottom:4px;">Data Fim</label>
                            <input type="date" id="rel-data-fim" value="${filtros.dataFim || ''}" style="padding:7px;border:1px solid #cbd5e1;border-radius:6px;">
                        </div>
                        <div style="min-width:210px;">
                            <label style="display:block;font-size:12px;font-weight:700;margin-bottom:4px;">Unidade Destino</label>
                            <select id="rel-unidade-select" style="width:100%;padding:7px;border:1px solid #cbd5e1;border-radius:6px;background:#fff;">
                                ${opcoesUnidadesHtml}
                            </select>
                        </div>
                        <div style="flex:1;min-width:200px;">
                            <label style="display:block;font-size:12px;font-weight:700;margin-bottom:4px;">Buscar Material, Lote ou Responsável</label>
                            <input type="text" id="rel-busca" value="${filtros.busca || ''}" placeholder="Ex: papel, lote 66, CRAS..." style="width:100%;padding:7px;border:1px solid #cbd5e1;border-radius:6px;box-sizing:border-box;">
                        </div>
                        <button type="button" id="btn-filtrar-relatorio" style="padding:8px 16px;border:0;border-radius:8px;background:#202b3a;color:#fff;font-weight:700;cursor:pointer;">Aplicar Filtros</button>
                        <button type="button" id="btn-limpar-filtros-rel" style="padding:8px 12px;border:1px solid #cbd5e1;border-radius:8px;background:#fff;color:#334155;font-weight:600;cursor:pointer;">Limpar</button>
                    </div>

                    <div id="painel-aba-geral">
                        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(175px,1fr));gap:12px;margin-bottom:20px;">
                            <div style="padding:14px;border:1px solid #e2e8f0;border-radius:10px;background:#f8fafc;">
                                <div style="font-size:11px;color:#64748b;font-weight:700;">PRODUTOS CADASTRADOS</div>
                                <div style="font-size:1.5rem;font-weight:800;">${produtosFiltrados.length}</div>
                            </div>
                            <div style="padding:14px;border:1px solid #fecaca;border-radius:10px;background:#fef2f2;">
                                <div style="font-size:11px;color:#b91c1c;font-weight:700;">VENCIDOS</div>
                                <div style="font-size:1.5rem;font-weight:800;color:#b91c1c;">${produtosVencidos.length}</div>
                            </div>
                            <div style="padding:14px;border:1px solid #fde68a;border-radius:10px;background:#fffbeb;">
                                <div style="font-size:11px;color:#b45309;font-weight:700;">A VENCER (30 DIAS)</div>
                                <div style="font-size:1.5rem;font-weight:800;color:#b45309;">${produtosVencer30.length}</div>
                            </div>
                            <div style="padding:14px;border:1px solid #fca5a5;border-radius:10px;background:#fff1f2;">
                                <div style="font-size:11px;color:#be123c;font-weight:700;">ZERADOS (COMPRAR)</div>
                                <div style="font-size:1.5rem;font-weight:800;color:#be123c;">${produtosZerados.length}</div>
                            </div>
                            <div style="padding:14px;border:1px solid #fed7aa;border-radius:10px;background:#fff7ed;">
                                <div style="font-size:11px;color:#c2410c;font-weight:700;">ESTOQUE BAIXO</div>
                                <div style="font-size:1.5rem;font-weight:800;color:#c2410c;">${produtosBaixo.length}</div>
                            </div>
                            <div style="padding:14px;border:1px solid #bfdbfe;border-radius:10px;background:#eff6ff;">
                                <div style="font-size:11px;color:#1d4ed8;font-weight:700;">SAÍDAS PENDENTES</div>
                                <div style="font-size:1.5rem;font-weight:800;color:#1d4ed8;">${pendentes.length}</div>
                            </div>
                        </div>

                        ${pendentes.length ? `
                            <h3 style="margin:18px 0 8px;color:#1d4ed8;">Saídas Pendentes de Confirmação (${pendentes.length})</h3>
                            <div style="overflow-x:auto;margin-bottom:18px;">
                                <table style="width:100%;border-collapse:collapse;font-size:13px;">
                                    <thead>
                                        <tr style="background:#eff6ff;text-align:left;">
                                            <th style="padding:8px;border:1px solid #dbeafe;">Data</th>
                                            <th style="padding:8px;border:1px solid #dbeafe;">Unidade</th>
                                            <th style="padding:8px;border:1px solid #dbeafe;">Material</th>
                                            <th style="padding:8px;border:1px solid #dbeafe;">Qtd</th>
                                            <th style="padding:8px;border:1px solid #dbeafe;">Solicitante</th>
                                            <th style="padding:8px;border:1px solid #dbeafe;">Ação</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        ${pendentes.map((e) => `
                                            <tr>
                                                <td style="padding:8px;border:1px solid #e2e8f0;">${e.criado_em ? new Date(e.criado_em).toLocaleString('pt-BR') : '-'}</td>
                                                <td style="padding:8px;border:1px solid #e2e8f0;">${mapaUnidades.get(String(e.unidade_id)) || e.unidade_id || '-'}</td>
                                                <td style="padding:8px;border:1px solid #e2e8f0;">${e.material || '-'}</td>
                                                <td style="padding:8px;border:1px solid #e2e8f0;font-weight:700;">${e.quantidade_entregue || 0}</td>
                                                <td style="padding:8px;border:1px solid #e2e8f0;">${e.responsavel || '-'}</td>
                                                <td style="padding:8px;border:1px solid #e2e8f0;">
                                                    <button type="button" class="btn-confirmar-saida-pendente" data-id="${e.id}" style="padding:5px 10px;border:0;border-radius:6px;background:#16a34a;color:#fff;font-weight:700;cursor:pointer;">Confirmar</button>
                                                </td>
                                            </tr>
                                        `).join('')}
                                    </tbody>
                                </table>
                            </div>
                        ` : ''}

                        ${(produtosVencidos.length || produtosVencer30.length) ? `
                            <h3 style="margin:18px 0 8px;color:#b91c1c;">Alertas de Validade (${produtosVencidos.length} vencidos / ${produtosVencer30.length} próximos do vencimento)</h3>
                            <div style="overflow-x:auto;max-height:220px;margin-bottom:18px;border:1px solid #fecaca;">
                                <table style="width:100%;border-collapse:collapse;font-size:13px;">
                                    <thead style="position:sticky;top:0;background:#fef2f2;">
                                        <tr style="text-align:left;">
                                            <th style="padding:8px;border-bottom:1px solid #fecaca;">Situação</th>
                                            <th style="padding:8px;border-bottom:1px solid #fecaca;">Produto</th>
                                            <th style="padding:8px;border-bottom:1px solid #fecaca;">Lotes</th>
                                            <th style="padding:8px;border-bottom:1px solid #fecaca;">Validade</th>
                                            <th style="padding:8px;border-bottom:1px solid #fecaca;">Saldo</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        ${[...produtosVencidos.map((p) => ({ ...p, _sit: 'VENCIDO', _cor: '#b91c1c' })), ...produtosVencer30.map((p) => ({ ...p, _sit: 'A VENCER (30d)', _cor: '#b45309' }))].map((p) => `
                                            <tr>
                                                <td style="padding:8px;border-bottom:1px solid #fee2e2;font-weight:700;color:${p._cor};">${p._sit}</td>
                                                <td style="padding:8px;border-bottom:1px solid #fee2e2;">${p.produto || '-'}</td>
                                                <td style="padding:8px;border-bottom:1px solid #fee2e2;">${p._resumoLotes}</td>
                                                <td style="padding:8px;border-bottom:1px solid #fee2e2;font-weight:700;">${p._validadeExibicao}</td>
                                                <td style="padding:8px;border-bottom:1px solid #fee2e2;">${p.quantidade ?? 0} ${p.un_medida || ''}</td>
                                            </tr>
                                        `).join('')}
                                    </tbody>
                                </table>
                            </div>
                        ` : ''}

                        <h3 style="margin:18px 0 8px;">Posição Atual de Estoque e Lotes (${produtosFiltrados.length})</h3>
                        <div style="overflow-x:auto;max-height:300px;margin-bottom:18px;border:1px solid #e2e8f0;">
                            <table style="width:100%;border-collapse:collapse;font-size:13px;">
                                <thead style="position:sticky;top:0;background:#f1f5f9;">
                                    <tr style="text-align:left;">
                                        <th style="padding:8px;border-bottom:1px solid #cbd5e1;">Produto</th>
                                        <th style="padding:8px;border-bottom:1px solid #cbd5e1;">Categoria</th>
                                        <th style="padding:8px;border-bottom:1px solid #cbd5e1;">Localização</th>
                                        <th style="padding:8px;border-bottom:1px solid #cbd5e1;">Lotes Ativos</th>
                                        <th style="padding:8px;border-bottom:1px solid #cbd5e1;">Validade</th>
                                        <th style="padding:8px;border-bottom:1px solid #cbd5e1;">Qtd. Atual</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    ${produtosFiltrados.map((p) => `
                                        <tr>
                                            <td style="padding:8px;border-bottom:1px solid #e2e8f0;font-weight:600;">${p.produto || '-'}</td>
                                            <td style="padding:8px;border-bottom:1px solid #e2e8f0;">${p.categoria || '-'}</td>
                                            <td style="padding:8px;border-bottom:1px solid #e2e8f0;">${p.localizacao || '-'}</td>
                                            <td style="padding:8px;border-bottom:1px solid #e2e8f0;">${p._resumoLotes}</td>
                                            <td style="padding:8px;border-bottom:1px solid #e2e8f0;">${p._validadeExibicao}</td>
                                            <td style="padding:8px;border-bottom:1px solid #e2e8f0;font-weight:700;">${p.quantidade ?? 0} ${p.un_medida || ''}</td>
                                        </tr>
                                    `).join('')}
                                </tbody>
                            </table>
                        </div>

                        <h3 style="margin:18px 0 8px;">Auditoria de Movimentações no Período (${movsFiltradas.length})</h3>
                        <div style="overflow-x:auto;max-height:250px;border:1px solid #e2e8f0;">
                            <table style="width:100%;border-collapse:collapse;font-size:13px;">
                                <thead style="position:sticky;top:0;background:#f1f5f9;">
                                    <tr style="text-align:left;">
                                        <th style="padding:8px;border-bottom:1px solid #cbd5e1;">Data/Hora</th>
                                        <th style="padding:8px;border-bottom:1px solid #cbd5e1;">Tipo</th>
                                        <th style="padding:8px;border-bottom:1px solid #cbd5e1;">Usuário</th>
                                        <th style="padding:8px;border-bottom:1px solid #cbd5e1;">Detalhe</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    ${movsFiltradas.length ? movsFiltradas.map((m) => `
                                        <tr>
                                            <td style="padding:8px;border-bottom:1px solid #e2e8f0;white-space:nowrap;">${m.created_at ? new Date(m.created_at).toLocaleString('pt-BR') : '-'}</td>
                                            <td style="padding:8px;border-bottom:1px solid #e2e8f0;">${m.tipo || '-'}</td>
                                            <td style="padding:8px;border-bottom:1px solid #e2e8f0;">${m.usuario || m.responsavel || '-'}</td>
                                            <td style="padding:8px;border-bottom:1px solid #e2e8f0;">${m.detalhe || '-'}</td>
                                        </tr>
                                    `).join('') : '<tr><td colspan="4" style="padding:12px;text-align:center;">Nenhuma movimentação encontrada.</td></tr>'}
                                </tbody>
                            </table>
                        </div>
                    </div>

                    <div id="painel-aba-unidades" style="display:none;">
                        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px;margin-bottom:20px;">
                            <div style="padding:14px;border:1px solid #cbd5e1;border-radius:10px;background:#f8fafc;">
                                <div style="font-size:11px;color:#64748b;font-weight:700;">UNIDADES ATENDIDAS</div>
                                <div style="font-size:1.5rem;font-weight:800;">${listaRankingUnidades.filter((u) => u.totalItensEntregues > 0).length} <small style="font-size:12px;color:#64748b;font-weight:500;">de ${listaRankingUnidades.length}</small></div>
                            </div>
                            <div style="padding:14px;border:1px solid #bbf7d0;border-radius:10px;background:#f0fdf4;">
                                <div style="font-size:11px;color:#15803d;font-weight:700;">TOTAL DE ITENS DISTRIBUÍDOS</div>
                                <div style="font-size:1.5rem;font-weight:800;color:#15803d;">${totalUnidadesEntreguesGeral}</div>
                            </div>
                            <div style="padding:14px;border:1px solid #ddd6fe;border-radius:10px;background:#f5f3ff;">
                                <div style="font-size:11px;color:#5b21b6;font-weight:700;">UNIDADE COM MAIOR DEMANDA</div>
                                <div style="font-size:1.05rem;font-weight:800;color:#5b21b6;margin-top:4px;">${unidadeTop ? `${unidadeTop.unidadeNome} (${unidadeTop.totalItensEntregues})` : 'Sem entregas no período'}</div>
                            </div>
                            <div style="padding:14px;border:1px solid #bae6fd;border-radius:10px;background:#f0f9ff;">
                                <div style="font-size:11px;color:#0369a1;font-weight:700;">MÉDIA POR ENTREGA</div>
                                <div style="font-size:1.5rem;font-weight:800;color:#0369a1;">${aprovadas.length ? (totalUnidadesEntreguesGeral / aprovadas.length).toFixed(1) : '0.0'}</div>
                            </div>
                        </div>

                        ${competenciasOrdenadas.length ? `
                            <h3 style="margin:18px 0 8px;">Evolução Mensal de Consumo (Competência)</h3>
                            <div style="padding:14px;border:1px solid #e2e8f0;border-radius:10px;background:#f8fafc;margin-bottom:20px;display:grid;gap:8px;">
                                ${competenciasOrdenadas.map(([comp, totalComp]) => {
                                    const pct = maiorConsumoMes > 0 ? Math.max(4, Math.round((totalComp / maiorConsumoMes) * 100)) : 0;
                                    return `
                                        <div style="display:grid;grid-template-columns:90px 1fr 70px;align-items:center;gap:10px;font-size:13px;">
                                            <strong>${comp}</strong>
                                            <div style="background:#e2e8f0;border-radius:6px;height:14px;overflow:hidden;">
                                                <div style="background:#202b3a;height:100%;width:${pct}%;"></div>
                                            </div>
                                            <span style="text-align:right;font-weight:700;">${totalComp} un.</span>
                                        </div>
                                    `;
                                }).join('')}
                            </div>
                        ` : ''}

                        <h3 style="margin:18px 0 8px;">Ranking de Consumo e Demanda por Unidade (${listaRankingUnidades.length})</h3>
                        <div style="overflow-x:auto;max-height:320px;margin-bottom:20px;border:1px solid #e2e8f0;">
                            <table style="width:100%;border-collapse:collapse;font-size:13px;">
                                <thead style="position:sticky;top:0;background:#f1f5f9;">
                                    <tr style="text-align:left;">
                                        <th style="padding:8px;border-bottom:1px solid #cbd5e1;">Pos.</th>
                                        <th style="padding:8px;border-bottom:1px solid #cbd5e1;">Unidade</th>
                                        <th style="padding:8px;border-bottom:1px solid #cbd5e1;">Pedidos</th>
                                        <th style="padding:8px;border-bottom:1px solid #cbd5e1;">Itens Consumidos</th>
                                        <th style="padding:8px;border-bottom:1px solid #cbd5e1;">% Participação</th>
                                        <th style="padding:8px;border-bottom:1px solid #cbd5e1;">Média Mensal</th>
                                        <th style="padding:8px;border-bottom:1px solid #cbd5e1;">Item Mais Solicitado</th>
                                        <th style="padding:8px;border-bottom:1px solid #cbd5e1;">Último Atendimento</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    ${listaRankingUnidades.map((u, idx) => {
                                        const pctPart = totalUnidadesEntreguesGeral > 0 ? ((u.totalItensEntregues / totalUnidadesEntreguesGeral) * 100).toFixed(1) : '0.0';
                                        const mesesU = Math.max(1, u.competenciasAtivas.size);
                                        const mediaMensalU = (u.totalItensEntregues / mesesU).toFixed(1);
                                        const topItemU = Array.from(u.rankingMateriais.entries()).sort((a, b) => b[1] - a[1])[0];
                                        return `
                                            <tr>
                                                <td style="padding:8px;border-bottom:1px solid #e2e8f0;font-weight:700;">#${idx + 1}</td>
                                                <td style="padding:8px;border-bottom:1px solid #e2e8f0;font-weight:700;">${u.unidadeNome}</td>
                                                <td style="padding:8px;border-bottom:1px solid #e2e8f0;">${u.totalPedidos}</td>
                                                <td style="padding:8px;border-bottom:1px solid #e2e8f0;font-weight:800;color:#0f766e;">${u.totalItensEntregues}</td>
                                                <td style="padding:8px;border-bottom:1px solid #e2e8f0;">${pctPart}%</td>
                                                <td style="padding:8px;border-bottom:1px solid #e2e8f0;">${mediaMensalU} / mês</td>
                                                <td style="padding:8px;border-bottom:1px solid #e2e8f0;">${topItemU ? `${topItemU[0]} (${topItemU[1]})` : '-'}</td>
                                                <td style="padding:8px;border-bottom:1px solid #e2e8f0;">${u.ultimaEntrega ? u.ultimaEntrega.toLocaleDateString('pt-BR') : '-'}</td>
                                            </tr>
                                        `;
                                    }).join('')}
                                </tbody>
                            </table>
                        </div>

                        <h3 style="margin:18px 0 8px;">Análise de Demanda & Cobertura de Estoque (Previsão de Compra)</h3>
                        <div style="overflow-x:auto;max-height:300px;margin-bottom:20px;border:1px solid #e2e8f0;">
                            <table style="width:100%;border-collapse:collapse;font-size:13px;">
                                <thead style="position:sticky;top:0;background:#f1f5f9;">
                                    <tr style="text-align:left;">
                                        <th style="padding:8px;border-bottom:1px solid #cbd5e1;">Material</th>
                                        <th style="padding:8px;border-bottom:1px solid #cbd5e1;">Total Saídas</th>
                                        <th style="padding:8px;border-bottom:1px solid #cbd5e1;">Unidades Solicitantes</th>
                                        <th style="padding:8px;border-bottom:1px solid #cbd5e1;">Demanda Média/Mês</th>
                                        <th style="padding:8px;border-bottom:1px solid #cbd5e1;">Saldo Central</th>
                                        <th style="padding:8px;border-bottom:1px solid #cbd5e1;">Cobertura Estimada</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    ${listaDemandaPrevisao.length ? listaDemandaPrevisao.map((d) => {
                                        let textoCobertura = 'Sem consumo';
                                        let corCobertura = '#64748b';
                                        if (d.mediaMensal > 0) {
                                            if (d.estoqueAtual <= 0) {
                                                textoCobertura = 'ZERADO (Reposição imediata)';
                                                corCobertura = '#b91c1c';
                                            } else if (d.coberturaMeses < 1) {
                                                textoCobertura = `${Math.max(1, Math.round(d.coberturaMeses * 30))} dias (Crítico)`;
                                                corCobertura = '#b91c1c';
                                            } else if (d.coberturaMeses < 2) {
                                                textoCobertura = `${d.coberturaMeses.toFixed(1)} meses (Atenção)`;
                                                corCobertura = '#b45309';
                                            } else {
                                                textoCobertura = `${d.coberturaMeses.toFixed(1)} meses (Confortável)`;
                                                corCobertura = '#15803d';
                                            }
                                        }
                                        return `
                                            <tr>
                                                <td style="padding:8px;border-bottom:1px solid #e2e8f0;font-weight:600;">${d.material}</td>
                                                <td style="padding:8px;border-bottom:1px solid #e2e8f0;font-weight:700;">${d.totalSaida} ${d.unMedida}</td>
                                                <td style="padding:8px;border-bottom:1px solid #e2e8f0;">${d.unidadesSolicitantes.size} unidade(s)</td>
                                                <td style="padding:8px;border-bottom:1px solid #e2e8f0;">${d.mediaMensal.toFixed(1)} / mês</td>
                                                <td style="padding:8px;border-bottom:1px solid #e2e8f0;font-weight:700;">${d.estoqueAtual}</td>
                                                <td style="padding:8px;border-bottom:1px solid #e2e8f0;font-weight:700;color:${corCobertura};">${textoCobertura}</td>
                                            </tr>
                                        `;
                                    }).join('') : '<tr><td colspan="6" style="padding:12px;text-align:center;">Sem dados de consumo no período selecionado.</td></tr>'}
                                </tbody>
                            </table>
                        </div>

                        <h3 style="margin:18px 0 8px;">Detalhamento de Consumo: Unidade × Material (${listaMatrizConsumo.length})</h3>
                        <div style="overflow-x:auto;max-height:320px;border:1px solid #e2e8f0;">
                            <table style="width:100%;border-collapse:collapse;font-size:13px;">
                                <thead style="position:sticky;top:0;background:#f1f5f9;">
                                    <tr style="text-align:left;">
                                        <th style="padding:8px;border-bottom:1px solid #cbd5e1;">Unidade</th>
                                        <th style="padding:8px;border-bottom:1px solid #cbd5e1;">Material</th>
                                        <th style="padding:8px;border-bottom:1px solid #cbd5e1;">Qtd. Total Recebida</th>
                                        <th style="padding:8px;border-bottom:1px solid #cbd5e1;">Nº de Pedidos</th>
                                        <th style="padding:8px;border-bottom:1px solid #cbd5e1;">Média por Pedido</th>
                                        <th style="padding:8px;border-bottom:1px solid #cbd5e1;">Média Mensal</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    ${listaMatrizConsumo.length ? listaMatrizConsumo.map((m) => `
                                        <tr>
                                            <td style="padding:8px;border-bottom:1px solid #e2e8f0;font-weight:600;">${m.unidadeNome}</td>
                                            <td style="padding:8px;border-bottom:1px solid #e2e8f0;">${m.material}</td>
                                            <td style="padding:8px;border-bottom:1px solid #e2e8f0;font-weight:700;">${m.qtdTotal} ${m.unMedida}</td>
                                            <td style="padding:8px;border-bottom:1px solid #e2e8f0;">${m.ocorrencias}</td>
                                            <td style="padding:8px;border-bottom:1px solid #e2e8f0;">${(m.qtdTotal / Math.max(1, m.ocorrencias)).toFixed(1)}</td>
                                            <td style="padding:8px;border-bottom:1px solid #e2e8f0;">${(m.qtdTotal / Math.max(1, m.meses.size)).toFixed(1)} / mês</td>
                                        </tr>
                                    `).join('') : '<tr><td colspan="6" style="padding:12px;text-align:center;">Nenhum consumo encontrado para os filtros aplicados.</td></tr>'}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </div>
            `;

            const obterFiltrosTela = () => ({
                dataInicio: document.getElementById('rel-data-ini')?.value || '',
                dataFim: document.getElementById('rel-data-fim')?.value || '',
                unidadeId: document.getElementById('rel-unidade-select')?.value || '',
                busca: document.getElementById('rel-busca')?.value || '',
                aba: abaAtivaRelatorio
            });

            document.getElementById('tab-rel-geral')?.addEventListener('click', () => aplicarTrocaAba('geral'));
            document.getElementById('tab-rel-unidades')?.addEventListener('click', () => aplicarTrocaAba('unidades'));

            document.getElementById('btn-fechar-relatorio')?.addEventListener('click', () => {
                modalRelatorio.style.display = 'none';
            });
            document.getElementById('btn-imprimir-relatorio')?.addEventListener('click', () => window.print());

            document.getElementById('btn-filtrar-relatorio')?.addEventListener('click', () => {
                abrirRelatorio(obterFiltrosTela());
            });
            document.getElementById('btn-limpar-filtros-rel')?.addEventListener('click', () => {
                abrirRelatorio({ aba: abaAtivaRelatorio });
            });

            document.getElementById('btn-exportar-csv-relatorio')?.addEventListener('click', () => {
                const esc = (v) => String(v ?? '')
                    .replace(/&/g, '&amp;')
                    .replace(/</g, '&lt;')
                    .replace(/>/g, '&gt;')
                    .replace(/"/g, '&quot;');

                const emitidoEm = new Date().toLocaleString('pt-BR');
                const estiloBase = `
                    <style>
                        table { border-collapse: collapse; font-family: Calibri, Arial, sans-serif; font-size: 11pt; }
                        .titulo { background: #0f172a; color: #ffffff; font-size: 15pt; font-weight: bold; padding: 10px; }
                        .sub { background: #f1f5f9; color: #334155; font-size: 10pt; padding: 6px 10px; }
                        .kpi-lbl { background: #e2e8f0; color: #0f172a; font-weight: bold; border: 1px solid #cbd5e1; padding: 6px; }
                        .kpi-val { background: #ffffff; font-weight: bold; font-size: 12pt; border: 1px solid #cbd5e1; padding: 6px; text-align: center; }
                        th { background: #1e293b; color: #ffffff; font-weight: bold; border: 1px solid #0f172a; padding: 8px; text-align: left; }
                        td { border: 1px solid #cbd5e1; padding: 6px 8px; vertical-align: middle; }
                        tr:nth-child(even) td { background: #f8fafc; }
                        .num { text-align: right; mso-number-format: "0"; }
                        .txt { mso-number-format: "\\@"; }
                        .st-ok { background: #dcfce7; color: #166534; font-weight: bold; text-align: center; }
                        .st-baixo { background: #fef3c7; color: #92400e; font-weight: bold; text-align: center; }
                        .st-zero { background: #fee2e2; color: #991b1b; font-weight: bold; text-align: center; }
                    </style>
                `;

                let htmlPlanilha = '';
                let nomeArquivo = 'relatorio-estoque.xls';

                if (abaAtivaRelatorio === 'unidades') {
                    nomeArquivo = `analise-consumo-unidades-${new Date().toISOString().slice(0, 10)}.xls`;
                    const linhasUnid = listaMatrizConsumo.map((m) => {
                        const mediaPed = (m.qtdTotal / Math.max(1, m.ocorrencias)).toFixed(1);
                        const mediaMes = (m.qtdTotal / Math.max(1, m.meses.size)).toFixed(1);
                        return `
                            <tr>
                                <td class="txt">${esc(m.unidadeNome)}</td>
                                <td class="txt">${esc(m.material)}</td>
                                <td class="num">${Number(m.qtdTotal) || 0}</td>
                                <td class="txt">${esc(m.unMedida || 'UN')}</td>
                                <td class="num">${Number(m.ocorrencias) || 0}</td>
                                <td class="num">${esc(mediaPed)}</td>
                                <td class="num">${esc(mediaMes)}</td>
                            </tr>
                        `;
                    }).join('');

                    htmlPlanilha = `
                        <table>
                            <tr><td colspan="7" class="titulo">SMAS — ANÁLISE DE CONSUMO POR UNIDADE</td></tr>
                            <tr><td colspan="7" class="sub">Emitido em: ${esc(emitidoEm)} | Registros: ${listaMatrizConsumo.length}</td></tr>
                            <tr><td colspan="7"></td></tr>
                            <thead>
                                <tr>
                                    <th>Unidade</th>
                                    <th>Material</th>
                                    <th>Qtd. Total Recebida</th>
                                    <th>Unidade Medida</th>
                                    <th>Nº de Pedidos</th>
                                    <th>Média por Pedido</th>
                                    <th>Média Mensal</th>
                                </tr>
                            </thead>
                            <tbody>${linhasUnid}</tbody>
                        </table>
                    `;
                } else {
                    nomeArquivo = `inventario-geral-estoque-${new Date().toISOString().slice(0, 10)}.xls`;
                    const linhasProd = produtosFiltrados.map((p) => {
                        const qtd = Number(p.quantidade ?? 0);
                        const min = Number(p.estoque_minimo ?? 30) || 30;
                        let statusTxt = 'Normal';
                        let statusCls = 'st-ok';
                        if (qtd <= 0) {
                            statusTxt = 'Zerado';
                            statusCls = 'st-zero';
                        } else if (qtd <= min) {
                            statusTxt = 'Estoque Baixo';
                            statusCls = 'st-baixo';
                        }

                        return `
                            <tr>
                                <td class="txt">${esc(p.produto || '-')}</td>
                                <td class="txt">${esc(p.categoria || '-')}</td>
                                <td class="txt">${esc(p.localizacao || '-')}</td>
                                <td class="txt">${esc(p._resumoLotes || '-')}</td>
                                <td class="txt">${esc(p._validadeExibicao || '-')}</td>
                                <td class="num">${qtd}</td>
                                <td class="txt">${esc(p.un_medida || 'UN')}</td>
                                <td class="${statusCls}">${statusTxt}</td>
                            </tr>
                        `;
                    }).join('');

                    htmlPlanilha = `
                        <table>
                            <tr><td colspan="8" class="titulo">SMAS — INVENTÁRIO GERAL DE ESTOQUE</td></tr>
                            <tr><td colspan="8" class="sub">Emitido em: ${esc(emitidoEm)} | Total filtrado: ${produtosFiltrados.length}</td></tr>
                            <tr>
                                <td class="kpi-lbl">Produtos</td><td class="kpi-val">${produtosFiltrados.length}</td>
                                <td class="kpi-lbl">Vencidos</td><td class="kpi-val">${produtosVencidos.length}</td>
                                <td class="kpi-lbl">Estoque Baixo</td><td class="kpi-val">${produtosBaixo.length}</td>
                                <td class="kpi-lbl">Zerados</td><td class="kpi-val">${produtosZerados.length}</td>
                            </tr>
                            <tr><td colspan="8"></td></tr>
                            <thead>
                                <tr>
                                    <th>Produto</th>
                                    <th>Categoria</th>
                                    <th>Localização</th>
                                    <th>Lotes Ativos</th>
                                    <th>Validade</th>
                                    <th>Qtd. Atual</th>
                                    <th>Unidade Medida</th>
                                    <th>Status</th>
                                </tr>
                            </thead>
                            <tbody>${linhasProd}</tbody>
                        </table>
                    `;
                }

                const conteudo = `
                    <html xmlns:o="urn:schemas-microsoft-com:office:office"
                          xmlns:x="urn:schemas-microsoft-com:office:excel"
                          xmlns="http://www.w3.org/TR/REC-html40">
                    <head><meta charset="utf-8">${estiloBase}</head>
                    <body>${htmlPlanilha}</body>
                    </html>
                `;

                const blob = new Blob(['\uFEFF' + conteudo], { type: 'application/vnd.ms-excel;charset=utf-8;' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = nomeArquivo;
                a.click();
                URL.revokeObjectURL(url);
            });

            aplicarTrocaAba(abaAtivaRelatorio);
            ativarBotoesConfirmarSaidaPendente(modalRelatorio, obterFiltrosTela());
        } catch (err) {
            console.error('Erro ao abrir relatório:', err);
            modalRelatorio.innerHTML = `
                <div style="max-width:600px;margin:40px auto;background:#fff;border-radius:12px;padding:24px;">
                    <h3 style="margin-top:0;color:#b91c1c;">Erro ao carregar relatório</h3>
                    <p>${err.message || 'Falha ao consultar dados no Supabase.'}</p>
                    <button type="button" onclick="document.getElementById('modal-relatorio-estoque').style.display='none'" style="padding:8px 14px;border:0;border-radius:8px;background:#202b3a;color:#fff;cursor:pointer;">Fechar</button>
                </div>
            `;
        }
    }

    document.addEventListener('click', (e) => {
        const alvo = e.target.closest('button, a');
        if (!alvo) return;
        const id = alvo.id || '';
        const texto = normalizarTextoRelatorio(alvo.textContent || '');
        if (id === 'btn-relatorios' || id === 'btn-relatorio' || id === 'mostrarRelatorio' || texto.includes('mostrar relatorio')) {
            e.preventDefault();
            abrirRelatorio();
        }
    });

    atualizarSeloSaidasPendentes();
    setInterval(atualizarSeloSaidasPendentes, 60000);

    window.abrirRelatorioEstoque = abrirRelatorio;
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', iniciarRelatoriosEstoque);
} else {
    iniciarRelatoriosEstoque();
}

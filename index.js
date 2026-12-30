(function inicializarIndexEstoque() {
    let timerRefreshToken = null;
    const LIMITE_ESTOQUE_BAIXO_PADRAO = 30;

    function obterHeadersEstoque() {
        const token = localStorage.getItem('tokenEstoque') || localStorage.getItem('refreshTokenEstoque') || SUPABASE_KEY;
        return {
            apikey: SUPABASE_KEY,
            Authorization: `Bearer ${token}`
        };
    }

    function escaparHtmlIndex(valor) {
        return String(valor ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function formatarDataLocalIso(valor) {
        if (!valor) return '';
        const dt = new Date(valor);
        if (Number.isNaN(dt.getTime())) return String(valor).slice(0, 10);
        const ano = dt.getFullYear();
        const mes = String(dt.getMonth() + 1).padStart(2, '0');
        const dia = String(dt.getDate()).padStart(2, '0');
        return `${ano}-${mes}-${dia}`;
    }

    function parseDataLocalCard(valor) {
        if (!valor || /indeterminado/i.test(String(valor))) return null;
        if (typeof parseDataValidadeRelatorio === 'function') {
            const dt = parseDataValidadeRelatorio(valor);
            if (dt && !Number.isNaN(dt.getTime())) {
                dt.setHours(0, 0, 0, 0);
                return dt;
            }
        }
        const s = String(valor).trim();
        let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
        if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
        m = s.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
        if (m) return new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
        return null;
    }

    async function buscarPaginadoSupabaseCard(endpoint, headers) {
        const hdrs = headers || obterHeadersEstoque();
        if (typeof fetchTodasPaginasSupabase === 'function') {
            const res = await fetchTodasPaginasSupabase(`${SUPABASE_URL}/rest/v1/${endpoint}`, hdrs);
            if (Array.isArray(res) && res.length > 0) return res;
        }
        const itens = [];
        const tamanho = 1000;
        let offset = 0;
        while (true) {
            const sep = endpoint.includes('?') ? '&' : '?';
            const resp = await fetch(`${SUPABASE_URL}/rest/v1/${endpoint}${sep}limit=${tamanho}&offset=${offset}`, {
                headers: { ...hdrs, Prefer: 'count=exact' }
            });
            if (!resp.ok) break;
            const lote = await resp.json();
            if (!Array.isArray(lote) || !lote.length) break;
            itens.push(...lote);
            if (lote.length < tamanho) break;
            offset += tamanho;
        }
        return itens;
    }

    function calculaStatus(quantidade, estoqueMinimo = LIMITE_ESTOQUE_BAIXO_PADRAO) {
        const qtd = Number(quantidade) || 0;
        const min = Number.isFinite(Number(estoqueMinimo)) && Number(estoqueMinimo) > 0
            ? Number(estoqueMinimo)
            : LIMITE_ESTOQUE_BAIXO_PADRAO;
        if (qtd <= 0) return 'Sem Estoque';
        if (qtd <= min) return 'Estoque Baixo';
        return 'Normal';
    }

    function sincronizaEstatus() {
        const inputQtd = document.getElementById('quantidade');
        const inputMin = document.getElementById('estoque-minimo') || document.getElementById('estoque_minimo');
        const alvoStatus = typeof inputStatus !== 'undefined' && inputStatus
            ? inputStatus
            : document.getElementById('status');

        if (!inputQtd || !alvoStatus) return;
        const qtd = Number(inputQtd.value) || 0;
        const min = inputMin ? (Number(inputMin.value) || LIMITE_ESTOQUE_BAIXO_PADRAO) : LIMITE_ESTOQUE_BAIXO_PADRAO;
        const novoStatus = calculaStatus(qtd, min);

        if (alvoStatus.tagName === 'SELECT') {
            const existeOpcao = Array.from(alvoStatus.options).some(
                (opt) => opt.value === novoStatus || opt.textContent.trim() === novoStatus
            );
            if (existeOpcao) alvoStatus.value = novoStatus;
        } else {
            alvoStatus.value = novoStatus;
        }
    }

    function gerarComprovanteSaida(dados = {}) {
        const janela = window.open('', '_blank', 'width=820,height=680');
        if (!janela) return;

        const id = escaparHtmlIndex(dados.id ?? dados.protocolo ?? '-');
        const unidadeNome = escaparHtmlIndex(
            dados.unidade_nome || dados.unidadeNome || dados.unidade || dados.destino || '-'
        );
        const responsavel = escaparHtmlIndex(
            dados.responsavel || dados.usuario || dados.solicitante ||
            (typeof obterNomeUsuarioAtual === 'function' ? obterNomeUsuarioAtual() : 'Sistema')
        );
        const obs = escaparHtmlIndex(dados.observacao || dados.obs || dados.detalhe || '');
        const emitido = escaparHtmlIndex(new Date().toLocaleString('pt-BR'));

        const itens = Array.isArray(dados.itens) && dados.itens.length
            ? dados.itens
            : [{
                produto: dados.produto_nome || dados.material || dados.produto || '-',
                quantidade: dados.quantidade ?? dados.quantidade_entregue ?? 0,
                unidade: dados.unidade_medida || dados.un_medida || 'UN',
                lote: dados.numero_lote || dados.lote || '-'
            }];

        const linhas = itens.map((it, i) => `
            <tr>
                <td>${i + 1}</td>
                <td>${escaparHtmlIndex(it.produto || it.produto_nome || it.material || '-')}</td>
                <td>${escaparHtmlIndex(it.lote || it.numero_lote || '-')}</td>
                <td style="text-align:right;">${escaparHtmlIndex(it.quantidade ?? 0)} ${escaparHtmlIndex(it.unidade || 'UN')}</td>
            </tr>
        `).join('');

        janela.document.write(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Comprovante #${id}</title>
        <style>
            body{font-family:Arial,sans-serif;margin:24px;color:#0f172a}
            .topo{display:flex;justify-content:space-between;border-bottom:2px solid #0f172a;padding-bottom:10px;margin-bottom:14px}
            .grid{display:grid;grid-template-columns:1fr 1fr;gap:6px 18px;font-size:13px;margin-bottom:14px}
            table{width:100%;border-collapse:collapse;font-size:13px}
            th,td{border:1px solid #cbd5e1;padding:7px 8px} th{background:#f1f5f9;text-align:left}
            .assin{display:grid;grid-template-columns:1fr 1fr;gap:32px;margin-top:42px;text-align:center;font-size:12px}
            .linha{border-top:1px solid #334155;padding-top:6px}
            @media print{.no-print{display:none}}
        </style></head><body>
            <div class="topo"><div><strong>COMPROVANTE DE SAÍDA</strong><br><small>SMAS / Controle de Estoque</small></div><div><strong>#${id}</strong><br><small>${emitido}</small></div></div>
            <div class="grid"><div><b>Unidade:</b> ${unidadeNome}</div><div><b>Responsável:</b> ${responsavel}</div>${obs ? `<div style="grid-column:1/-1"><b>Obs:</b> ${obs}</div>` : ''}</div>
            <table><thead><tr><th>#</th><th>Material</th><th>Lote</th><th style="text-align:right;">Qtd</th></tr></thead><tbody>${linhas}</tbody></table>
            <div class="assin"><div class="linha">Entrega (Almoxarifado)</div><div class="linha">Recebimento (Unidade)</div></div>
            <div class="no-print" style="margin-top:18px;"><button onclick="window.print()">Imprimir</button></div>
        </body></html>`);
        janela.document.close();
    }

    async function imprimirHistoricoAlteracoes(filtros = {}) {
        const headers = obterHeadersEstoque();

        let registros = [];
        try {
            const resp = await fetch(
                `${SUPABASE_URL}/rest/v1/movimentacoes_estoque?select=*&order=id.desc&limit=500`,
                { headers }
            );
            if (resp.ok) {
                const dados = await resp.json();
                registros = Array.isArray(dados) ? dados : [];
            }
        } catch (e) {
            console.error('Erro ao buscar histórico para impressão:', e);
        }

        const de = filtros.de || '';
        const ate = filtros.ate || '';

        const filtrados = registros.filter((reg) => {
            const diaIso = formatarDataLocalIso(reg.created_at || reg.data_hora);
            if (de && diaIso && diaIso < de) return false;
            if (ate && diaIso && diaIso > ate) return false;
            return true;
        });

        const avisoLimite = registros.length >= 500
            ? '<p style="font-size:12px;color:#555;"><em>Exibindo até os 500 registros mais recentes para impressão.</em></p>'
            : '';

        const linhas = filtrados.map((reg) => {
            const dataStr = escaparHtmlIndex(formatarDataLocalIso(reg.created_at || reg.data_hora) || '-');
            const tipo = escaparHtmlIndex(reg.tipo || reg.acao || '-');
            const produto = escaparHtmlIndex(reg.produto_nome || reg.detalhe || '-');
            const qtd = escaparHtmlIndex(`${Number(reg.quantidade) || 0} ${reg.unidade || 'UN'}`);
            const respNome = escaparHtmlIndex(reg.responsavel || reg.usuario || 'Não identificado');
            return `<tr><td>${dataStr}</td><td>${tipo}</td><td>${produto}</td><td>${qtd}</td><td>${respNome}</td></tr>`;
        }).join('');

        const janela = window.open('', '_blank', 'width=900,height=650');
        if (!janela) return;

        janela.document.write(`
            <!doctype html>
            <html lang="pt-BR">
            <head>
                <meta charset="utf-8">
                <title>Histórico de Alterações</title>
                <style>
                    body { font-family: Arial, sans-serif; padding: 20px; }
                    table { width: 100%; border-collapse: collapse; }
                    th, td { border: 1px solid #ccc; padding: 8px; text-align: left; }
                </style>
            </head>
            <body>
                <h2>Histórico de Movimentações e Alterações</h2>
                ${avisoLimite}
                <table>
                    <thead>
                        <tr><th>Data</th><th>Tipo</th><th>Produto / Detalhe</th><th>Quantidade</th><th>Responsável</th></tr>
                    </thead>
                    <tbody>${linhas || '<tr><td colspan="5">Sem registros no período.</td></tr>'}</tbody>
                </table>
                <script>window.print();<\/script>
            </body>
            </html>
        `);
        janela.document.close();
    }

    async function atualizarTotaisMesCards() {
        const cardEntradas = document.getElementById('total-entradas-mes') || document.querySelector('.total-entradas-mes');
        const cardSaidas = document.getElementById('total-saidas-mes') || document.querySelector('.total-saidas-mes');
        if (!cardEntradas && !cardSaidas) return;

        const agora = new Date();
        const ano = agora.getFullYear();
        const mes = String(agora.getMonth() + 1).padStart(2, '0');
        const chaveMes = `${ano}-${mes}`;
        const inicioMesLocal = `${chaveMes}-01T00:00:00`;
        const proxAno = agora.getMonth() === 11 ? ano + 1 : ano;
        const proxMes = String(((agora.getMonth() + 1) % 12) + 1).padStart(2, '0');
        const fimMesLocal = `${proxAno}-${proxMes}-01T00:00:00`;

        const headers = obterHeadersEstoque();
        const statusIgnorados = ['pendente', 'recusada', 'recusado', 'cancelada', 'cancelado'];

        const noMesAtual = (item) => {
            const raw = item?.created_at ?? item?.data_entrega ?? item?.data_hora ?? item?.data ?? '';
            if (!raw) return true;
            const iso = formatarDataLocalIso(raw);
            return iso ? iso.startsWith(chaveMes) : String(raw).startsWith(chaveMes);
        };

        try {
            const [respMovs, respEntregas] = await Promise.all([
                fetch(
                    `${SUPABASE_URL}/rest/v1/movimentacoes_estoque?select=tipo,quantidade,created_at&created_at=gte.${encodeURIComponent(inicioMesLocal)}&created_at=lt.${encodeURIComponent(fimMesLocal)}`,
                    { headers }
                ),
                fetch(`${SUPABASE_URL}/rest/v1/entregas_unidade?select=*`, { headers })
            ]);

            let entradasMovs = 0;
            let saidasMovs = 0;
            if (respMovs.ok) {
                const listaMovs = await respMovs.json();
                if (Array.isArray(listaMovs)) {
                    for (const item of listaMovs) {
                        const tipo = String(item.tipo || '').toUpperCase();
                        const qtd = Number(item.quantidade) || 0;
                        if (tipo.includes('ENTRADA')) entradasMovs += qtd;
                        if (tipo.includes('SAÍDA') || tipo.includes('SAIDA')) saidasMovs += qtd;
                    }
                }
            }

            let saidasEntregas = 0;
            if (respEntregas.ok) {
                const listaEntregas = await respEntregas.json();
                if (Array.isArray(listaEntregas)) {
                    for (const ent of listaEntregas) {
                        if (!noMesAtual(ent)) continue;
                        const st = String(ent.status ?? ent.status_aprovacao ?? '').trim().toLowerCase();
                        if (statusIgnorados.includes(st)) continue;
                        saidasEntregas += Number(ent.quantidade) || 0;
                    }
                }
            }

            const totalEntradas = entradasMovs;
            const totalSaidas = saidasEntregas > 0 ? saidasEntregas : saidasMovs;

            window.totalEntradasMes = totalEntradas;
            window.totalSaidasMes = totalSaidas;

            if (cardEntradas) cardEntradas.textContent = String(totalEntradas);
            if (cardSaidas) cardSaidas.textContent = String(totalSaidas);
        } catch (e) {
            console.error('Erro ao atualizar totais do mês:', e);
        }
    }

    async function atualizarCardsEstoqueBanco() {
        const headers = obterHeadersEstoque();

        try {
            const [produtos, lotes] = await Promise.all([
                buscarPaginadoSupabaseCard('produtos?select=id,quantidade,validade&order=id.asc', headers).catch(() => []),
                buscarPaginadoSupabaseCard('lotes_produto?select=produto_id,validade,quantidade_atual&quantidade_atual=gt.0', headers).catch(() => [])
            ]);

            const lista = Array.isArray(produtos) ? produtos : [];
            const mapaLotes = new Map();
            for (const l of (Array.isArray(lotes) ? lotes : [])) {
                const k = String(l.produto_id ?? '').trim();
                if (!k) continue;
                (mapaLotes.get(k) || mapaLotes.set(k, []).get(k)).push(l);
            }

            const hoje = new Date();
            hoje.setHours(0, 0, 0, 0);

            let estoqueBaixo = 0;
            let vencidos = 0;

            for (const p of lista) {
                const lp = mapaLotes.get(String(p.id ?? '').trim()) || [];
                const qtdLotes = lp.reduce((s, l) => s + (Number(l.quantidade_atual) || 0), 0);
                const qtdProd = Number(p.quantidade) || 0;
                const qtd = lp.length ? qtdLotes : qtdProd;

                const minCol = Number(p.estoque_minimo);
                const min = Number.isFinite(minCol) && minCol > 0 ? minCol : LIMITE_ESTOQUE_BAIXO_PADRAO;

                if (qtd > 0 && qtd <= min) estoqueBaixo++;

                const datas = [p.validade, ...lp.map(l => l.validade)]
                    .map(parseDataLocalCard)
                    .filter(Boolean);
                if (datas.some(d => d < hoje)) vencidos++;
            }

            const setCard = (id, v) => {
                const el = document.getElementById(id) || document.querySelector(`.${id}`);
                if (el) el.textContent = String(v);
            };
            setCard('total-produtos', lista.length);
            setCard('estoque-baixo', estoqueBaixo);
            setCard('total-vencidos', vencidos);
        } catch (e) {
            console.error('Erro ao atualizar cards do banco:', e);
        }
    }

    function conectarCardsAoSupabase() {
        const registroOriginal = typeof window.registrarHistoricoEstoque === 'function'
            ? window.registrarHistoricoEstoque
            : (typeof registrarHistoricoEstoque === 'function' ? registrarHistoricoEstoque : null);

        window.registrarHistoricoEstoque = async function (tipoOuDados, produtoNome, quantidade, unidade, detalhe) {
            const ok = typeof registroOriginal === 'function'
                ? await registroOriginal(tipoOuDados, produtoNome, quantidade, unidade, detalhe)
                : false;

            if (ok) {
                await atualizarTotaisMesCards();
                await atualizarCardsEstoqueBanco();
                if (typeof window.atualizarBadgeSaidasPendentes === 'function') {
                    await window.atualizarBadgeSaidasPendentes();
                }
            }
            return ok;
        };

        registrarHistoricoEstoque = window.registrarHistoricoEstoque;
    }

    function anexarBotoesRelatorio() {
        const areas = document.querySelectorAll('.relatorio-acoes-topo, .acoes-relatorio, .cabecalho-acoes');
        areas.forEach((area) => {
            if (!area || area.dataset.btnRelatorioAnexado === '1') return;
            area.dataset.btnRelatorioAnexado = '1';

            if (!area.querySelector('#btn-abrir-relatorio-estoque')) {
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.id = 'btn-abrir-relatorio-estoque';
                btn.innerHTML = 'Relatório / Aprovações <span class="badge-saidas-pendentes" style="display:none;">0</span>';
                btn.addEventListener('click', () => {
                    if (typeof window.abrirModalRelatorioEstoque === 'function') {
                        window.abrirModalRelatorioEstoque();
                    }
                });
                area.appendChild(btn);
            }
        });

        const btnFecharLegado = document.getElementById('btn-fechar-relatorio');
        if (btnFecharLegado && btnFecharLegado.dataset.bindFechar !== '1') {
            btnFecharLegado.dataset.bindFechar = '1';
            btnFecharLegado.addEventListener('click', () => {
                if (typeof window.fecharModalRelatorioEstoque === 'function') {
                    window.fecharModalRelatorioEstoque();
                }
            });
        }
    }

    function iniciarObservadorRelatorio() {
        anexarBotoesRelatorio();
        if (!document.body) return;

        let agendado = false;
        const observer = new MutationObserver(() => {
            if (agendado) return;
            agendado = true;
            requestAnimationFrame(() => {
                agendado = false;
                anexarBotoesRelatorio();
            });
        });

        observer.observe(document.body, { childList: true, subtree: true });

        window.addEventListener('beforeunload', () => {
            observer.disconnect();
            if (timerRefreshToken) clearInterval(timerRefreshToken);
        }, { once: true });
    }

    function renovarTokenEstoqueSilencioso() {
        timerRefreshToken = setInterval(() => {}, 30 * 60 * 1000);
    }

    function encerrarSessaoEstoque() {
        try {
            Object.keys(localStorage).forEach((chave) => {
                if (/token|auth|supabase|estoque|usuario|sessao|session|sb-/i.test(chave)) {
                    localStorage.removeItem(chave);
                }
            });
        } catch (_) {}
        try {
            sessionStorage.clear();
        } catch (_) {}
        window.location.replace('login.html');
    }

    function configurarBotaoSair() {
        const seletores = [
            '#sair-program',
            '.cabecalho-sair',
            '#btn-sair',
            '#btnSair',
            '#sair',
            '#logout',
            '[data-acao="sair"]',
            '[data-logout]',
            '.btn-sair',
            'header a:last-of-type',
            'header button:last-of-type',
            '.header a:last-of-type',
            '.header button:last-of-type'
        ].join(', ');

        const ligarNoElemento = (el) => {
            if (!el || el.dataset.bindSair === '1') return;
            el.dataset.bindSair = '1';
            if (el.tagName === 'A') {
                el.style.cursor = 'pointer';
                if (!el.getAttribute('href')) el.setAttribute('role', 'button');
            }
            el.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                encerrarSessaoEstoque();
            });
        };

        document.querySelectorAll(seletores).forEach(ligarNoElemento);

        if (document.documentElement.dataset.bindSairGlobal === '1') return;
        document.documentElement.dataset.bindSairGlobal = '1';

        document.addEventListener('click', (e) => {
            const alvo = e.target.closest(seletores);
            if (!alvo) return;
            e.preventDefault();
            e.stopPropagation();
            encerrarSessaoEstoque();
        }, true);
    }

    configurarBotaoSair();

    document.addEventListener('DOMContentLoaded', async () => {
        configurarBotaoSair();

        if (typeof pegarNomeDoUsuario === 'function') pegarNomeDoUsuario();

        const listaBotoes = window.botoesCadastro || (typeof botoescadastro !== 'undefined' ? botoescadastro : null);
        if (listaBotoes && typeof movimentarBotao === 'function') {
            movimentarBotao(listaBotoes);
        }

        if (typeof secaoCadastro !== 'undefined' && secaoCadastro && typeof btnCadastrar !== 'undefined' && btnCadastrar) {
            if (typeof abrirFormulario === 'function') abrirFormulario(secaoCadastro, btnCadastrar);
            if (typeof btnFecharForm !== 'undefined' && btnFecharForm && typeof fecharFormulario === 'function') {
                fecharFormulario(secaoCadastro, btnFecharForm);
            }
        }

        if (typeof iniciarAcoesEditarExcluir === 'function') {
            window.acoesEditarExcluir = iniciarAcoesEditarExcluir();
            acoesEditarExcluir = window.acoesEditarExcluir;
        }

        if (typeof iniciarMovimentacaoEstoque === 'function') {
            iniciarMovimentacaoEstoque();
        }

        const inputQtd = document.getElementById('quantidade');
        const inputMin = document.getElementById('estoque-minimo') || document.getElementById('estoque_minimo');
        if (inputQtd) inputQtd.addEventListener('input', sincronizaEstatus);
        if (inputMin) inputMin.addEventListener('input', sincronizaEstatus);
        sincronizaEstatus();

        conectarCardsAoSupabase();
        iniciarObservadorRelatorio();
        renovarTokenEstoqueSilencioso();

        if (typeof buscarProdutos === 'function') await buscarProdutos(true);
        if (typeof renderizarHistoricoEstoque === 'function') await renderizarHistoricoEstoque();
        await atualizarTotaisMesCards();
        await atualizarCardsEstoqueBanco();
        if (typeof window.atualizarBadgeSaidasPendentes === 'function') {
            await window.atualizarBadgeSaidasPendentes();
        }
    });

    window.gerarComprovanteSaida = gerarComprovanteSaida;
    window.imprimirHistoricoAlteracoes = imprimirHistoricoAlteracoes;
    window.atualizarTotaisMesCards = atualizarTotaisMesCards;
    window.atualizarCardsEstoqueBanco = atualizarCardsEstoqueBanco;
    window.calculaStatus = calculaStatus;
    window.encerrarSessaoEstoque = encerrarSessaoEstoque;
})();
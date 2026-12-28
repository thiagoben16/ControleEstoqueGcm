const APROVADORES_SAIDA_RELATORIO = new Set([
    'thiago.bernardes@londrina.pr.gov.br',
    'thaisa.melo@londrina.pr.gov.br',
    'thiago.bernardes@machsoft.com.br',
    'thaisa.bernardes@machsoft.com.br',
    'thiagobernardes3147@gmail.com'
]);

function obterTokenValidoRelatorios() {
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

function obterHeadersRelatorios(extra = {}) {
    const tokenValido = obterTokenValidoRelatorios();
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

function ehUsuarioAprovadorRelatorio() {
    if (typeof ehUsuarioAprovador === 'function') {
        return ehUsuarioAprovador();
    }

    const emailStorage = (localStorage.getItem('usuarioEmail') || '').trim().toLowerCase();
    if (emailStorage && APROVADORES_SAIDA_RELATORIO.has(emailStorage)) {
        return true;
    }

    const tokenValido = obterTokenValidoRelatorios();
    if (tokenValido) {
        try {
            const base64 = tokenValido.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
            const payload = JSON.parse(atob(base64));
            const emailJwt = String(payload.email || '').trim().toLowerCase();
            if (emailJwt && APROVADORES_SAIDA_RELATORIO.has(emailJwt)) {
                return true;
            }
        } catch (e) {}
    }

    const nomeStorage = (localStorage.getItem('usuarioNome') || '').trim().toLowerCase();
    return nomeStorage === 'thiago bernardes' || nomeStorage === 'thaisa melo';
}

function escaparHtmlRelatorio(valor) {
    return String(valor ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function escaparCsv(valor) {
    const texto = String(valor ?? '').replace(/"/g, '""');
    return `"${texto}"`;
}

function formatarDataRelatorio(valor) {
    if (!valor) return '-';
    const s = String(valor).trim();
    const isoData = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (isoData) {
        return `${isoData[3]}/${isoData[2]}/${isoData[1]}`;
    }
    const dt = new Date(s);
    if (Number.isNaN(dt.getTime())) return s;
    return dt.toLocaleDateString('pt-BR');
}

function formatarDataHoraRelatorio(valor) {
    if (!valor) return '-';
    const dt = new Date(valor);
    if (Number.isNaN(dt.getTime())) return String(valor);
    return dt.toLocaleString('pt-BR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
    });
}

async function atualizarSeloSaidasPendentes() {
    try {
        if (typeof SUPABASE_URL === 'undefined' || typeof SUPABASE_KEY === 'undefined') return 0;

        const resp = await fetch(
            `${SUPABASE_URL}/rest/v1/entregas_unidade?select=id&status_aprovacao=eq.pendente`,
            {
                method: 'GET',
                headers: obterHeadersRelatorios()
            }
        );

        if (!resp.ok) return 0;

        const pendentes = await resp.json();
        const total = Array.isArray(pendentes) ? pendentes.length : 0;

        const selo = document.getElementById('badge-saidas-pendentes')
            || document.getElementById('selo-pendentes')
            || document.querySelector('.badge-pendentes');

        if (selo) {
            selo.textContent = String(total);
            selo.style.display = total > 0 ? 'inline-flex' : 'none';
        }

        const botoesRelatorio = [
            document.getElementById('btn-relatorio'),
            document.getElementById('btn-mostrar-relatorio'),
            document.getElementById('btn-abrir-relatorio'),
            document.querySelector('[data-action="relatorio"]'),
            document.querySelector('[data-acao="relatorio"]'),
            ...Array.from(document.querySelectorAll('button')).filter(b => {
                const txt = (b.textContent || '').toLowerCase();
                return txt.includes('relatório') || txt.includes('relatorio');
            })
        ].filter(Boolean);

        Array.from(new Set(botoesRelatorio)).forEach(btn => {
            btn.style.position = 'relative';
            let badge = btn.querySelector('.badge-saidas-pendentes');
            if (total > 0) {
                if (!badge) {
                    badge = document.createElement('span');
                    badge.className = 'badge-saidas-pendentes';
                    badge.style.cssText = [
                        'position:absolute',
                        'top:-8px',
                        'right:-8px',
                        'background:#dc2626',
                        'color:#ffffff',
                        'font-size:11px',
                        'font-weight:700',
                        'min-width:20px',
                        'height:20px',
                        'padding:0 5px',
                        'border-radius:999px',
                        'display:inline-flex',
                        'align-items:center',
                        'justify-content:center',
                        'box-shadow:0 2px 6px rgba(0,0,0,0.25)'
                    ].join(';');
                    btn.appendChild(badge);
                }
                badge.textContent = String(total);
                badge.title = `${total} saída(s) pendente(s) de aprovação`;
            } else if (badge) {
                badge.remove();
            }
        });

        return total;
    } catch (e) {
        console.warn('Não foi possível atualizar selo de saídas pendentes:', e);
        return 0;
    }
}

async function carregarDadosCompletosRelatorio(competenciaFiltro = '') {
    const headers = obterHeadersRelatorios();

    const urlEntregas = competenciaFiltro
        ? `${SUPABASE_URL}/rest/v1/entregas_unidade?select=*&competencia=eq.${encodeURIComponent(competenciaFiltro)}&order=id.desc`
        : `${SUPABASE_URL}/rest/v1/entregas_unidade?select=*&order=id.desc&limit=500`;

    const [respProdutos, respLotes, respMovs, respEntregas, respUnidades] = await Promise.all([
        fetch(`${SUPABASE_URL}/rest/v1/produtos?select=*&order=produto.asc`, { headers }),
        fetch(`${SUPABASE_URL}/rest/v1/lotes_produto?select=*&order=validade.asc.nullslast,id.asc`, { headers }),
        fetch(`${SUPABASE_URL}/rest/v1/movimentacoes_estoque?select=*&order=created_at.desc&limit=500`, { headers }),
        fetch(urlEntregas, { headers }),
        fetch(`${SUPABASE_URL}/rest/v1/unidades?select=*`, { headers }).catch(() => ({ ok: false }))
    ]);

    const produtos = respProdutos.ok ? await respProdutos.json() : [];
    const lotes = respLotes.ok ? await respLotes.json() : [];
    const movimentacoes = respMovs.ok ? await respMovs.json() : [];
    const entregas = respEntregas.ok ? await respEntregas.json() : [];
    const unidades = respUnidades && respUnidades.ok ? await respUnidades.json() : [];

    const mapaUnidades = new Map();
    if (Array.isArray(unidades)) {
        for (const u of unidades) {
            if (u.id !== undefined && u.id !== null) {
                mapaUnidades.set(String(u.id), u.nome || u.unidade || `Unidade #${u.id}`);
            }
        }
    }

    const lotesPorProduto = new Map();
    if (Array.isArray(lotes)) {
        for (const l of lotes) {
            const qtd = Number(l.quantidade_atual) || 0;
            if (qtd <= 0) continue;
            const pid = String(l.produto_id ?? '');
            if (!pid) continue;
            if (!lotesPorProduto.has(pid)) lotesPorProduto.set(pid, []);
            lotesPorProduto.get(pid).push(l);
        }
    }

    const produtosConsolidados = (Array.isArray(produtos) ? produtos : []).map(prod => {
        const listaLotes = lotesPorProduto.get(String(prod.id)) || [];
        const saldoLotes = listaLotes.reduce((acc, item) => acc + (Number(item.quantidade_atual) || 0), 0);
        const qtdReal = listaLotes.length > 0 ? saldoLotes : (Number(prod.quantidade) || 0);
        const lotePrincipal = listaLotes[0] || null;

        return {
            ...prod,
            produto: prod.produto ?? prod.nome ?? '-',
            un_medida: prod.un_medida ?? prod.unidade ?? 'UN',
            quantidade_real: qtdReal,
            lote_exibicao: (lotePrincipal && lotePrincipal.numero_lote) || prod.numero_lote || '-',
            validade_exibicao: (lotePrincipal && lotePrincipal.validade) || prod.validade || null
        };
    });

    return {
        produtos: produtosConsolidados,
        lotes: Array.isArray(lotes) ? lotes : [],
        movimentacoes: Array.isArray(movimentacoes) ? movimentacoes : [],
        entregas: Array.isArray(entregas) ? entregas : [],
        mapaUnidades
    };
}

async function processarAprovacaoSaidaRelatorio(entregaId, acao) {
    if (!ehUsuarioAprovadorRelatorio()) {
        alert('Você não tem permissão para aprovar ou recusar saídas.');
        return;
    }

    if (acao === 'aprovar' && typeof confirmarSaidaPendente === 'function') {
        await confirmarSaidaPendente(entregaId);
        await atualizarSeloSaidasPendentes();
        if (typeof buscarProdutos === 'function') await buscarProdutos(true);
        if (typeof renderizarHistoricoEstoque === 'function') await renderizarHistoricoEstoque();
        if (typeof atualizarTotaisMesCards === 'function') await atualizarTotaisMesCards();
        await abrirModalRelatorioEstoque();
        return;
    }

    const headers = obterHeadersRelatorios({
        'Content-Type': 'application/json',
        Prefer: 'return=representation'
    });

    const respBusca = await fetch(
        `${SUPABASE_URL}/rest/v1/entregas_unidade?select=*&id=eq.${encodeURIComponent(String(entregaId))}`,
        { method: 'GET', headers: obterHeadersRelatorios() }
    );

    if (!respBusca.ok) {
        alert('Não foi possível localizar a saída pendente.');
        return;
    }

    const lista = await respBusca.json();
    const entrega = Array.isArray(lista) ? lista[0] : null;
    if (!entrega) {
        alert('Registro de saída não encontrado.');
        return;
    }

    if (String(entrega.status_aprovacao || '').toLowerCase() !== 'pendente') {
        alert('Esta saída já foi processada anteriormente.');
        await abrirModalRelatorioEstoque();
        return;
    }

    const aprovadorNome = typeof obterNomeUsuarioAtual === 'function'
        ? obterNomeUsuarioAtual()
        : (localStorage.getItem('usuarioNome') || 'Aprovador');

    if (acao === 'recusar') {
        const motivo = prompt('Motivo da recusa (opcional):') || 'Recusado pelo aprovador';
        let respRecusa = await fetch(
            `${SUPABASE_URL}/rest/v1/entregas_unidade?id=eq.${encodeURIComponent(String(entregaId))}`,
            {
                method: 'PATCH',
                headers,
                body: JSON.stringify({
                    status_aprovacao: 'recusado',
                    aprovado_por: aprovadorNome,
                    data_aprovacao: new Date().toISOString(),
                    observacao_aprovacao: motivo
                })
            }
        );

        if (!respRecusa.ok) {
            respRecusa = await fetch(
                `${SUPABASE_URL}/rest/v1/entregas_unidade?id=eq.${encodeURIComponent(String(entregaId))}`,
                {
                    method: 'PATCH',
                    headers,
                    body: JSON.stringify({
                        status_aprovacao: 'recusado'
                    })
                }
            );
        }

        if (!respRecusa.ok) {
            alert('Erro ao recusar a saída no banco de dados.');
            return;
        }

        if (typeof registrarHistoricoEstoque === 'function') {
            await registrarHistoricoEstoque({
                tipo: 'SAÍDA RECUSADA',
                produto_nome: entrega.material || entrega.produto_nome || 'Material',
                quantidade: Number(entrega.quantidade_entregue ?? entrega.quantidade) || 0,
                unidade: entrega.unidade_medida || entrega.un_medida || 'UN',
                detalhe: `Motivo: ${motivo}`
            });
        }

        await atualizarSeloSaidasPendentes();
        if (typeof renderizarHistoricoEstoque === 'function') await renderizarHistoricoEstoque();
        await abrirModalRelatorioEstoque();
        return;
    }

    const qtdSolicitada = Number(entrega.quantidade_entregue ?? entrega.quantidade) || 0;
    const nomeMaterial = String(entrega.material || entrega.produto_nome || '').trim();

    const respProd = await fetch(
        `${SUPABASE_URL}/rest/v1/produtos?select=*&produto=eq.${encodeURIComponent(nomeMaterial)}&limit=1`,
        { method: 'GET', headers: obterHeadersRelatorios() }
    );
    const prods = respProd.ok ? await respProd.json() : [];
    const produto = Array.isArray(prods) ? prods[0] : null;

    if (!produto) {
        alert(`Produto "${nomeMaterial}" não encontrado no cadastro.`);
        return;
    }

    const respLotes = await fetch(
        `${SUPABASE_URL}/rest/v1/lotes_produto?select=*&produto_id=eq.${encodeURIComponent(String(produto.id))}&quantidade_atual=gt.0&order=validade.asc.nullslast,id.asc`,
        { method: 'GET', headers: obterHeadersRelatorios() }
    );
    const lotesAtivos = respLotes.ok ? await respLotes.json() : [];
    const saldoDisponivel = Array.isArray(lotesAtivos) && lotesAtivos.length > 0
        ? lotesAtivos.reduce((acc, l) => acc + (Number(l.quantidade_atual) || 0), 0)
        : (Number(produto.quantidade) || 0);

    if (qtdSolicitada > saldoDisponivel) {
        alert(`Saldo insuficiente para aprovar "${nomeMaterial}". Disponível: ${saldoDisponivel}, Solicitado: ${qtdSolicitada}.`);
        return;
    }

    let restante = qtdSolicitada;
    const lotesOrdenados = [...lotesAtivos];

    if (entrega.lote_id) {
        lotesOrdenados.sort((a, b) => (String(a.id) === String(entrega.lote_id) ? -1 : String(b.id) === String(entrega.lote_id) ? 1 : 0));
    } else if (entrega.numero_lote || entrega.lote) {
        const alvoLote = String(entrega.numero_lote || entrega.lote).trim();
        lotesOrdenados.sort((a, b) => (String(a.numero_lote || '').trim() === alvoLote ? -1 : String(b.numero_lote || '').trim() === alvoLote ? 1 : 0));
    }

    for (const lote of lotesOrdenados) {
        if (restante <= 0) break;
        const saldoLote = Number(lote.quantidade_atual) || 0;
        const abate = Math.min(saldoLote, restante);
        const novoSaldo = Math.max(0, saldoLote - abate);
        restante -= abate;

        await fetch(
            `${SUPABASE_URL}/rest/v1/lotes_produto?id=eq.${encodeURIComponent(String(lote.id))}`,
            {
                method: 'PATCH',
                headers,
                body: JSON.stringify({ quantidade_atual: novoSaldo })
            }
        );
    }

    if (typeof sincronizarProdutoComLotes === 'function') {
        await sincronizarProdutoComLotes(produto.id, { quantidade: Math.max(0, saldoDisponivel - qtdSolicitada) });
    } else {
        await fetch(
            `${SUPABASE_URL}/rest/v1/produtos?id=eq.${encodeURIComponent(String(produto.id))}`,
            {
                method: 'PATCH',
                headers,
                body: JSON.stringify({ quantidade: Math.max(0, saldoDisponivel - qtdSolicitada) })
            }
        );
    }

    let respAprova = await fetch(
        `${SUPABASE_URL}/rest/v1/entregas_unidade?id=eq.${encodeURIComponent(String(entregaId))}`,
        {
            method: 'PATCH',
            headers,
            body: JSON.stringify({
                status_aprovacao: 'aprovado',
                aprovado_por: aprovadorNome,
                data_aprovacao: new Date().toISOString()
            })
        }
    );

    if (!respAprova.ok) {
        await fetch(
            `${SUPABASE_URL}/rest/v1/entregas_unidade?id=eq.${encodeURIComponent(String(entregaId))}`,
            {
                method: 'PATCH',
                headers,
                body: JSON.stringify({
                    status_aprovacao: 'aprovado'
                })
            }
        );
    }

    if (typeof registrarHistoricoEstoque === 'function') {
        await registrarHistoricoEstoque({
            tipo: 'SAÍDA APROVADA',
            produto_id: produto.id,
            produto_nome: nomeMaterial,
            quantidade: qtdSolicitada,
            unidade: produto.un_medida ?? produto.unidade ?? 'UN',
            detalhe: `Lote: ${entrega.numero_lote || 'FIFO'} | Aprovado por: ${aprovadorNome}`
        });
    }

    await atualizarSeloSaidasPendentes();
    if (typeof buscarProdutos === 'function') await buscarProdutos(true);
    if (typeof renderizarHistoricoEstoque === 'function') await renderizarHistoricoEstoque();
    if (typeof atualizarTotaisMesCards === 'function') await atualizarTotaisMesCards();
    await abrirModalRelatorioEstoque();
}

function exportarRelatorioCSV(dados, competencia) {
    const linhas = [
        ['ID', 'Produto', 'Patrimônio', 'Categoria', 'Localização', 'Quantidade Atual', 'Unidade', 'Estoque Mínimo', 'Lote Principal', 'Validade']
    ];

    dados.produtos.forEach(p => {
        linhas.push([
            p.id ?? '',
            p.produto ?? '',
            p.patrimonio ?? '',
            p.categoria ?? '',
            p.localizacao ?? '',
            p.quantidade_real ?? 0,
            p.un_medida ?? 'UN',
            p.estoque_minimo ?? 0,
            p.lote_exibicao ?? '',
            formatarDataRelatorio(p.validade_exibicao)
        ]);
    });

    const csv = linhas
        .map(cols => cols.map(escaparCsv).join(';'))
        .join('\r\n');

    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `relatorio-estoque-${competencia || new Date().toISOString().slice(0, 7)}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
}

async function abrirModalRelatorioEstoque() {
    let modal = document.getElementById('modal-relatorio-estoque');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'modal-relatorio-estoque';
        modal.style.cssText = [
            'position:fixed',
            'inset:0',
            'background:rgba(15,23,42,0.7)',
            'z-index:1200',
            'display:flex',
            'align-items:center',
            'justify-content:center',
            'padding:16px'
        ].join(';');
        document.body.appendChild(modal);
    }

    const hoje = new Date();
    const competenciaAtual = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}`;
    const inputCompExistente = modal.querySelector('#filtro-competencia-relatorio');
    const competenciaSelecionada = inputCompExistente ? inputCompExistente.value : competenciaAtual;

    modal.style.display = 'flex';
    modal.innerHTML = `
        <div style="background:#fff;width:100%;max-width:1100px;max-height:90vh;overflow-y:auto;border-radius:14px;padding:24px;box-shadow:0 20px 50px rgba(0,0,0,0.3);">
            <p style="margin:0;color:#475569;font-weight:600;">Carregando dados atualizados do banco...</p>
        </div>
    `;

    try {
        const dados = await carregarDadosCompletosRelatorio(competenciaSelecionada);
        const podeAprovar = ehUsuarioAprovadorRelatorio();

        const pendentes = dados.entregas.filter(e => String(e.status_aprovacao || '').toLowerCase() === 'pendente');
        const aprovadas = dados.entregas.filter(e => {
            const st = String(e.status_aprovacao || '').toLowerCase();
            return st === 'aprovado' || st === 'aprovada';
        });

        const totalItens = dados.produtos.length;
        const estoqueBaixo = dados.produtos.filter(p => p.quantidade_real <= (Number(p.estoque_minimo) || 0)).length;
        const vencidos = dados.produtos.filter(p => {
            if (!p.validade_exibicao) return false;
            const dt = new Date(`${String(p.validade_exibicao).slice(0, 10)}T23:59:59`);
            return !Number.isNaN(dt.getTime()) && dt < new Date();
        }).length;

        const totalSaidasCompetencia = aprovadas.reduce((acc, e) => acc + (Number(e.quantidade_entregue ?? e.quantidade) || 0), 0);

        const linhasPendentes = pendentes.map(e => {
            const unidadeTexto = e.unidade_destino
                || (e.unidade_id !== undefined && e.unidade_id !== null ? dados.mapaUnidades.get(String(e.unidade_id)) : '')
                || e.unidade
                || '-';

            return `
                <tr>
                    <td style="padding:8px;border-bottom:1px solid #e2e8f0;">${escaparHtmlRelatorio(formatarDataHoraRelatorio(e.created_at || e.data_entrega))}</td>
                    <td style="padding:8px;border-bottom:1px solid #e2e8f0;"><strong>${escaparHtmlRelatorio(e.material || e.produto_nome || '-')}</strong></td>
                    <td style="padding:8px;border-bottom:1px solid #e2e8f0;">${escaparHtmlRelatorio(e.numero_lote || e.lote || 'Automático (FIFO)')}</td>
                    <td style="padding:8px;border-bottom:1px solid #e2e8f0;">${escaparHtmlRelatorio(e.quantidade_entregue ?? e.quantidade ?? 0)}</td>
                    <td style="padding:8px;border-bottom:1px solid #e2e8f0;">${escaparHtmlRelatorio(unidadeTexto)}</td>
                    <td style="padding:8px;border-bottom:1px solid #e2e8f0;">${escaparHtmlRelatorio(e.responsavel_entrega || e.solicitante || e.responsavel || '-')}</td>
                    ${podeAprovar ? `
                    <td style="padding:8px;border-bottom:1px solid #e2e8f0;white-space:nowrap;">
                        <button type="button" data-aprovar-saida="${escaparHtmlRelatorio(e.id)}" style="background:#16a34a;color:#fff;border:none;padding:6px 10px;border-radius:6px;cursor:pointer;font-weight:600;margin-right:4px;">Aprovar</button>
                        <button type="button" data-recusar-saida="${escaparHtmlRelatorio(e.id)}" style="background:#dc2626;color:#fff;border:none;padding:6px 10px;border-radius:6px;cursor:pointer;font-weight:600;">Recusar</button>
                    </td>` : ''}
                </tr>
            `;
        }).join('');

        const linhasEstoque = dados.produtos.map(p => `
            <tr>
                <td style="padding:8px;border-bottom:1px solid #e2e8f0;">${escaparHtmlRelatorio(p.id)}</td>
                <td style="padding:8px;border-bottom:1px solid #e2e8f0;"><strong>${escaparHtmlRelatorio(p.produto)}</strong></td>
                <td style="padding:8px;border-bottom:1px solid #e2e8f0;">${escaparHtmlRelatorio(p.categoria || '-')}</td>
                <td style="padding:8px;border-bottom:1px solid #e2e8f0;">${escaparHtmlRelatorio(p.lote_exibicao)}</td>
                <td style="padding:8px;border-bottom:1px solid #e2e8f0;">${escaparHtmlRelatorio(formatarDataRelatorio(p.validade_exibicao))}</td>
                <td style="padding:8px;border-bottom:1px solid #e2e8f0;"><strong>${escaparHtmlRelatorio(p.quantidade_real)}</strong> ${escaparHtmlRelatorio(p.un_medida)}</td>
                <td style="padding:8px;border-bottom:1px solid #e2e8f0;">${escaparHtmlRelatorio(p.estoque_minimo ?? 0)}</td>
            </tr>
        `).join('');

        modal.innerHTML = `
            <div style="background:#fff;width:100%;max-width:1100px;max-height:90vh;overflow-y:auto;border-radius:14px;padding:24px;box-shadow:0 20px 50px rgba(0,0,0,0.3);">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;border-bottom:1px solid #e2e8f0;padding-bottom:14px;margin-bottom:18px;">
                    <div>
                        <h2 style="margin:0;font-size:20px;color:#0f172a;">Relatório Gerencial de Estoque</h2>
                        <p style="margin:4px 0 0;font-size:13px;color:#64748b;">Dados consolidados diretamente do banco de dados</p>
                    </div>
                    <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
                        <label style="font-size:13px;color:#334155;font-weight:600;">Competência:
                            <input type="month" id="filtro-competencia-relatorio" value="${escaparHtmlRelatorio(competenciaSelecionada)}" style="margin-left:6px;padding:6px 10px;border:1px solid #cbd5e1;border-radius:8px;">
                        </label>
                        <button type="button" id="btn-exportar-csv-relatorio" style="background:#0284c7;color:#fff;border:none;padding:8px 14px;border-radius:8px;cursor:pointer;font-weight:600;">Exportar CSV</button>
                        <button type="button" id="btn-fechar-relatorio-estoque" style="background:#e2e8f0;color:#0f172a;border:none;padding:8px 14px;border-radius:8px;cursor:pointer;font-weight:600;">Fechar</button>
                    </div>
                </div>

                <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:12px;margin-bottom:20px;">
                    <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:12px;">
                        <div style="font-size:12px;color:#64748b;">Total de Produtos</div>
                        <div style="font-size:22px;font-weight:700;color:#0f172a;">${totalItens}</div>
                    </div>
                    <div style="background:#fffbeb;border:1px solid #fde68a;border-radius:10px;padding:12px;">
                        <div style="font-size:12px;color:#92400e;">Estoque Baixo</div>
                        <div style="font-size:22px;font-weight:700;color:#b45309;">${estoqueBaixo}</div>
                    </div>
                    <div style="background:#fef2f2;border:1px solid #fecaca;border-radius:10px;padding:12px;">
                        <div style="font-size:12px;color:#991b1b;">Vencidos</div>
                        <div style="font-size:22px;font-weight:700;color:#dc2626;">${vencidos}</div>
                    </div>
                    <div style="background:#f0fdf4;border:1px solid #bbf7d0;border-radius:10px;padding:12px;">
                        <div style="font-size:12px;color:#166534;">Saídas Aprovadas (${escaparHtmlRelatorio(competenciaSelecionada)})</div>
                        <div style="font-size:22px;font-weight:700;color:#15803d;">${totalSaidasCompetencia}</div>
                    </div>
                </div>

                <div style="margin-bottom:24px;">
                    <h3 style="margin:0 0 10px;font-size:16px;color:#0f172a;">Saídas Pendentes de Aprovação (${pendentes.length})</h3>
                    ${pendentes.length === 0
                        ? '<p style="color:#64748b;font-size:14px;">Nenhuma saída pendente no momento.</p>'
                        : `<div style="overflow-x:auto;">
                            <table style="width:100%;border-collapse:collapse;font-size:13px;text-align:left;">
                                <thead>
                                    <tr style="background:#f1f5f9;color:#334155;">
                                        <th style="padding:8px;">Data</th>
                                        <th style="padding:8px;">Material</th>
                                        <th style="padding:8px;">Lote</th>
                                        <th style="padding:8px;">Qtd.</th>
                                        <th style="padding:8px;">Unidade Destino</th>
                                        <th style="padding:8px;">Solicitante</th>
                                        ${podeAprovar ? '<th style="padding:8px;">Ações</th>' : ''}
                                    </tr>
                                </thead>
                                <tbody>${linhasPendentes}</tbody>
                            </table>
                        </div>`
                    }
                </div>

                <div>
                    <h3 style="margin:0 0 10px;font-size:16px;color:#0f172a;">Posição Atual do Estoque (${dados.produtos.length})</h3>
                    <div style="overflow-x:auto;">
                        <table style="width:100%;border-collapse:collapse;font-size:13px;text-align:left;">
                            <thead>
                                <tr style="background:#f1f5f9;color:#334155;">
                                    <th style="padding:8px;">ID</th>
                                    <th style="padding:8px;">Produto</th>
                                    <th style="padding:8px;">Categoria</th>
                                    <th style="padding:8px;">Lote</th>
                                    <th style="padding:8px;">Validade</th>
                                    <th style="padding:8px;">Qtd. Real</th>
                                    <th style="padding:8px;">Mínimo</th>
                                </tr>
                            </thead>
                            <tbody>${linhasEstoque}</tbody>
                        </table>
                    </div>
                </div>
            </div>
        `;

        modal.querySelector('#btn-fechar-relatorio-estoque')?.addEventListener('click', () => {
            modal.style.display = 'none';
        });

        modal.querySelector('#filtro-competencia-relatorio')?.addEventListener('change', () => {
            abrirModalRelatorioEstoque();
        });

        modal.querySelector('#btn-exportar-csv-relatorio')?.addEventListener('click', () => {
            exportarRelatorioCSV(dados, competenciaSelecionada);
        });

        modal.querySelectorAll('[data-aprovar-saida]').forEach(btn => {
            btn.addEventListener('click', () => {
                processarAprovacaoSaidaRelatorio(btn.getAttribute('data-aprovar-saida'), 'aprovar');
            });
        });

        modal.querySelectorAll('[data-recusar-saida]').forEach(btn => {
            btn.addEventListener('click', () => {
                processarAprovacaoSaidaRelatorio(btn.getAttribute('data-recusar-saida'), 'recusar');
            });
        });
    } catch (erro) {
        console.error('Erro ao abrir relatório:', erro);
        modal.innerHTML = `
            <div style="background:#fff;padding:24px;border-radius:12px;max-width:480px;">
                <p style="color:#dc2626;font-weight:600;">Erro ao carregar o relatório do banco de dados.</p>
                <button type="button" onclick="document.getElementById('modal-relatorio-estoque').style.display='none'" style="margin-top:12px;padding:8px 14px;border:none;border-radius:8px;background:#e2e8f0;cursor:pointer;">Fechar</button>
            </div>
        `;
    }
}

function iniciarRelatorioEstoque() {
    const botoes = [
        document.getElementById('btn-relatorio'),
        document.getElementById('btn-mostrar-relatorio'),
        document.getElementById('btn-abrir-relatorio'),
        document.querySelector('[data-action="relatorio"]'),
        document.querySelector('[data-acao="relatorio"]'),
        ...Array.from(document.querySelectorAll('button')).filter(b => {
            const txt = (b.textContent || '').toLowerCase();
            return txt.includes('relatório') || txt.includes('relatorio');
        })
    ].filter(Boolean);

    Array.from(new Set(botoes)).forEach(btn => {
        if (btn.dataset.relatorioAnexado === '1') return;
        btn.dataset.relatorioAnexado = '1';
        btn.addEventListener('click', (e) => {
            e.preventDefault();
            abrirModalRelatorioEstoque();
        });
    });

    atualizarSeloSaidasPendentes();
}

window.iniciarRelatorioEstoque = iniciarRelatorioEstoque;
window.abrirModalRelatorioEstoque = abrirModalRelatorioEstoque;
window.atualizarSeloSaidasPendentes = atualizarSeloSaidasPendentes;

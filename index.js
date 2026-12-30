// index.js - correções aplicadas para cards do dashboard e tokenEstoque

function headersEstoque() {
    const token = localStorage.getItem('tokenEstoque') || SUPABASE_KEY;
    return {
        apikey: SUPABASE_KEY,
        Authorization: `Bearer ${token}`
    };
}

async function buscarPaginadoSupabaseCard(endpoint, headers) {
    const out = [];
    const step = 1000;
    let offset = 0;
    const sep = endpoint.includes('?') ? '&' : '?';
    const hdrs = headers || headersEstoque();

    while (true) {
        const resp = await fetch(`${SUPABASE_URL}/rest/v1/${endpoint}${sep}limit=${step}&offset=${offset}`, { headers: hdrs });
        if (!resp.ok) throw new Error(`HTTP ${resp.status} em ${endpoint}`);
        const rows = await resp.json();
        if (!Array.isArray(rows) || !rows.length) break;
        out.push(...rows);
        if (rows.length < step) break;
        offset += step;
    }
    return out;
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

    const headers = headersEstoque();
    const statusIgnorados = ['pendente', 'recusada', 'recusado', 'cancelada', 'cancelado'];

    const noMesAtual = (item) => {
        const raw = item?.created_at ?? item?.data_entrega ?? item?.data_hora ?? item?.data ?? '';
        if (!raw) return true;
        const iso = typeof formatarDataLocalIso === 'function' ? formatarDataLocalIso(raw) : String(raw);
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
    const headers = headersEstoque();

    try {
        const [produtos, lotes] = await Promise.all([
            buscarPaginadoSupabaseCard('produtos?select=*&order=id.asc', headers).catch(() => []),
            buscarPaginadoSupabaseCard('lotes_produto?select=produto_id,validade,quantidade_atual&quantidade_atual=gt.0', headers).catch(() => [])
        ]);

        const lista = Array.isArray(produtos) ? produtos : [];
        const mapaLotes = new Map();
        for (const l of (Array.isArray(lotes) ? lotes : [])) {
            const k = String(l.produto_id ?? '');
            if (!k) continue;
            (mapaLotes.get(k) || mapaLotes.set(k, []).get(k)).push(l);
        }

        const hoje = new Date();
        hoje.setHours(0, 0, 0, 0);

        let estoqueBaixo = 0;
        let vencidos = 0;

        for (const p of lista) {
            const lp = mapaLotes.get(String(p.id)) || [];
            const qtd = lp.length
                ? lp.reduce((s, l) => s + (Number(l.quantidade_atual) || 0), 0)
                : (Number(p.quantidade) || 0);
            const min = Number(p.estoque_minimo) || 0;
            if (qtd > 0 && min > 0 && qtd <= min) estoqueBaixo++;

            const datas = [p.validade, ...lp.map(l => l.validade)]
                .map(d => (typeof parseDataLocalCard === 'function' ? parseDataLocalCard(d) : null))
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

(function inicializarRelatoriosEstoque() {
    const APROVADORES_SAIDA_RELATORIO = Array.isArray(window.APROVADORES_SAIDA_GLOBAL)
        ? window.APROVADORES_SAIDA_GLOBAL
        : [
            'thiago.bernardes@londrina.pr.gov.br',
            '8b55eb51-13e2-4e47-9569-d748c97e0000',
            'thaisa.gabriela@londrina.pr.gov.br',
            'thaisa.melo@londrina.pr.gov.br',
            '2e2676ef-3941-4564-b078-2bf29f15c004',
            'thiago.bernardes@machsoft.com.br',
            'thaisa.bernardes@machsoft.com.br',
            'thiagobernardes3147@gmail.com'
        ];

    function obterTokenValidoRel() {
        if (typeof obterTokenValidoConfig === 'function') {
            const tk = obterTokenValidoConfig();
            if (tk) return tk;
        }

        const tokenBruto = (
            localStorage.getItem('tokenEstoque')
            || (typeof token !== 'undefined' && token ? token : '')
        ).trim();

        if (!tokenBruto || tokenBruto === 'undefined' || tokenBruto === 'null') return null;
        const partes = tokenBruto.split('.');
        if (partes.length !== 3) return null;

        try {
            const base64 = partes[1].replace(/-/g, '+').replace(/_/g, '/');
            const payload = JSON.parse(atob(base64));
            if (payload.exp && payload.exp * 1000 <= Date.now()) return null;
            return tokenBruto;
        } catch (_) {
            return null;
        }
    }

    function obterHeadersRel(extra = {}) {
        if (typeof obterHeadersSupabase === 'function') {
            return obterHeadersSupabase(extra);
        }

        const tk = obterTokenValidoRel();
        const headers = {
            apikey: SUPABASE_KEY,
            Authorization: `Bearer ${tk || SUPABASE_KEY}`
        };

        if (typeof extra === 'string' && extra.trim()) {
            headers.Prefer = extra.trim();
        } else if (extra && typeof extra === 'object') {
            Object.assign(headers, extra);
        }
        return headers;
    }

    function escaparHtmlRel(valor) {
        return String(valor ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function ehUsuarioAprovadorRelatorio() {
        if (typeof ehUsuarioAprovadorGlobal === 'function') {
            return ehUsuarioAprovadorGlobal();
        }

        const norm = (v) => String(v || '')
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .trim()
            .toLowerCase();

        const refs = [
            localStorage.getItem('usuarioEmail'),
            localStorage.getItem('usuarioId')
        ].map(norm).filter(Boolean);

        return refs.some((r) => APROVADORES_SAIDA_RELATORIO.map(norm).includes(r));
    }

    function obterCompetenciaAtual() {
        const agora = new Date();
        const ano = agora.getFullYear();
        const mes = String(agora.getMonth() + 1).padStart(2, '0');
        return `${ano}-${mes}`;
    }

    async function buscarEntregasPorCompetencia(competencia) {
        const comp = competencia || obterCompetenciaAtual();
        const [ano, mes] = comp.split('-').map(Number);
        if (!ano || !mes) return [];

        const inicio = new Date(ano, mes - 1, 1, 0, 0, 0).toISOString();
        const fim = new Date(ano, mes, 1, 0, 0, 0).toISOString();

        try {
            const resp = await fetch(
                `${SUPABASE_URL}/rest/v1/entregas_unidade?select=*&created_at=gte.${encodeURIComponent(inicio)}&created_at=lt.${encodeURIComponent(fim)}&order=id.desc`,
                { headers: obterHeadersRel() }
            );
            if (!resp.ok) return [];
            const dados = await resp.json();
            return Array.isArray(dados) ? dados : [];
        } catch (e) {
            console.error('Erro ao buscar entregas do relatório:', e);
            return [];
        }
    }

    async function atualizarBadgeSaidasPendentes() {
        const badges = document.querySelectorAll('.badge-saidas-pendentes');
        if (badges.length === 0) return;

        try {
            const resp = await fetch(
                `${SUPABASE_URL}/rest/v1/entregas_unidade?select=id&status=eq.pendente`,
                { headers: obterHeadersRel() }
            );
            if (!resp.ok) return;
            const pendentes = await resp.json();
            const total = Array.isArray(pendentes) ? pendentes.length : 0;

            badges.forEach((badge) => {
                badge.textContent = String(total);
                badge.style.display = total > 0 ? 'inline-flex' : 'none';
            });
        } catch (_) {}
    }

    async function processarAprovacaoSaidaRelatorio(idEntrega, acao) {
        if (!ehUsuarioAprovadorRelatorio()) {
            alert('Apenas usuários aprovadores podem aprovar ou recusar saídas.');
            return false;
        }

        const aprovador = typeof obterNomeUsuarioAtual === 'function'
            ? obterNomeUsuarioAtual()
            : (localStorage.getItem('usuarioNome') || 'Aprovador');

        const statusAlvo = acao === 'aprovar' ? 'aprovada' : 'recusada';
        const payload = {
            status: statusAlvo,
            aprovado_por: aprovador,
            aprovado_em: new Date().toISOString()
        };

        const headers = obterHeadersRel({
            'Content-Type': 'application/json',
            Prefer: 'return=representation'
        });

        let resp = await fetch(
            `${SUPABASE_URL}/rest/v1/entregas_unidade?id=eq.${encodeURIComponent(String(idEntrega))}`,
            {
                method: 'PATCH',
                headers,
                body: JSON.stringify(payload)
            }
        );

        if (!resp.ok) {
            resp = await fetch(
                `${SUPABASE_URL}/rest/v1/entregas_unidade?id=eq.${encodeURIComponent(String(idEntrega))}`,
                {
                    method: 'PATCH',
                    headers: obterHeadersRel({
                        'Content-Type': 'application/json',
                        Prefer: 'return=minimal'
                    }),
                    body: JSON.stringify({ status: statusAlvo })
                }
            );
        }

        if (!resp.ok) {
            const texto = await resp.text().catch(() => '');
            alert(`Não foi possível ${acao === 'aprovar' ? 'aprovar' : 'recusar'} a saída (${resp.status}): ${texto}`);
            return false;
        }

        const linhas = await resp.json().catch(() => []);
        const entrega = Array.isArray(linhas) && linhas[0] ? linhas[0] : { id: idEntrega };

        if (typeof registrarHistoricoEstoque === 'function') {
            await registrarHistoricoEstoque({
                tipo: acao === 'aprovar' ? 'SAÍDA APROVADA' : 'SAÍDA RECUSADA',
                produto_id: entrega.produto_id ?? null,
                produto_nome: entrega.produto_nome || entrega.material || `Entrega #${idEntrega}`,
                quantidade: Number(entrega.quantidade) || 0,
                unidade: entrega.unidade_nome || 'UN',
                detalhe: `Decisão no relatório por ${aprovador}`
            });
        }

        await atualizarBadgeSaidasPendentes();
        await atualizarConteudoRelatorioEstoque();
        if (typeof buscarProdutos === 'function') await buscarProdutos(true);
        if (typeof renderizarHistoricoEstoque === 'function') await renderizarHistoricoEstoque();
        return true;
    }

    function garantirModalRelatorioEstoque() {
        let modal = document.getElementById('modal-relatorio-estoque');
        if (modal) return modal;

        modal = document.createElement('div');
        modal.id = 'modal-relatorio-estoque';
        modal.className = 'modal-relatorio-estoque';
        modal.style.cssText = [
            'display:none',
            'position:fixed',
            'inset:0',
            'z-index:1200',
            'background:rgba(0,0,0,0.7)',
            'justify-content:center',
            'align-items:center',
            'padding:1.5rem'
        ].join(';');

        modal.innerHTML = `
            <div class="modal-relatorio-conteudo" style="background:#fff;color:#111;width:100%;max-width:960px;max-height:90vh;overflow:auto;border-radius:12px;padding:1.5rem;">
                <div class="relatorio-acoes-topo" style="display:flex;justify-content:space-between;align-items:center;gap:1rem;flex-wrap:wrap;margin-bottom:1rem;">
                    <h3 style="margin:0;">Relatório de Saídas e Entregas</h3>
                    <div style="display:flex;gap:0.5rem;align-items:center;">
                        <input type="month" id="filtro-competencia-relatorio" value="${obterCompetenciaAtual()}">
                        <button type="button" id="btn-imprimir-relatorio">Imprimir</button>
                        <button type="button" id="btn-fechar-relatorio-estoque">Fechar</button>
                    </div>
                </div>
                <div id="corpo-relatorio-estoque">Carregando...</div>
            </div>
        `;

        document.body.appendChild(modal);

        const filtroComp = modal.querySelector('#filtro-competencia-relatorio');
        if (filtroComp && filtroComp.dataset.relChange !== '1') {
            filtroComp.dataset.relChange = '1';
            filtroComp.addEventListener('change', () => atualizarConteudoRelatorioEstoque());
        }

        const btnFechar = modal.querySelector('#btn-fechar-relatorio-estoque');
        if (btnFechar && btnFechar.dataset.relClose !== '1') {
            btnFechar.dataset.relClose = '1';
            btnFechar.addEventListener('click', fecharModalRelatorioEstoque);
        }

        const btnImprimir = modal.querySelector('#btn-imprimir-relatorio');
        if (btnImprimir && btnImprimir.dataset.relPrint !== '1') {
            btnImprimir.dataset.relPrint = '1';
            btnImprimir.addEventListener('click', () => window.print());
        }

        const corpo = modal.querySelector('#corpo-relatorio-estoque');
        if (corpo && corpo.dataset.relActions !== '1') {
            corpo.dataset.relActions = '1';
            corpo.addEventListener('click', async (e) => {
                const btnAprovar = e.target.closest('[data-acao-entrega="aprovar"]');
                const btnRecusar = e.target.closest('[data-acao-entrega="recusar"]');
                const btn = btnAprovar || btnRecusar;
                if (!btn) return;
                const id = btn.dataset.idEntrega;
                const acao = btn.dataset.acaoEntrega;
                if (id) await processarAprovacaoSaidaRelatorio(id, acao);
            });
        }

        return modal;
    }

    async function atualizarConteudoRelatorioEstoque() {
        const modal = garantirModalRelatorioEstoque();
        const corpo = modal.querySelector('#corpo-relatorio-estoque');
        const filtroComp = modal.querySelector('#filtro-competencia-relatorio');
        if (!corpo) return;

        const competencia = (filtroComp && filtroComp.value) || obterCompetenciaAtual();
        corpo.innerHTML = '<p>Carregando dados da competência...</p>';

        const entregas = await buscarEntregasPorCompetencia(competencia);
        const podeAprovar = ehUsuarioAprovadorRelatorio();

        if (entregas.length === 0) {
            corpo.innerHTML = `<p>Nenhuma entrega encontrada para ${escaparHtmlRel(competencia)}.</p>`;
            return;
        }

        const linhas = entregas.map((item) => {
            const status = String(item.status || 'pendente').toLowerCase();
            const acoesHtml = (status === 'pendente' && podeAprovar)
                ? `
                    <button type="button" data-acao-entrega="aprovar" data-id-entrega="${escaparHtmlRel(item.id)}">Aprovar</button>
                    <button type="button" data-acao-entrega="recusar" data-id-entrega="${escaparHtmlRel(item.id)}">Recusar</button>
                  `
                : '-';

            return `
                <tr>
                    <td>${escaparHtmlRel(item.id)}</td>
                    <td>${escaparHtmlRel(item.produto_nome || item.material || '-')}</td>
                    <td>${escaparHtmlRel(item.quantidade ?? 0)}</td>
                    <td>${escaparHtmlRel(item.unidade_nome || item.unidade_id || '-')}</td>
                    <td>${escaparHtmlRel(status)}</td>
                    <td>${acoesHtml}</td>
                </tr>
            `;
        }).join('');

        corpo.innerHTML = `
            <table style="width:100%;border-collapse:collapse;">
                <thead>
                    <tr>
                        <th style="text-align:left;border-bottom:1px solid #ddd;padding:6px;">ID</th>
                        <th style="text-align:left;border-bottom:1px solid #ddd;padding:6px;">Material</th>
                        <th style="text-align:left;border-bottom:1px solid #ddd;padding:6px;">Qtd</th>
                        <th style="text-align:left;border-bottom:1px solid #ddd;padding:6px;">Unidade</th>
                        <th style="text-align:left;border-bottom:1px solid #ddd;padding:6px;">Status</th>
                        <th style="text-align:left;border-bottom:1px solid #ddd;padding:6px;">Ações</th>
                    </tr>
                </thead>
                <tbody>${linhas}</tbody>
            </table>
        `;
    }

    async function abrirModalRelatorioEstoque() {
        const modal = garantirModalRelatorioEstoque();
        modal.style.display = 'flex';
        await atualizarConteudoRelatorioEstoque();
    }

    function fecharModalRelatorioEstoque() {
        const modal = document.getElementById('modal-relatorio-estoque');
        if (modal) modal.style.display = 'none';
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', atualizarBadgeSaidasPendentes);
    } else {
        atualizarBadgeSaidasPendentes();
    }

    window.abrirModalRelatorioEstoque = abrirModalRelatorioEstoque;
    window.fecharModalRelatorioEstoque = fecharModalRelatorioEstoque;
    window.atualizarBadgeSaidasPendentes = atualizarBadgeSaidasPendentes;
    window.processarAprovacaoSaidaRelatorio = processarAprovacaoSaidaRelatorio;
})();
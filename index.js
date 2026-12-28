function obterTokenValidoIndex() {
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
    return typeof SUPABASE_KEY !== 'undefined' ? SUPABASE_KEY : '';
}

function normalizarTextoProduto(texto) {
    return String(texto || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/\s*\/\s*/g, '/')
        .replace(/\s+/g, ' ')
        .trim();
}

function formatarValidadePadrao(validadeStr) {
    if (!validadeStr) return 'Indeterminado';
    const limpo = String(validadeStr).trim();
    if (!limpo || /indet[er]{2,}minado/i.test(limpo)) {
        return 'Indeterminado';
    }
    return limpo;
}

function resumirIdProduto(id) {
    const str = String(id ?? '-');
    if (str.length <= 12) return str;
    return `${str.slice(0, 8)}…`;
}

const tabela = document.querySelector('.tabela-responsiva');
const listaHistorico = document.querySelector('#lista-historico-estoque');

function colocarBarraDERolagem(tab, alturaMax = '420px') {
    if (!tab) return;
    tab.style.maxHeight = alturaMax;
    tab.style.overflowY = 'auto';
}

function calculaStatus(qtdBruta, statusAtual) {
    const qtd = Number(String(qtdBruta).replace(',', '.'));
    if (Number.isNaN(qtd) || qtd < 0) {
        return { valido: false, qtd: 0, status: statusAtual };
    }

    let status = statusAtual || 'ok';
    if (qtd === 0) status = 'Comprar';
    else if (qtd <= 5) status = 'Comprar';

    return { valido: true, qtd, status };
}

function sincronizaEstatus() {
    if (typeof inputQuantidadeCadastrada === 'undefined' || !inputQuantidadeCadastrada || typeof inputStatuts === 'undefined' || !inputStatuts) return;
    const resultado = calculaStatus(inputQuantidadeCadastrada.value, inputStatuts.value);
    if (!resultado.valido) return resultado;
    inputStatuts.value = resultado.status;
    if (typeof totalRegistros !== 'undefined' && totalRegistros) totalRegistros.textContent = String(resultado.qtd);

    return resultado;
}

function atualizarCardsMovimentacao(historico = []) {
    const normalizarTipo = (t) =>
        String(t || '')
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .trim()
            .toLowerCase();

    let totalEntradas = 0;
    let totalSaidas = 0;

    for (const item of historico) {
        const qtd = Number(item.quantidade ?? item.qtd ?? 0) || 0;
        const tipo = normalizarTipo(item.tipo ?? item.movimentacao ?? item.acao);

        if (tipo.includes('entrada')) totalEntradas += qtd;
        else if (tipo.includes('saida') || tipo.includes('retir')) totalSaidas += qtd;
    }

    const cardEntrada = document.getElementById('total-entradas');
    const cardSaida = document.getElementById('total-saidas');

    if (cardEntrada) cardEntrada.textContent = String(totalEntradas);
    if (cardSaida) cardSaida.textContent = String(totalSaidas);
}

function gerarComprovanteSaida(dados) {
    const listaItens = Array.isArray(dados.itens) && dados.itens.length
        ? dados.itens
        : [{ material: dados.material, quantidade: dados.quantidade, numero_lote: dados.numero_lote || dados.lote || '-' }];

    const linhasItens = listaItens
        .map((it) => `<tr><td>${it.material || ''}</td><td>${it.numero_lote || it.lote || '-'}</td><td>${it.quantidade ?? ''}</td></tr>`)
        .join('');

    const janela = window.open('', '_blank', 'width=720,height=640');
    if (!janela) {
        alert('Permita pop-ups no navegador para abrir o comprovante.');
        return;
    }

    const dataHora = new Date(dados.criado_em || Date.now()).toLocaleString('pt-BR');
    janela.document.write(`<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <title>Comprovante de Saída</title>
  <style>
    body { font-family: "Segoe UI", sans-serif; padding: 28px; color: #111827; }
    h1 { font-size: 18px; margin-bottom: 4px; }
    p { font-size: 13px; color: #4b5563; margin-bottom: 16px; }
    table { width: 100%; border-collapse: collapse; margin: 16px 0; }
    th, td { border: 1px solid #d1d5db; padding: 8px 10px; text-align: left; font-size: 13px; }
    th { background: #f3f4f6; }
    .assinaturas { display: flex; gap: 32px; margin-top: 48px; }
    .assinaturas div { flex: 1; border-top: 1px solid #111827; padding-top: 6px; font-size: 12px; text-align: center; }
    @media print { button { display: none; } }
  </style>
</head>
<body>
  <h1>Comprovante de Saída de Material</h1>
  <p>Controle de Estoque — Entrega por Unidade</p>
  <table>
    <tr><th>Protocolo</th><td colspan="2">${dados.id || '-'}</td></tr>
    <tr><th>Data / Hora</th><td colspan="2">${dataHora}</td></tr>
    <tr><th>Competência</th><td colspan="2">${dados.competencia || '-'}</td></tr>
    <tr><th>Unidade destino</th><td colspan="2">${dados.unidadeNome || '-'}</td></tr>
    <tr><th>Produto enviado</th><th>Lote</th><th>Quantidade</th></tr>
    ${linhasItens}
    <tr><th>Operador do sistema</th><td colspan="2">${dados.responsavel || '-'}</td></tr>
  </table>
  <div class="assinaturas">
    <div>${dados.responsavel || ''}<br />Expedição / Estoque</div>
    <div>Recebedor — ${dados.unidadeNome || ''}<br />Nome / Matrícula</div>
  </div>
  <button onclick="window.print()">Imprimir / Salvar PDF</button>
</body>
</html>`);
    janela.document.close();
}

atualizarCardsMovimentacao([]);

document.addEventListener('DOMContentLoaded', () => {
    if (typeof pegarNomeDoUsuario === 'function') pegarNomeDoUsuario();
    if (typeof movimentarBotao === 'function' && typeof botoesCadastro !== 'undefined') movimentarBotao(botoesCadastro);
    if (typeof abrirFormulario === 'function' && typeof secaoCadastro !== 'undefined' && typeof btnCadastrar !== 'undefined') {
        abrirFormulario(secaoCadastro, btnCadastrar);
    }
    if (typeof fecharFormulario === 'function' && typeof secaoCadastro !== 'undefined' && typeof btnFecharForm !== 'undefined') {
        fecharFormulario(secaoCadastro, btnFecharForm);
    }
    if (typeof iniciarAcoesEditarExcluir === 'function' && typeof buscarProdutos === 'function') {
        window.acoesEditarExcluir = iniciarAcoesEditarExcluir(() => buscarProdutos());
    }
    if (typeof enviandoFormulario === 'function' && typeof formularioCadastro !== 'undefined') {
        enviandoFormulario(formularioCadastro);
    }
    if (typeof iniciarTabelaProdutos === 'function') iniciarTabelaProdutos();
    if (typeof iniciarMovimentacaoEstoque === 'function') iniciarMovimentacaoEstoque();
    if (typeof iniciarRelatorioEstoque === 'function') iniciarRelatorioEstoque();
    if (typeof renderizarHistoricoEstoque === 'function') renderizarHistoricoEstoque();
    if (typeof inputQuantidadeCadastrada !== 'undefined' && inputQuantidadeCadastrada) {
        inputQuantidadeCadastrada.addEventListener('input', sincronizaEstatus);
    }
    colocarBarraDERolagem(tabela);
    colocarBarraDERolagem(listaHistorico);
    if (typeof iniciarLeitorCodigoBarras === 'function') iniciarLeitorCodigoBarras();
    if (typeof formularioCadastro !== 'undefined' && formularioCadastro) {
        formularioCadastro.addEventListener('reset', () => {
            setTimeout(() => {
                document.getElementById('codigo-barras')?.focus();
            }, 0);
        });
    }
});

(function conectarCardsAoSupabase() {
    async function atualizarTotaisMesCards() {
        try {
            if (typeof SUPABASE_URL === 'undefined' || typeof SUPABASE_KEY === 'undefined') return;
            const agora = new Date();
            const competenciaAtual = `${agora.getFullYear()}-${String(agora.getMonth() + 1).padStart(2, '0')}`;
            const inicioMes = new Date(agora.getFullYear(), agora.getMonth(), 1).toISOString();
            const fimMes = new Date(agora.getFullYear(), agora.getMonth() + 1, 1).toISOString();
            const authToken = obterTokenValidoIndex();
            const headers = {
                'Content-Type': 'application/json',
                'apikey': SUPABASE_KEY,
                'Authorization': `Bearer ${authToken}`
            };

            const [respSaidas, respMovs] = await Promise.all([
                fetch(
                    `${SUPABASE_URL}/rest/v1/entregas_unidade?select=quantidade_entregue,competencia,status_aprovacao&competencia=eq.${encodeURIComponent(competenciaAtual)}`,
                    { method: 'GET', headers }
                ),
                fetch(
                    `${SUPABASE_URL}/rest/v1/movimentacoes_estoque?select=tipo,quantidade,detalhe,created_at&and=(created_at.gte.${encodeURIComponent(inicioMes)},created_at.lt.${encodeURIComponent(fimMes)})&order=id.desc&limit=500`,
                    { method: 'GET', headers }
                )
            ]);

            let saidasEntregas = 0;
            if (respSaidas.ok) {
                const linhasSaidas = await respSaidas.json();
                if (Array.isArray(linhasSaidas)) {
                    saidasEntregas = linhasSaidas
                        .filter((item) => String(item.status_aprovacao || '').toLowerCase() !== 'pendente')
                        .reduce((acc, item) => acc + (Number(item.quantidade_entregue ?? item.quantidade ?? 0) || 0), 0);
                }
            }

            let entradasMovs = 0;
            let saidasMovs = 0;
            if (respMovs.ok) {
                const linhasMovs = await respMovs.json();
                if (Array.isArray(linhasMovs)) {
                    const norm = (v) => String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
                    for (const item of linhasMovs) {
                        const detalheRaw = String(item.detalhe || '');
                        const detalhe = norm(detalheRaw);
                        const tipo = norm(item.tipo);

                        if (
                            detalhe.includes('pendente') ||
                            tipo.includes('pendente') ||
                            tipo.includes('edicao') ||
                            tipo.includes('cadastro') ||
                            tipo.includes('exclusao') ||
                            detalheRaw.includes('"depois"') ||
                            detalheRaw.includes('"antes"')
                        ) {
                            continue;
                        }

                        const ehEntrada = tipo.includes('entrada') || /^entrada\b/.test(detalhe);
                        const ehSaida =
                            tipo.includes('saida') ||
                            tipo.includes('retir') ||
                            tipo.includes('entrega') ||
                            tipo.includes('baixa') ||
                            /^saida\b/.test(detalhe);

                        if (!ehEntrada && !ehSaida) continue;

                        const mDoisPontos = detalhe.match(/:\s*(\d+)\b/);
                        const mDireto = detalhe.match(/(?:entrada|saida|retirada|entrega|baixa)\s*(?:de|:|em)?\s*(\d+)\b/);
                        const mSaldo = detalhe.match(/\(saldo[^)]*?(\d+)\s*->\s*(\d+)\)/);

                        let qtdItem = 0;
                        if (mDoisPontos) {
                            qtdItem = Number(mDoisPontos[1]) || 0;
                        } else if (mDireto) {
                            qtdItem = Number(mDireto[1]) || 0;
                        } else if (Number(item.quantidade ?? item.qtd ?? 0) > 0) {
                            qtdItem = Number(item.quantidade ?? item.qtd) || 0;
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

            window.totalEntradasMes = entradasMovs;
            window.totalSaidasMes = Math.max(saidasEntregas, saidasMovs);
            const cardsMes = document.querySelectorAll('.resumo-cards .card');
            if (cardsMes && cardsMes.length >= 4) {
                const valEntrada = cardsMes[2].querySelector('.card-valor');
                const valSaida = cardsMes[3].querySelector('.card-valor');
                if (valEntrada) valEntrada.textContent = String(window.totalEntradasMes);
                if (valSaida) valSaida.textContent = String(window.totalSaidasMes);
            }
        } catch (err) {
            console.error('Erro ao atualizar saídas do mês nos cards:', err);
        }
    }

    window.atualizarTotaisMesCards = atualizarTotaisMesCards;

    window.registrarHistoricoEstoque = async function (acao, detalhe) {
        try {
            const texto = `${acao || ''} ${detalhe || ''}`;
            const textoNormalizado = texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

            let tipo = String(acao || 'alteracao').toLowerCase();

            if (textoNormalizado.includes('saida') || textoNormalizado.includes('retirada')) {
                tipo = 'saida';
            } else if (textoNormalizado.includes('entrada')) {
                tipo = 'entrada';
            }

            const quantidadeEncontrada = String(detalhe || '').match(/(?:^(?:entrada|sa[ií]da)\s+de\s+|(?:quantidade|qtd)\s*:?\s*)(\d+)/i);
            const quantidade = quantidadeEncontrada ? Number(quantidadeEncontrada[1]) : 0;
            const authToken = obterTokenValidoIndex();

            const resposta = await fetch(`${SUPABASE_URL}/rest/v1/movimentacoes_estoque`, {
                method: 'POST',
                headers: {
                    apikey: SUPABASE_KEY,
                    Authorization: `Bearer ${authToken}`,
                    'Content-Type': 'application/json',
                    Prefer: 'return=minimal'
                },
                body: JSON.stringify({
                    tipo,
                    quantidade,
                    usuario: typeof obterNomeUsuarioAtual === 'function' ? obterNomeUsuarioAtual() : (localStorage.getItem('usuarioNome') || 'Operador'),
                    detalhe: String(detalhe || '')
                })
            });

            if (!resposta.ok) {
                const erro = await resposta.text();
                throw new Error(`Erro ao registrar histórico (${resposta.status}): ${erro}`);
            }

            await atualizarTotaisMesCards();
            if (typeof renderizarHistoricoEstoque === 'function') {
                await renderizarHistoricoEstoque();
            }

            return true;
        } catch (erro) {
            console.error('Falha ao registrar histórico:', erro);
            alert(`Atenção: não foi possível registrar a alteração no histórico.\n${erro.message}`);
            return false;
        }
    };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', atualizarTotaisMesCards);
    } else {
        atualizarTotaisMesCards();
    }
})();

(() => {
    const modal = document.querySelector('.container-cadastro-produto');
    const btnFechar = document.getElementById('btn-fechar-form');
    const campoBusca = document.getElementById('id-nome');

    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && modal && getComputedStyle(modal).display !== 'none') {
            btnFechar?.click();
        }

        const tag = document.activeElement?.tagName;
        const digitando = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
        if (e.key === '/' && !digitando && campoBusca) {
            e.preventDefault();
            campoBusca.focus();
            campoBusca.select();
        }
    });

    modal?.addEventListener('click', (e) => {
        if (e.target === modal) {
            btnFechar?.click();
        }
    });

    modal?.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter') return;
        const alvo = e.target;
        if (!(alvo instanceof HTMLInputElement)) return;
        if (alvo.type === 'submit') return;

        const form = alvo.form;
        if (!form) return;

        const campos = Array.from(form.querySelectorAll('input, select, textarea')).filter(
            (el) => !el.disabled && el.type !== 'hidden' && getComputedStyle(el).display !== 'none'
        );
        const idx = campos.indexOf(alvo);
        if (idx > -1 && idx < campos.length - 1) {
            e.preventDefault();
            campos[idx + 1].focus();
        }
    });

    window.normalizarTexto = (texto = '') =>
        String(texto)
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .toLowerCase()
            .trim();

    window.parsearDataLocal = (valor = '') => {
        const s = String(valor).trim();
        let m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
        if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));

        m = s.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
        if (m) return new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]));

        return null;
    };

    window.diasParaVencer = (valor = '') => {
        const dt = window.parsearDataLocal(valor);
        if (!dt || Number.isNaN(dt.getTime())) return null;
        const hoje = new Date();
        hoje.setHours(0, 0, 0, 0);
        return Math.ceil((dt - hoje) / 86400000);
    };

    let timerToast;
    window.mostrarToast = (mensagem, tipo = '') => {
        let el = document.querySelector('.toast-estoque');
        if (!el) {
            el = document.createElement('div');
            el.className = 'toast-estoque';
            document.body.appendChild(el);
        }
        el.textContent = mensagem;
        el.className = `toast-estoque visivel ${tipo}`.trim();
        clearTimeout(timerToast);
        timerToast = setTimeout(() => el.classList.remove('visivel'), 3000);
    };
})();

(() => {
    const h = (t, a = {}, f = []) => {
        const e = document.createElement(t);
        Object.entries(a).forEach(([k, v]) => (k === 'text' ? (e.textContent = v) : k === 'on' ? Object.entries(v).forEach(([ev, fn]) => e.addEventListener(ev, fn)) : e.setAttribute(k, v)));
        e.append(...f);
        return e;
    };
    const val = (s) => {
        const m = String(s ?? '').trim().match(/^(\d{1,4})[\/\-](\d{1,2})[\/\-](\d{1,4})$/);
        if (!m || /indeterminado/i.test(s)) return null;
        const [a, mes, d] = m[1].length === 4 ? [+m[1], +m[2], +m[3]] : [+m[3] < 100 ? +m[3] + 2000 : +m[3], +m[2], +m[1]],
            dt = new Date(a, mes - 1, d),
            hoje = new Date();
        hoje.setHours(0, 0, 0, 0);
        const dias = Math.floor((hoje - dt) / 86400000);
        return dt.getFullYear() === a && dt.getMonth() === mes - 1 && dt.getDate() === d && dias > 0 ? { dataBr: dt.toLocaleDateString('pt-BR'), dias } : null;
    };
    const rep = (it) => {
        const q = +(it.quantidade ?? 0), min = +(it.estoque_minimo ?? 30);
        return q <= 0 ? { label: 'Comprar', cls: 'r', falta: Math.max(min - q, 1) } : q <= min ? { label: 'Estoque baixo', cls: 'y', falta: Math.max(min - q, 0) } : { label: 'OK', cls: 'g', falta: 0 };
    };
    const tpH = (r) => {
        const a = String(r.acao || '').toLowerCase(),
            d = String(r.detalhe || '').toLowerCase(),
            q = d.match(/(?:entrada|sa[ií]da)\s+de\s+(\d+)\b/i);
        return d.startsWith('entrada') ? { tipo: 'Entrada', cls: 'g', qtd: q ? +q[1] : null } : /^sa[ií]da/.test(d) ? { tipo: 'Saída', cls: 'r', qtd: q ? +q[1] : null } : a.includes('cadastro') ? { tipo: 'Cadastro', cls: 'b', qtd: null } : a.includes('edi') ? { tipo: 'Edição', cls: 'y', qtd: null } : a.includes('excl') ? { tipo: 'Exclusão', cls: 'r', qtd: null } : { tipo: r.acao || 'Outro', cls: 'b', qtd: null };
    };

    const abrir = (titulo, cols, campos, fn) => {
        const w = window.open('', '_blank', 'width=1180,height=780');
        if (!w) return alert('Permita pop-ups.');
        const doc = w.document, c = {}, kpis = h('div', { class: 'k' }), tbody = h('tbody'), rod = h('div', { class: 'rod' });
        doc.title = titulo;
        doc.head.append(h('style', { text: '@page{size:A4 landscape;margin:9mm}*{box-sizing:border-box;font:11px Arial,sans-serif;-webkit-print-color-adjust:exact;print-color-adjust:exact}body{margin:0;padding:10px;background:#f8fafc;color:#1e293b}.top,.f,.k{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:8px}.top{justify-content:space-between;padding:10px 12px;border-radius:8px;background:#1e293b;color:#fff;border-bottom:3px solid #d69b35}.top b{font-size:16px}.btn{padding:7px 11px;border:0;border-radius:6px;background:#d69b35;font-weight:700;cursor:pointer}.sec{background:#475569;color:#fff}.f label{flex:1 1 130px;font-size:10px;color:#475569}.f input,.f select{width:100%;padding:5px;border:1px solid #cbd5e1;border-radius:5px}.k div{flex:1 1 110px;padding:7px 9px;background:#fff;border:1px solid #e2e8f0;border-radius:6px}.k b{display:block;font-size:16px}table{width:100%;border-collapse:collapse;background:#fff}th{background:#202b3a;color:#fff;text-align:left;padding:6px}td{padding:5px 6px;border-bottom:1px solid #e2e8f0}tr:nth-child(even) td{background:#f8fafc}.al{color:#b91c1c;font-weight:700}.p{padding:2px 6px;border-radius:9px;font-size:10px;font-weight:700}.g{background:#dcfce7;color:#166534}.y{background:#fef3c7;color:#92400e}.r{background:#fee2e2;color:#991b1b}.b{background:#e0f2fe;color:#075985}@media print{body{padding:0}.btn,.f{display:none!important}}' }));

        const bar = h('div', { class: 'f' }, campos.map((x) => {
            const el = x.op
                ? h('select', {}, x.op.map((o) => h('option', { value: o === x.op[0] ? '' : o, text: o })))
                : h('input', { type: x.tp || 'text', placeholder: x.ph || '' });
            c[x.id] = el;
            return h('label', {}, [x.lb, el]);
        }));

        const run = () => fn(
            c,
            (l) => kpis.replaceChildren(...l.map(([t, v]) => h('div', {}, [t, h('b', { text: String(v) })]))),
            (rows) => tbody.replaceChildren(...rows.map((r) => h('tr', {}, r.map((v) => (
                v?.p
                    ? h('td', {}, [h('span', { class: `p ${v.p}`, text: v.t })])
                    : h('td', { class: v?.c || '', text: String(v?.t ?? v ?? '-') })
            ))))),
            (t) => { rod.textContent = t; }
        );

        doc.body.append(
            h('div', { class: 'top' }, [
                h('div', {}, [h('b', { text: titulo }), ` • ${new Date().toLocaleString('pt-BR')} • ${localStorage.getItem('usuarioNome') || '-'}`]),
                h('div', {}, [
                    h('button', { class: 'btn sec', text: 'Limpar', on: { click: () => { Object.values(c).forEach((e) => { e.value = ''; }); run(); } } }),
                    ' ',
                    h('button', { class: 'btn', text: 'Imprimir', on: { click: () => w.print() } })
                ])
            ]),
            bar,
            kpis,
            h('table', {}, [
                h('thead', {}, [h('tr', {}, cols.map((t) => h('th', { text: t })))]),
                tbody
            ]),
            rod
        );

        Object.values(c).forEach((e) => e.addEventListener(e.tagName === 'SELECT' ? 'change' : 'input', run));
        run();
    };

    async function imprimirVencidosDetalhado() {
        const authToken = obterTokenValidoIndex();
        const headersAuth = {
            apikey: SUPABASE_KEY,
            Authorization: `Bearer ${authToken}`
        };
        const [r, rLotes] = await Promise.all([
            fetch(`${SUPABASE_URL}/rest/v1/produtos?select=*&order=id.desc`, { headers: headersAuth }),
            fetch(`${SUPABASE_URL}/rest/v1/lotes_produto?select=produto_id,numero_lote,validade,quantidade_atual&order=id.asc`, { headers: headersAuth })
        ]);
        if (!r.ok) return alert('Erro ao carregar vencidos.');

        const lotesLista = rLotes.ok ? await rLotes.json() : [];
        const mapaLotes = new Map();
        if (Array.isArray(lotesLista)) {
            lotesLista.forEach((l) => {
                const pid = String(l.produto_id ?? '').trim();
                if (!pid) return;
                const atual = mapaLotes.get(pid) || [];
                const num = String(l.numero_lote || '').trim();
                if (num) atual.push(num);
                mapaLotes.set(pid, atual);
            });
        }

        const dados = ((await r.json()) || [])
            .map((it) => {
                const lotesProd = mapaLotes.get(String(it.id ?? '').trim()) || [];
                const loteTxt = lotesProd.length ? [...new Set(lotesProd)].join(', ') : (it.numero_lote || '-');
                return { it: { ...it, lote_texto: loteTxt }, v: val(it.validade), s: rep(it) };
            })
            .filter((x) => x.v)
            .sort((a, b) => b.v.dias - a.v.dias);

        const uniq = (fn) => [...new Set(dados.map(fn).filter(Boolean))]
            .sort((a, b) => a.localeCompare(b, 'pt-BR'));

        abrir(
            'Produtos Vencidos',
            ['ID', 'Produto', 'Lote', 'Validade', 'Atraso', 'Qtd/Mín', 'Repor', 'Reposição', 'Local', 'Categoria', 'Patrimônio', 'SEI', 'Empenho', 'Barras', 'Cadastrado por'],
            [
                { id: 'q', lb: 'Buscar', ph: 'Produto, lote, SEI, empenho...' },
                { id: 's', lb: 'Reposição', op: ['Todas', 'OK', 'Estoque baixo', 'Comprar'] },
                { id: 'f', lb: 'Atraso', op: ['Todas', '1-30', '31-90', '91-180', '180+'] },
                { id: 'l', lb: 'Local', op: ['Todos', ...uniq((x) => String(x.it.localizacao || '').trim())] },
                { id: 'c', lb: 'Categoria', op: ['Todos', ...uniq((x) => String(x.it.categoria || '').trim())] }
            ],
            (c, k, rows, rod) => {
                const q = c.q.value.trim().toLowerCase();
                const fx = (d) => (d <= 30 ? '1-30' : d <= 90 ? '31-90' : d <= 180 ? '91-180' : '180+');

                const filt = dados.filter(({ it, v, s }) =>
                    (!q || [it.id, it.produto, it.lote_texto, it.patrimonio, it.sei, it.empenho, it.codigo_barras, it.cadastrado_por].join(' ').toLowerCase().includes(q)) &&
                    (!c.s.value || s.label === c.s.value) &&
                    (!c.f.value || fx(v.dias) === c.f.value) &&
                    (!c.l.value || String(it.localizacao || '').trim() === c.l.value) &&
                    (!c.c.value || String(it.categoria || '').trim() === c.c.value)
                );

                k([
                    ['Itens', filt.length],
                    ['Unidades', filt.reduce((a, x) => a + +(x.it.quantidade ?? 0), 0)],
                    ['+90d', filt.filter((x) => x.v.dias > 90).length],
                    ['Comprar', filt.filter((x) => x.s.label === 'Comprar').length],
                    ['Repor', filt.reduce((a, x) => a + x.s.falta, 0)]
                ]);

                rows(filt.map(({ it, v, s }) => [
                    `#${it.id}`,
                    it.produto || '-',
                    it.lote_texto || '-',
                    { t: v.dataBr, c: 'al' },
                    { t: `${v.dias}d`, c: 'al' },
                    `${+(it.quantidade ?? 0)} ${it.un_medida || ''} / ${+(it.estoque_minimo ?? 30)}`.trim(),
                    s.falta ? `+${s.falta}` : '0',
                    { t: s.label, p: s.cls },
                    it.localizacao || '-',
                    it.categoria || '-',
                    it.patrimonio || '-',
                    it.sei || '-',
                    it.empenho || '-',
                    it.codigo_barras || '-',
                    it.cadastrado_por || '-'
                ]));

                rod(`Exibindo ${filt.length} de ${dados.length}.`);
            }
        );
    }

    async function imprimirHistoricoAlteracoes() {
        const authToken = obterTokenValidoIndex();
        const headersAuth = {
            apikey: SUPABASE_KEY,
            Authorization: `Bearer ${authToken}`
        };

        const [r, rProd] = await Promise.all([
            fetch(
                `${SUPABASE_URL}/rest/v1/movimentacoes_estoque?select=*&order=created_at.desc&limit=500`,
                { headers: headersAuth }
            ),
            fetch(
                `${SUPABASE_URL}/rest/v1/produtos?select=id,produto,numero_lote,categoria,un_medida&limit=1000`,
                { headers: headersAuth }
            )
        ]);

        if (!r.ok) return alert('Erro ao carregar histórico.');
        const raw = await r.json();
        const produtosLista = rProd.ok ? await rProd.json() : [];
        const mapaProdutos = new Map(
            (Array.isArray(produtosLista) ? produtosLista : []).map((p) => [String(p.id), p])
        );

        const dados = (Array.isArray(raw) ? raw : []).map((reg) => {
            const dt = reg.created_at ? new Date(reg.created_at) : null;
            const dataHora = dt ? dt.toLocaleString('pt-BR') : '-';
            const iso = dt ? dt.toISOString().slice(0, 10) : '';
            const detalheStr = String(reg.detalhe || '');
            const matchLote = detalheStr.match(/\[Lote:\s*([^\]]+)\]/i);
            const matchIdProd = detalheStr.match(/\b(?:produto[_\s-]?id|id)\s*[:=#]?\s*(\d+)\b/i);
            const prodRef = reg.produto_id
                ? mapaProdutos.get(String(reg.produto_id))
                : (matchIdProd ? mapaProdutos.get(matchIdProd[1]) : null);

            const loteTxt = matchLote
                ? matchLote[1].trim()
                : (prodRef?.numero_lote || '-');

            const tipoNorm = String(reg.tipo || '')
                .normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
            const detNorm = detalheStr
                .normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
            const matchQtd = detNorm.match(/(?:entrada|saida|retirada)\b[^:\n]*:\s*(\d+)\b|(?:entrada|saida|retirada)\s+(?:de\s+)?(\d+)\b/i);
            const qtdNumero = Number(reg.quantidade) || (matchQtd ? Number(matchQtd[1] || matchQtd[2]) : null);

            let meta;
            if (tipoNorm.includes('entrada') || detNorm.startsWith('entrada') || /\bentrada\b/.test(detNorm)) {
                meta = { tipo: 'Entrada', cls: 'g', qtd: qtdNumero };
            } else if (tipoNorm.includes('saida') || tipoNorm.includes('retir') || /^sa[ií]da/.test(detNorm) || /\b(saida|retirada)\b/.test(detNorm)) {
                meta = { tipo: 'Saída', cls: 'r', qtd: qtdNumero };
            } else {
                meta = tpH({ ...reg, acao: reg.tipo });
            }

            const detalheComProduto = prodRef?.produto && !detNorm.includes(String(prodRef.produto).toLowerCase())
                ? `${detalheStr} (${prodRef.produto})`
                : detalheStr;

            const regAdaptado = { ...reg, detalhe: detalheComProduto, dataHora, acao: reg.tipo, loteTxt };
            return { reg: regAdaptado, iso, meta };
        });

        const users = [...new Set(dados.map((x) => String(x.reg.usuario || 'Não identificado').trim()))]
            .sort((a, b) => a.localeCompare(b, 'pt-BR'));

        abrir(
            'Histórico de Alterações',
            ['Data / Hora', 'Responsável', 'Tipo', 'Lote', 'Origem', 'Qtd.', 'Detalhamento'],
            [
                { id: 'q', lb: 'Buscar', ph: 'Produto, lote, usuário...' },
                { id: 't', lb: 'Tipo', op: ['Todos', 'Entrada', 'Saída', 'Cadastro', 'Edição', 'Exclusão'] },
                { id: 'u', lb: 'Responsável', op: ['Todos', ...users] },
                { id: 'de', lb: 'De', tp: 'date' },
                { id: 'ate', lb: 'Até', tp: 'date' }
            ],
            (c, k, rows, rod) => {
                const q = c.q.value.trim().toLowerCase();

                const filt = dados.filter(({ reg, iso, meta }) => {
                    const u = String(reg.usuario || 'Não identificado').trim();
                    return (!q || `${reg.dataHora || ''} ${u} ${reg.loteTxt || ''} ${reg.acao || ''} ${reg.detalhe || ''}`.toLowerCase().includes(q)) &&
                        (!c.t.value || meta.tipo === c.t.value) &&
                        (!c.u.value || u === c.u.value) &&
                        (!c.de.value || (iso && iso >= c.de.value)) &&
                        (!c.ate.value || (iso && iso <= c.ate.value));
                });

                k([
                    ['Registros', filt.length],
                    ['Entradas', filt.filter((x) => x.meta.tipo === 'Entrada').reduce((a, x) => a + (x.meta.qtd || 0), 0)],
                    ['Saídas', filt.filter((x) => x.meta.tipo === 'Saída').reduce((a, x) => a + (x.meta.qtd || 0), 0)],
                    ['Cadastros', filt.filter((x) => x.meta.tipo === 'Cadastro').length]
                ]);

                rows(filt.map(({ reg, meta }) => [
                    reg.dataHora || '-',
                    reg.usuario || 'Não identificado',
                    { t: meta.tipo, p: meta.cls },
                    reg.loteTxt || '-',
                    reg.acao || '-',
                    meta.qtd ?? '-',
                    reg.detalhe || '-'
                ]));

                rod(`Exibindo ${filt.length} de ${dados.length}.`);
            }
        );
    }

    function anexarBotoesRelatorio() {
        const modal = document.getElementById('modal-relatorio-estoque');
        if (!modal) return;

        modal.querySelectorAll('.relatorio-bloco').forEach((b) => {
            const t = (b.querySelector('h3')?.textContent || '').toLowerCase();
            if (t.includes('validade')) b.dataset.blocoRelatorio = 'vencidos';
            if (t.includes('histórico')) b.dataset.blocoRelatorio = 'historico';
        });

        const acoes = modal.querySelector('.relatorio-acoes-topo');
        const fechar = modal.querySelector('#btn-fechar-relatorio');

        if (!acoes || modal.querySelector('#btn-imprimir-vencidos')) return;

        acoes.insertBefore(
            h('button', {
                type: 'button',
                id: 'btn-imprimir-vencidos',
                class: 'btn-relatorio-secundario',
                text: 'Imprimir Vencidos',
                on: { click: imprimirVencidosDetalhado }
            }),
            fechar || null
        );

        acoes.insertBefore(
            h('button', {
                type: 'button',
                id: 'btn-imprimir-historico',
                class: 'btn-relatorio-secundario',
                text: 'Imprimir Histórico',
                on: { click: imprimirHistoricoAlteracoes }
            }),
            fechar || null
        );
    }

    new MutationObserver(anexarBotoesRelatorio).observe(document.body, { childList: true, subtree: true });
})();

document.getElementById('sair-program')?.addEventListener('click', () => {
    ['tokenEstoque', 'refreshTokenEstoque', 'usuarioEmail', 'usuarioNome', 'usuarioId'].forEach((k) => localStorage.removeItem(k));
    window.location.replace('login.html');
});

(() => {
    let renovandoToken = false;

    async function renovarTokenEstoqueSilencioso() {
        if (renovandoToken) return;
        const refreshToken = localStorage.getItem('refreshTokenEstoque');
        if (!refreshToken || typeof SUPABASE_URL === 'undefined' || typeof SUPABASE_KEY === 'undefined') return;

        renovandoToken = true;
        try {
            const resp = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=refresh_token`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'apikey': SUPABASE_KEY
                },
                body: JSON.stringify({ refresh_token: refreshToken })
            });

            if (!resp.ok) return;
            const dados = await resp.json();
            if (dados.access_token) {
                localStorage.setItem('tokenEstoque', dados.access_token);
            }
            if (dados.refresh_token) {
                localStorage.setItem('refreshTokenEstoque', dados.refresh_token);
            }
        } catch (err) {
            console.warn('Não foi possível renovar o token agora:', err);
        } finally {
            renovandoToken = false;
        }
    }

    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
            renovarTokenEstoqueSilencioso();
        }
    });

    setInterval(renovarTokenEstoqueSilencioso, 30 * 60 * 1000);
})();

const GROQ_API_URL = 'https://api.groq.com/openai/v1/chat/completions';
const GROQ_MODEL = 'openai/gpt-oss-20b';
const GROQ_MAX_TOKENS = 1300;
const GROQ_API_KEY = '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';


function injetarEstilosGroq() {
    if (document.getElementById('estilo-ia-groq')) return;

    const style = document.createElement('style');
    style.id = 'estilo-ia-groq';
    style.textContent = `
        #btn-analisar-groq {
            position: fixed;
            right: 18px;
            bottom: 18px;
            z-index: 9990;
            background: #1e293b;
            color: #f8fafc;
            border: 1px solid #d69b35;
            padding: 10px 14px;
            border-radius: 8px;
            cursor: pointer;
            font: 700 13px/1.2 Arial, sans-serif;
            box-shadow: 0 8px 20px rgba(15, 23, 42, 0.28);
            transition: transform 0.15s ease, background 0.15s ease;
        }
        #btn-analisar-groq:hover {
            background: #0f172a;
            transform: translateY(-1px);
        }

        #modal-ia-groq {
            position: fixed;
            inset: 0;
            background: rgba(15, 23, 42, 0.68);
            display: none;
            align-items: center;
            justify-content: center;
            z-index: 9999;
            padding: 16px;
        }
        #modal-ia-groq .groq-caixa {
            background: #ffffff;
            color: #1e293b;
            max-width: 880px;
            width: 100%;
            max-height: 88vh;
            display: flex;
            flex-direction: column;
            border-radius: 10px;
            overflow: hidden;
            box-shadow: 0 24px 48px rgba(0, 0, 0, 0.35);
            border: 1px solid #cbd5e1;
        }
        #modal-ia-groq .groq-topo {
            display: flex;
            justify-content: space-between;
            align-items: center;
            gap: 10px;
            flex-wrap: wrap;
            padding: 12px 16px;
            background: #1e293b;
            color: #ffffff;
            border-bottom: 3px solid #d69b35;
        }
        #modal-ia-groq .groq-titulo {
            font: 700 15px/1.3 Arial, sans-serif;
        }
        #modal-ia-groq .groq-acoes {
            display: flex;
            gap: 8px;
            align-items: center;
        }
        #modal-ia-groq .groq-btn {
            border: 0;
            padding: 7px 12px;
            border-radius: 6px;
            cursor: pointer;
            font: 700 12px/1 Arial, sans-serif;
        }
        #modal-ia-groq .groq-btn-imprimir {
            background: #d69b35;
            color: #0f172a;
        }
        #modal-ia-groq .groq-btn-fechar {
            background: #475569;
            color: #ffffff;
        }
        #modal-ia-groq .groq-corpo {
            padding: 18px 20px;
            overflow-y: auto;
            background: #f8fafc;
            flex: 1;
        }
        #modal-ia-groq #conteudo-modal-groq {
            white-space: pre-wrap;
            font: 13.5px/1.65 "Segoe UI", Arial, sans-serif;
            color: #1e293b;
            background: #ffffff;
            border: 1px solid #e2e8f0;
            border-radius: 8px;
            padding: 16px;
            margin: 0;
        }
    `;
    document.head.appendChild(style);
}

function coletarProdutosDaTela() {
    const linhas = Array.from(document.querySelectorAll('tbody tr'));
    return linhas.map((tr) => {
        const colunas = Array.from(tr.querySelectorAll('td'));
        const produto = (
            tr.querySelector('.col-produto')?.textContent ||
            colunas[0]?.textContent ||
            ''
        ).trim();
        const qtdTexto = (
            tr.querySelector('.col-qtd')?.textContent ||
            colunas[1]?.textContent ||
            '0'
        ).replace(/[^\d.-]/g, '');

        return {
            produto,
            quantidade: Number(qtdTexto) || 0,
            estoque_minimo: 30,
            validade: '-'
        };
    }).filter((item) => item.produto);
}

function interpretarValidadeDetalhada(validadeBruta) {
    if (!validadeBruta || /indet[er]{2,}minado/i.test(String(validadeBruta).trim())) {
        return { status: 'indeterminado', diasRestantes: null, dataFormatada: 'Indeterminado' };
    }

    const s = String(validadeBruta).trim();
    let ano, mes, dia;

    let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) {
        ano = Number(m[1]);
        mes = Number(m[2]);
        dia = Number(m[3]);
    } else {
        m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
        if (!m) return { status: 'indeterminado', diasRestantes: null, dataFormatada: s };
        dia = Number(m[1]);
        mes = Number(m[2]);
        ano = Number(m[3]);
        if (ano < 100) ano += 2000;
    }

    const dtValidade = new Date(ano, mes - 1, dia);
    if (Number.isNaN(dtValidade.getTime())) {
        return { status: 'indeterminado', diasRestantes: null, dataFormatada: s };
    }

    const hoje = new Date();
    hoje.setHours(0, 0, 0, 0);
    dtValidade.setHours(0, 0, 0, 0);

    const diffDias = Math.round((dtValidade - hoje) / 86400000);
    const dataFormatada = dtValidade.toLocaleDateString('pt-BR');

    if (diffDias < 0) {
        return { status: 'vencido', diasRestantes: diffDias, dataFormatada };
    }
    if (diffDias <= 30) {
        return { status: 'vence_em_breve', diasRestantes: diffDias, dataFormatada };
    }
    return { status: 'ok', diasRestantes: diffDias, dataFormatada };
}

async function obterDadosCompletosEstoque(listaProdutos = []) {
    if (Array.isArray(listaProdutos) && listaProdutos.length > 0) {
        return { produtos: listaProdutos, lotes: [], movimentacoes: [] };
    }

    if (typeof SUPABASE_URL === 'undefined' || typeof SUPABASE_KEY === 'undefined') {
        return { produtos: coletarProdutosDaTela(), lotes: [], movimentacoes: [] };
    }

    const authToken = localStorage.getItem('tokenEstoque') || SUPABASE_KEY;
    const headers = {
        apikey: SUPABASE_KEY,
        Authorization: `Bearer ${authToken}`
    };

    const agora = new Date();
    const inicioMes = new Date(agora.getFullYear(), agora.getMonth(), 1).toISOString();

    try {
        const [rProd, rLotes, rMovs] = await Promise.all([
            fetch(`${SUPABASE_URL}/rest/v1/produtos?select=*&order=id.desc`, { method: 'GET', headers }),
            fetch(`${SUPABASE_URL}/rest/v1/lotes_produto?select=produto_id,numero_lote,validade,quantidade_atual&order=id.asc`, { method: 'GET', headers }),
            fetch(`${SUPABASE_URL}/rest/v1/movimentacoes_estoque?select=tipo,quantidade,detalhe,created_at&created_at=gte.${encodeURIComponent(inicioMes)}&order=id.desc&limit=400`, { method: 'GET', headers })
        ]);

        const produtos = rProd.ok ? await rProd.json() : coletarProdutosDaTela();
        const lotes = rLotes.ok ? await rLotes.json() : [];
        const movimentacoes = rMovs.ok ? await rMovs.json() : [];

        return {
            produtos: Array.isArray(produtos) ? produtos : coletarProdutosDaTela(),
            lotes: Array.isArray(lotes) ? lotes : [],
            movimentacoes: Array.isArray(movimentacoes) ? movimentacoes : []
        };
    } catch (err) {
        console.warn('Falha ao buscar dados completos no Supabase, usando tela:', err);
        return { produtos: coletarProdutosDaTela(), lotes: [], movimentacoes: [] };
    }
}

function montarResumoEstoqueParaIA({ produtos = [], lotes = [], movimentacoes = [] }) {
    const mapaLotesPorProduto = new Map();
    for (const lote of lotes) {
        const pid = String(lote.produto_id ?? '').trim();
        if (!pid) continue;
        const lista = mapaLotesPorProduto.get(pid) || [];
        lista.push({
            lote: lote.numero_lote || '-',
            qtdLote: Number(lote.quantidade_atual ?? 0),
            validadeInfo: interpretarValidadeDetalhada(lote.validade)
        });
        mapaLotesPorProduto.set(pid, lista);
    }

    const saidasPorProduto = new Map();
    const norm = (v) => String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();

    for (const mov of movimentacoes) {
        const detRaw = String(mov.detalhe || '');
        const det = norm(detRaw);
        const tipo = norm(mov.tipo);
        if (det.includes('pendente') || tipo.includes('pendente') || detRaw.includes('"depois"') || detRaw.includes('"antes"')) {
            continue;
        }
        const ehSaida = tipo.includes('saida') || tipo.includes('retir') || tipo.includes('entrega') || /^saida\b/.test(det);
        if (!ehSaida) continue;

        const mDoisPontos = det.match(/:\s*(\d+)\b/);
        const qtd = mDoisPontos ? Number(mDoisPontos[1]) : (Number(mov.quantidade ?? mov.qtd ?? 0) || 0);
        const mAspas = detRaw.match(/"([^"]+)"/);
        if (mAspas && qtd > 0) {
            const chave = norm(mAspas[1]);
            saidasPorProduto.set(chave, (saidasPorProduto.get(chave) || 0) + qtd);
        }
    }

    const zerados = [];
    const estoqueBaixo = [];
    const alertasValidade = [];

    for (const it of produtos) {
        const nome = it.produto || '-';
        const qtd = Number(it.quantidade ?? 0);
        const min = Number(it.estoque_minimo ?? 30);
        const falta = Math.max(min - qtd, 0);
        const giroSaidasMes = saidasPorProduto.get(norm(nome)) || 0;
        const lotesDoItem = mapaLotesPorProduto.get(String(it.id ?? '').trim()) || [];
        const resumoLotes = lotesDoItem.map((l) => `${l.lote} (${l.qtdLote}, val: ${l.validadeInfo.dataFormatada})`);

        if (qtd <= 0) {
            zerados.push({ produto: nome, qtd, min, falta, giroSaidasMes, lotes: resumoLotes });
        } else if (qtd <= min) {
            estoqueBaixo.push({ produto: nome, qtd, min, falta, giroSaidasMes, lotes: resumoLotes });
        }

        if (lotesDoItem.length > 0) {
            for (const l of lotesDoItem) {
                if (l.validadeInfo.status === 'vencido' || l.validadeInfo.status === 'vence_em_breve') {
                    alertasValidade.push({
                        produto: nome,
                        lote: l.lote,
                        qtdLote: l.qtdLote,
                        statusValidade: l.validadeInfo.status,
                        diasRestantes: l.validadeInfo.diasRestantes,
                        validade: l.validadeInfo.dataFormatada
                    });
                }
            }
        } else {
            const valItem = interpretarValidadeDetalhada(it.validade_lote_ativa ?? it.validade);
            if (valItem.status === 'vencido' || valItem.status === 'vence_em_breve') {
                alertasValidade.push({
                    produto: nome,
                    lote: it.numero_lote || '-',
                    qtdLote: qtd,
                    statusValidade: valItem.status,
                    diasRestantes: valItem.diasRestantes,
                    validade: valItem.dataFormatada
                });
            }
        }
    }

    const topGiroSaidas = [...saidasPorProduto.entries()]
        .map(([chave, totalSaida]) => {
            const prodMatch = produtos.find((p) => norm(p.produto) === chave);
            return {
                produto: prodMatch?.produto || chave,
                saidasMes: totalSaida,
                saldoAtual: Number(prodMatch?.quantidade ?? 0),
                minimo: Number(prodMatch?.estoque_minimo ?? 30)
            };
        })
        .sort((a, b) => b.saidasMes - a.saidasMes)
        .slice(0, 12);

    return {
        orgao: 'Secretaria Municipal de Assistência Social — Londrina/PR',
        resumoGeral: {
            totalProdutos: produtos.length,
            totalZerados: zerados.length,
            totalEstoqueBaixo: estoqueBaixo.length,
            totalAlertasValidade: alertasValidade.length,
            entradasMes: typeof totalEntradasMes !== 'undefined' ? totalEntradasMes : 0,
            saidasMes: typeof totalSaidasMes !== 'undefined' ? totalSaidasMes : 0
        },
        zerados: zerados.slice(0, 20),
        estoqueBaixo: estoqueBaixo.slice(0, 25),
        alertasValidade: alertasValidade.slice(0, 25),
        topGiroSaidas
    };
}

function imprimirRelatorioGroq() {
    const texto = document.getElementById('conteudo-modal-groq')?.textContent || '';
    if (!texto.trim()) return;

    const janela = window.open('', '_blank', 'width=880,height=720');
    if (!janela) {
        alert('Permita pop-ups no navegador para imprimir o relatório.');
        return;
    }

    const escaped = texto
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
    const resp = localStorage.getItem('usuarioNome') || '-';
    const dataHora = new Date().toLocaleString('pt-BR');

    janela.document.write(`<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <title>Relatório do Estoque — Assistência Social (Londrina)</title>
  <style>
    @page { size: A4 portrait; margin: 12mm; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: "Segoe UI", Arial, sans-serif;
      color: #1e293b;
      background: #ffffff;
    }
    .topo {
      background: #1e293b;
      color: #ffffff;
      padding: 12px 16px;
      border-radius: 6px;
      border-bottom: 3px solid #d69b35;
      margin-bottom: 14px;
    }
    .topo h1 {
      margin: 0 0 4px 0;
      font-size: 16px;
    }
    .topo span {
      font-size: 11.5px;
      color: #cbd5e1;
    }
    pre {
      white-space: pre-wrap;
      font-family: "Segoe UI", Arial, sans-serif;
      font-size: 12.5px;
      line-height: 1.55;
      margin: 0;
      padding: 14px;
      border: 1px solid #cbd5e1;
      border-radius: 6px;
    }
    .barra-print {
      margin-top: 14px;
    }
    .barra-print button {
      background: #d69b35;
      color: #0f172a;
      border: 0;
      padding: 8px 14px;
      border-radius: 6px;
      font-weight: 700;
      cursor: pointer;
    }
    @media print {
      .barra-print { display: none !important; }
    }
  </style>
</head>
<body>
  <div class="topo">
    <h1>Relatório Detalhado do Estoque — Assistência Social (Londrina/PR)</h1>
    <span>Gerado em ${dataHora} • Responsável: ${resp}</span>
  </div>
  <pre>${escaped}</pre>
  <div class="barra-print">
    <button onclick="window.print()">Imprimir / Salvar PDF</button>
  </div>
</body>
</html>`);
    janela.document.close();
}

function exibirModalAnaliseGroq(texto) {
    injetarEstilosGroq();

    let modal = document.getElementById('modal-ia-groq');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'modal-ia-groq';
        modal.innerHTML = `
            <div class="groq-caixa">
                <div class="groq-topo">
                    <span class="groq-titulo">Relatório do Estoque — I.A Assistência Social (Londrina)</span>
                    <div class="groq-acoes">
                        <button type="button" id="imprimir-modal-groq" class="groq-btn groq-btn-imprimir">Imprimir</button>
                        <button type="button" id="fechar-modal-groq" class="groq-btn groq-btn-fechar">Fechar</button>
                    </div>
                </div>
                <div class="groq-corpo">
                    <pre id="conteudo-modal-groq"></pre>
                </div>
            </div>
        `;
        document.body.appendChild(modal);

        modal.addEventListener('click', (e) => {
            if (e.target === modal || e.target.id === 'fechar-modal-groq') {
                modal.style.display = 'none';
            }
        });

        document.getElementById('imprimir-modal-groq')?.addEventListener('click', imprimirRelatorioGroq);
    }

    const alvo = document.getElementById('conteudo-modal-groq');
    if (alvo) alvo.textContent = texto;
    modal.style.display = 'flex';
}

async function analisarEstoqueComGroq(listaProdutos = []) {
    const apiKey = (GROQ_API_KEY || window.GROQ_API_KEY || '').trim();
    if (!apiKey || apiKey === 'gsk_coloque_sua_chave_aqui') {
        exibirModalAnaliseGroq('Preencha a variável GROQ_API_KEY no arquivo js/ia_groq.js.');
        return;
    }

    exibirModalAnaliseGroq('Montando relatório do estoque da Assistência Social (Londrina)...');
    const dadosCompletos = await obterDadosCompletosEstoque(listaProdutos);
    const resumo = montarResumoEstoqueParaIA(dadosCompletos);

    try {
        const resp = await fetch(GROQ_API_URL, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${apiKey}`
            },
            body: JSON.stringify({
                model: GROQ_MODEL,
                temperature: 0.2,
                max_tokens: GROQ_MAX_TOKENS,
                messages: [
                    {
                        role: 'system',
                        content: [
                            'Você é um gestor de almoxarifado e controle de estoque da Secretaria Municipal de Assistência Social de Londrina/PR. Analise os dados sob a ótica do serviço público e do atendimento socioassistencial às unidades e serviços da rede (como CRAS, CREAS, unidades de acolhimento e atendimentos emergenciais), nunca como comércio ou varejo. Escreva em português do Brasil, de forma clara, objetiva e detalhada, sem enrolação, estruturado nestas seções:',
                            '1. VISÃO GERAL (ASSISTÊNCIA SOCIAL — LONDRINA): apresente os totais de itens, zerados, estoque baixo, alertas de validade, balanço de entradas vs. saídas/entregas do mês e o impacto imediato no abastecimento das unidades.',
                            '2. ITENS ZERADOS E RISCO DE DESABASTECIMENTO: liste cada item zerado ou crítico com saldo atual, mínimo, falta estimada (+X), saídas no mês e o impacto direto no atendimento à população/unidades.',
                            '3. ESTOQUE BAIXO E GIRO MENSAL: detalhe os itens abaixo do mínimo cruzando com o volume de saídas/entregas do mês para apontar quais itens correm maior risco de esgotar primeiro.',
                            '4. CONTROLE DE LOTES E VALIDADES: detalhe lotes vencidos ou vencendo em até 30 dias (produto, lote, quantidade no lote, validade e dias restantes/atraso), reforçando a necessidade de bloquear/segregar lote vencido para não ir para entrega e priorizar o que vence em breve quando aplicável.',
                            '5. PLANO DE AÇÃO RECOMENDADO: liste ações práticas por ordem de prioridade para reposição, bloqueio/retirada de lotes críticos e garantia do atendimento socioassistencial.'
                        ].join('\n')
                    },
                    {
                        role: 'user',
                        content: `Dados completos do estoque:\n${JSON.stringify(resumo)}`
                    }
                ]
            })
        });

        const dados = await resp.json();
        if (!resp.ok) {
            throw new Error(dados.error?.message || `Erro HTTP ${resp.status}`);
        }

        const respostaIA = dados.choices?.[0]?.message?.content || 'Sem resposta.';
        exibirModalAnaliseGroq(respostaIA);
        return respostaIA;
    } catch (err) {
        console.error('Erro ao chamar Groq:', err);
        exibirModalAnaliseGroq(`Erro ao consultar a Groq: ${err.message}`);
    }
}

function inserirBotaoAnaliseGroq() {
    if (document.getElementById('btn-analisar-groq')) return;
    injetarEstilosGroq();

    const botao = document.createElement('button');
    botao.id = 'btn-analisar-groq';
    botao.type = 'button';
    botao.textContent = 'IA Estoque (Groq)';
    botao.addEventListener('click', () => analisarEstoqueComGroq());

    document.body.appendChild(botao);
}

window.analisarEstoqueComGroq = analisarEstoqueComGroq;

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', inserirBotaoAnaliseGroq);
} else {
    inserirBotaoAnaliseGroq();
}
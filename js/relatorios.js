function iniciarRelatorioEstoque() {
    const btnRelatorio = document.getElementById('btn-relatorio');
    if (!btnRelatorio) return;

    const LIMITE_ULTIMOS_30 = 30;
    let modalRelatorio = document.getElementById('modal-relatorio-estoque');
    let dadosRelatorioAtuais = [];
    let indiceProdutosPorNome = new Map();

    function obterTokenRelatorio() {
        return (typeof token !== 'undefined' && token) ||
            localStorage.getItem('token') ||
            localStorage.getItem('authToken') ||
            (typeof SUPABASE_KEY !== 'undefined' ? SUPABASE_KEY : '');
    }

    function obterIdentificadorUsuarioRelatorio() {
        const candidatos = [
            (typeof userName !== 'undefined' ? userName : ''),
            (typeof usuario !== 'undefined' ? usuario : ''),
            (typeof responsavel !== 'undefined' ? responsavel : ''),
            localStorage.getItem('userName'),
            localStorage.getItem('usuario'),
            localStorage.getItem('responsavel'),
            localStorage.getItem('nomeUsuario'),
            localStorage.getItem('nome'),
            localStorage.getItem('email'),
            localStorage.getItem('userEmail')
        ];

        for (const val of candidatos) {
            if (typeof val === 'string' && val.trim()) {
                return val.trim();
            }
            if (val && typeof val === 'object') {
                const campo = val.nome || val.name || val.usuario || val.responsavel || val.email || '';
                if (String(campo).trim()) return String(campo).trim();
            }
        }
        return '';
    }

    async function ehAprovadorSaidaNoBanco() {
        if (typeof window.ehAprovadorSaida === 'function') {
            try {
                const res = await window.ehAprovadorSaida();
                if (typeof res === 'boolean') return res;
            } catch (e) {
                console.error('Erro ao executar window.ehAprovadorSaida:', e);
            }
        }
        return false;
    }

    function escaparHtml(texto) {
        return String(texto ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');
    }

    function normalizarChaveMaterial(nome) {
        if (typeof normalizarTextoProduto === 'function') {
            return normalizarTextoProduto(nome);
        }
        return String(nome ?? '').trim().toLowerCase();
    }

    function analisarValidade(validadeStr) {
        if (!validadeStr || /indeterminado/i.test(String(validadeStr))) {
            return { vencido: false, texto: 'Indeterminado', diasVencido: 0 };
        }

        const limpo = String(validadeStr).trim();
        let dia, mes, ano;

        const matchBR = limpo.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/);
        const matchISO = limpo.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})$/);

        if (matchBR) {
            dia = Number(matchBR[1]);
            mes = Number(matchBR[2]);
            ano = Number(matchBR[3]);
            if (ano < 100) ano += 2000;
        } else if (matchISO) {
            ano = Number(matchISO[1]);
            mes = Number(matchISO[2]);
            dia = Number(matchISO[3]);
        } else {
            return { vencido: false, texto: limpo, diasVencido: 0 };
        }

        const data = new Date(ano, mes - 1, dia);

        if (
            data.getFullYear() !== ano ||
            data.getMonth() !== mes - 1 ||
            data.getDate() !== dia
        ) {
            return { vencido: false, texto: limpo, diasVencido: 0 };
        }

        data.setHours(0, 0, 0, 0);

        const hoje = new Date();
        hoje.setHours(0, 0, 0, 0);

        const dias = Math.floor((hoje - data) / 86400000);

        return {
            vencido: dias > 0,
            texto: data.toLocaleDateString('pt-BR'),
            diasVencido: dias
        };
    }

    function classificarItemEstoque(item) {
        const qtd = Number(item.quantidade ?? 0);
        const minimo = Number(item.estoque_minimo ?? 30);
        const status = String(item.status || 'ativo').toLowerCase().trim();

        if (qtd <= 0 || status === 'inativo' || status === 'comprar') {
            return {
                label: 'Comprar',
                badgeClasse: 'baixo',
                precisaReposicao: true,
                falta: Math.max(minimo - qtd, 1)
            };
        }

        if (qtd <= minimo) {
            return {
                label: 'Estoque Baixo',
                badgeClasse: 'baixo',
                precisaReposicao: true,
                falta: Math.max(minimo - qtd, 0)
            };
        }

        return {
            label: 'Normal',
            badgeClasse: 'normal',
            precisaReposicao: false,
            falta: 0
        };
    }

    function montarMapaLotesDeLinhas(linhas) {
        const mapa = new Map();
        if (!Array.isArray(linhas)) return mapa;

        linhas.forEach((lote) => {
            const pid = String(lote.produto_id ?? lote.id_produto ?? '').trim();
            if (!pid) return;
            const atual = mapa.get(pid) || [];
            const numLote = String(
                lote.numero_lote ?? lote.lote ?? lote.lote_numero ?? lote.codigo_lote ?? ''
            ).trim();
            const valLote = String(lote.validade ?? lote.data_validade ?? '').trim();
            const qtdLote = Number(lote.quantidade_atual ?? lote.quantidade ?? 0);
            if (numLote || valLote) {
                const rotulo = `${numLote || `Lote #${lote.id}`}${qtdLote > 0 ? ` (${qtdLote})` : ''}${valLote ? ` • Val: ${valLote}` : ''}`;
                atual.push({
                    numeroLote: numLote,
                    validade: valLote,
                    rotulo
                });
            }
            mapa.set(pid, atual);
        });
        return mapa;
    }

    async function carregarMapaLotesRelatorio() {
        try {
            const authToken = obterTokenRelatorio();
            const resp = await fetch(
                `${SUPABASE_URL}/rest/v1/lotes_produto?select=*&order=id.desc&limit=${LIMITE_ULTIMOS_30}`,
                {
                    headers: {
                        apikey: SUPABASE_KEY,
                        Authorization: `Bearer ${authToken}`
                    }
                }
            );
            if (!resp.ok) return new Map();
            const linhas = await resp.json();
            return montarMapaLotesDeLinhas(linhas);
        } catch (e) {
            console.error('Erro ao buscar lotes para o relatório:', e);
            return new Map();
        }
    }

    function reconstruirIndiceProdutos() {
        const novoIndice = new Map();
        if (!Array.isArray(dadosRelatorioAtuais)) {
            indiceProdutosPorNome = novoIndice;
            return;
        }

        for (const prod of dadosRelatorioAtuais) {
            const chave = normalizarChaveMaterial(prod.produto);
            if (!chave) continue;

            const entry = novoIndice.get(chave) || {
                estoqueAtual: 0,
                lotesDetalhados: [],
                lotesSet: new Set(),
                unMedida: ''
            };

            entry.estoqueAtual += Number(prod.quantidade ?? 0);
            if (Array.isArray(prod.lotes_detalhados)) {
                entry.lotesDetalhados.push(...prod.lotes_detalhados);
            }
            const loteUnico = String(prod.lote_resumo || prod.numero_lote || '').trim();
            if (loteUnico) {
                loteUnico.split('•').map((s) => s.trim()).filter(Boolean).forEach((parte) => entry.lotesSet.add(parte));
            }
            if (!entry.unMedida && prod.un_medida) {
                entry.unMedida = prod.un_medida;
            }
            novoIndice.set(chave, entry);
        }

        indiceProdutosPorNome = novoIndice;
    }

    function garantirEstilosRelatorio() {
        if (document.getElementById('estilos-relatorio-gerencial')) return;

        const style = document.createElement('style');
        style.id = 'estilos-relatorio-gerencial';

        style.textContent = `
            #modal-relatorio-estoque {
                position: fixed;
                inset: 0;
                z-index: 99999;
                display: none;
                align-items: flex-start;
                justify-content: center;
                padding: 25px;
                overflow-y: auto;
                background: rgba(15, 23, 42, .75);
                backdrop-filter: blur(5px);
                font-family: Arial, Helvetica, sans-serif;
                color: #263449;
            }

            #modal-relatorio-estoque * {
                box-sizing: border-box;
            }

            #modal-relatorio-estoque .modal-relatorio-caixa {
                width: 100%;
                max-width: 1250px;
                background: #f4f6fa;
                border-radius: 18px;
                overflow: hidden;
                box-shadow: 0 20px 70px rgba(0,0,0,.25);
            }

            #modal-relatorio-estoque .modal-relatorio-topo {
                background: #202b3a;
                color: white;
                padding: 28px 35px;
                display: flex;
                justify-content: space-between;
                align-items: center;
                gap: 20px;
                border-bottom: 5px solid #d69b35;
            }

            #modal-relatorio-estoque .relatorio-selo {
                display: inline-block;
                color: #f4c66e;
                border: 1px solid #92713a;
                background: rgba(214,155,53,.12);
                padding: 8px 13px;
                border-radius: 30px;
                font-size: 10px;
                font-weight: bold;
                letter-spacing: 2px;
            }

            #modal-relatorio-estoque .modal-relatorio-topo h2 {
                font-size: 28px;
                margin: 15px 0 9px;
                color: white;
            }

            #modal-relatorio-estoque .relatorio-meta {
                display: flex;
                flex-wrap: wrap;
                gap: 9px;
                color: #cbd5e1;
                font-size: 12px;
            }

            #modal-relatorio-estoque .relatorio-aviso-limite {
                margin: 0 0 14px;
                padding: 10px 14px;
                border-radius: 8px;
                background: #fffbeb;
                border: 1px solid #f59e0b;
                color: #92400e;
                font-size: 12px;
                font-weight: 600;
            }

            #modal-relatorio-estoque .relatorio-acoes-topo {
                display: flex;
                gap: 10px;
                flex-wrap: wrap;
            }

            #modal-relatorio-estoque .relatorio-acoes-topo button {
                border: none;
                border-radius: 8px;
                padding: 12px 17px;
                cursor: pointer;
                font-weight: bold;
            }

            #modal-relatorio-estoque .btn-relatorio-imprimir {
                background: #d69b35;
                color: #202b3a;
            }

            #modal-relatorio-estoque .btn-relatorio-fechar {
                background: #39485c;
                color: white;
            }

            #modal-relatorio-estoque .relatorio-conteudo {
                padding: 28px;
            }

            #modal-relatorio-estoque .relatorio-secao-titulo {
                margin: 28px 0 15px;
                display: flex;
                align-items: center;
                justify-content: space-between;
                gap: 12px;
            }

            #modal-relatorio-estoque .relatorio-secao-titulo h3 {
                margin: 0;
                font-size: 17px;
                color: #253449;
            }

            #modal-relatorio-estoque .relatorio-secao-titulo small {
                color: #718096;
            }

            #modal-relatorio-estoque .relatorio-resumo-grid {
                display: grid;
                grid-template-columns: repeat(5, minmax(0, 1fr));
                gap: 14px;
            }

            #modal-relatorio-estoque .relatorio-kpi {
                background: white;
                padding: 20px;
                border-radius: 12px;
                border: 1px solid #e4e9f0;
                border-top: 4px solid #64748b;
                box-shadow: 0 4px 12px rgba(30,41,59,.04);
                min-width: 0;
            }

            #modal-relatorio-estoque .relatorio-kpi span {
                display: block;
                font-size: 10px;
                font-weight: bold;
                color: #718096;
                text-transform: uppercase;
                letter-spacing: .5px;
            }

            #modal-relatorio-estoque .relatorio-kpi strong {
                display: block;
                font-size: 30px;
                margin: 12px 0 6px;
                color: #263449;
                overflow-wrap: anywhere;
            }

            #modal-relatorio-estoque .relatorio-kpi small {
                font-size: 11px;
                color: #8995a5;
            }

            #modal-relatorio-estoque .destaque-ok { border-top-color: #16a36a; }
            #modal-relatorio-estoque .destaque-alerta { border-top-color: #e99a27; }
            #modal-relatorio-estoque .destaque-aviso { border-top-color: #dc4444; }
            #modal-relatorio-estoque .destaque-azul { border-top-color: #3985d6; }

            #modal-relatorio-estoque .relatorio-bloco {
                background: white;
                border: 1px solid #e4e9f0;
                border-radius: 13px;
                padding: 22px;
                margin-top: 20px;
                box-shadow: 0 4px 12px rgba(30,41,59,.035);
            }

            #modal-relatorio-estoque .bloco-cabecalho {
                display: flex;
                justify-content: space-between;
                align-items: center;
                gap: 12px;
                border-bottom: 1px solid #e8edf3;
                padding-bottom: 15px;
                margin-bottom: 17px;
            }

            #modal-relatorio-estoque .bloco-cabecalho h3 {
                margin: 0;
                font-size: 16px;
                color: #27364a;
            }

            #modal-relatorio-estoque .bloco-cabecalho small {
                color: #778397;
            }

            #modal-relatorio-estoque .bloco-reposicao-alerta { border-left: 4px solid #e99a27; }
            #modal-relatorio-estoque .bloco-vencidos-alerta { border-left: 4px solid #dc4444; }

            #modal-relatorio-estoque .reposicao-grid,
            #modal-relatorio-estoque .vencidos-grid {
                display: grid;
                grid-template-columns: repeat(2, minmax(0, 1fr));
                gap: 13px;
            }

            #modal-relatorio-estoque .reposicao-card {
                padding: 17px;
                background: #fff9f0;
                border: 1px solid #f4dfbd;
                border-radius: 10px;
                break-inside: avoid;
            }

            #modal-relatorio-estoque .reposicao-card.zerado {
                background: #fff4ef;
                border-color: #f1c9b7;
            }

            #modal-relatorio-estoque .reposicao-topo,
            #modal-relatorio-estoque .vencido-topo {
                display: flex;
                justify-content: space-between;
                align-items: flex-start;
                gap: 12px;
            }

            #modal-relatorio-estoque .reposicao-topo strong,
            #modal-relatorio-estoque .vencido-topo strong {
                font-size: 13px;
                color: #29364a;
                overflow-wrap: anywhere;
            }

            #modal-relatorio-estoque .reposicao-tag {
                white-space: nowrap;
                background: #ffedbd;
                color: #885312;
                border-radius: 20px;
                padding: 6px 9px;
                font-size: 10px;
                font-weight: bold;
            }

            #modal-relatorio-estoque .reposicao-subinfo {
                display: flex;
                flex-wrap: wrap;
                gap: 12px;
                margin: 15px 0;
                color: #758196;
                font-size: 11px;
            }

            #modal-relatorio-estoque .reposicao-metricas {
                display: flex;
                flex-wrap: wrap;
                gap: 16px;
                padding-top: 12px;
                border-top: 1px solid #eadfcf;
                font-size: 11px;
                color: #667085;
            }

            #modal-relatorio-estoque .reposicao-metricas strong { color: #29364a; }

            #modal-relatorio-estoque .vencido-card {
                background: #fff6f6;
                border: 1px solid #f2d2d2;
                border-radius: 10px;
                padding: 17px;
                break-inside: avoid;
            }

            #modal-relatorio-estoque .vencido-id {
                display: block;
                font-size: 10px;
                color: #9b4b4b;
                margin-bottom: 7px;
                overflow-wrap: anywhere;
            }

            #modal-relatorio-estoque .vencido-badge {
                background: #fee2e2;
                color: #b42323;
                padding: 6px 9px;
                border-radius: 20px;
                font-size: 10px;
                font-weight: bold;
            }

            #modal-relatorio-estoque .vencido-data-destaque {
                margin-top: 15px;
                background: #feecec;
                border: 1px solid #f4d1d1;
                border-radius: 8px;
                padding: 12px;
                font-size: 12px;
                color: #923e3e;
            }

            #modal-relatorio-estoque .vencido-data-destaque strong { margin-left: 5px; }

            #modal-relatorio-estoque .vencido-rodape-info {
                display: flex;
                flex-wrap: wrap;
                justify-content: space-between;
                gap: 10px;
                margin-top: 13px;
                color: #788397;
                font-size: 11px;
            }

            #modal-relatorio-estoque .categoria-grid {
                display: grid;
                grid-template-columns: repeat(3, minmax(0, 1fr));
                gap: 12px;
            }

            #modal-relatorio-estoque .categoria-card {
                padding: 15px;
                background: #f8fafc;
                border: 1px solid #e6ebf1;
                border-radius: 10px;
                break-inside: avoid;
            }

            #modal-relatorio-estoque .categoria-card strong {
                display: block;
                font-size: 13px;
                color: #344256;
                overflow-wrap: anywhere;
            }

            #modal-relatorio-estoque .categoria-card small {
                display: block;
                color: #8490a1;
                margin-top: 6px;
                font-size: 11px;
            }

            #modal-relatorio-estoque .categoria-barra {
                height: 7px;
                background: #e5eaf1;
                border-radius: 10px;
                margin-top: 12px;
                overflow: hidden;
            }

            #modal-relatorio-estoque .categoria-barra span {
                display: block;
                height: 100%;
                background: #3985d6;
                border-radius: inherit;
            }

            #modal-relatorio-estoque .relatorio-filtros-inline {
                display: flex;
                gap: 10px;
                flex-wrap: wrap;
            }

            #modal-relatorio-estoque .relatorio-filtros-inline input,
            #modal-relatorio-estoque .relatorio-filtros-inline select {
                padding: 10px 12px;
                border: 1px solid #dce3ec;
                border-radius: 7px;
                background: white;
                color: #344256;
                font-size: 12px;
                min-width: 180px;
            }

            #modal-relatorio-estoque .relatorio-tabela-wrap {
                width: 100%;
                overflow-x: auto;
            }

            #modal-relatorio-estoque .relatorio-tabela {
                width: 100%;
                border-collapse: collapse;
                font-size: 11px;
                min-width: 920px;
            }

            #modal-relatorio-estoque .relatorio-tabela th {
                background: #263449;
                color: white;
                padding: 13px 10px;
                text-align: left;
                white-space: nowrap;
            }

            #modal-relatorio-estoque .relatorio-tabela td {
                padding: 12px 10px;
                border-bottom: 1px solid #edf0f4;
                color: #566477;
                vertical-align: middle;
            }

            #modal-relatorio-estoque .relatorio-tabela tbody tr:nth-child(even) { background: #f8fafc; }
            #modal-relatorio-estoque .relatorio-tabela tbody tr:hover { background: #edf4fc; }
            #modal-relatorio-estoque .relatorio-tabela td strong { color: #29364a; }

            #modal-relatorio-estoque .badge {
                display: inline-block;
                padding: 6px 9px;
                border-radius: 20px;
                font-size: 10px;
                font-weight: bold;
                white-space: nowrap;
            }

            #modal-relatorio-estoque .badge.baixo { background: #fff0d5; color: #a45d0b; }
            #modal-relatorio-estoque .badge.normal { background: #dcfce9; color: #167747; }
            #modal-relatorio-estoque .badge-validade-vencida { color: #b42323; font-weight: bold; }
            #modal-relatorio-estoque .linha-vencida { background: #fff3f3 !important; }

            #modal-relatorio-estoque .relatorio-vazio,
            #modal-relatorio-estoque .reposicao-msg-ok {
                padding: 22px;
                text-align: center;
                color: #718096;
                font-size: 13px;
            }

            #modal-relatorio-estoque .relatorio-rodape {
                padding: 22px;
                text-align: center;
                color: #8a96a6;
                font-size: 10px;
                border-top: 1px solid #e4e9f0;
            }

            @media(max-width: 900px) {
                #modal-relatorio-estoque .relatorio-resumo-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
                #modal-relatorio-estoque .categoria-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
            }

            @media(max-width: 600px) {
                #modal-relatorio-estoque { padding: 8px; }
                #modal-relatorio-estoque .modal-relatorio-topo { padding: 20px; flex-direction: column; align-items: flex-start; }
                #modal-relatorio-estoque .modal-relatorio-topo h2 { font-size: 23px; }
                #modal-relatorio-estoque .relatorio-conteudo { padding: 14px; }
                #modal-relatorio-estoque .relatorio-resumo-grid,
                #modal-relatorio-estoque .reposicao-grid,
                #modal-relatorio-estoque .vencidos-grid,
                #modal-relatorio-estoque .categoria-grid { grid-template-columns: 1fr; }
                #modal-relatorio-estoque .bloco-cabecalho { align-items: flex-start; flex-direction: column; }
                #modal-relatorio-estoque .relatorio-filtros-inline { width: 100%; flex-direction: column; }
                #modal-relatorio-estoque .relatorio-filtros-inline input,
                #modal-relatorio-estoque .relatorio-filtros-inline select { width: 100%; }
            }

            @media print {
                @page { size: A4 landscape; margin: 10mm; }
                body * { visibility: hidden !important; }
                #modal-relatorio-estoque, #modal-relatorio-estoque * { visibility: visible !important; }
                #modal-relatorio-estoque { position: absolute !important; display: block !important; inset: 0 !important; padding: 0 !important; overflow: visible !important; background: white !important; backdrop-filter: none !important; }
                #modal-relatorio-estoque .modal-relatorio-caixa { width: 100% !important; max-width: none !important; box-shadow: none !important; border-radius: 0 !important; overflow: visible !important; background: white !important; }
                #modal-relatorio-estoque .modal-relatorio-topo { padding: 18px 22px !important; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
                #modal-relatorio-estoque .relatorio-acoes-topo { display: none !important; }
                #modal-relatorio-estoque .relatorio-conteudo { padding: 15px 0 !important; }
                #modal-relatorio-estoque .relatorio-bloco,
                #modal-relatorio-estoque .relatorio-kpi,
                #modal-relatorio-estoque .reposicao-card,
                #modal-relatorio-estoque .vencido-card,
                #modal-relatorio-estoque .categoria-card { break-inside: avoid; box-shadow: none !important; }
                #modal-relatorio-estoque .relatorio-tabela-wrap { overflow: visible !important; }
                #modal-relatorio-estoque .relatorio-tabela { min-width: 0 !important; font-size: 9px !important; }
                #modal-relatorio-estoque .relatorio-tabela th { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
                #modal-relatorio-estoque .relatorio-tabela td,
                #modal-relatorio-estoque .relatorio-tabela th { padding: 7px 5px !important; }
                #modal-relatorio-estoque .relatorio-bloco { margin-top: 12px !important; padding: 15px !important; }
                #modal-relatorio-estoque .relatorio-rodape { padding: 12px; }
            }
        `;

        document.head.appendChild(style);
    }

    function garantirModalRelatorio() {
        if (modalRelatorio) return modalRelatorio;

        modalRelatorio = document.createElement('div');
        modalRelatorio.id = 'modal-relatorio-estoque';
        modalRelatorio.className = 'modal-relatorio-overlay';

        modalRelatorio.innerHTML = `
            <div class="modal-relatorio-caixa">
                <div class="modal-relatorio-topo">
                    <div>
                        <span class="relatorio-selo">RELATÓRIO GERENCIAL</span>
                        <h2>Relatório de Estoque</h2>
                        <div class="relatorio-meta" id="relatorio-meta"></div>
                    </div>

                    <div class="relatorio-acoes-topo">
                        <button type="button" id="btn-imprimir-relatorio"
                            class="btn-relatorio-imprimir">Imprimir / PDF</button>

                        <button type="button" id="btn-fechar-relatorio"
                            class="btn-relatorio-fechar">Fechar</button>
                    </div>
                </div>

                <div class="relatorio-conteudo" id="relatorio-conteudo"></div>
            </div>
        `;

        document.body.appendChild(modalRelatorio);

        modalRelatorio.addEventListener('click', (e) => {
            if (
                e.target === modalRelatorio ||
                e.target.id === 'btn-fechar-relatorio'
            ) {
                modalRelatorio.style.display = 'none';
            }

            if (e.target.id === 'btn-imprimir-relatorio') {
                window.print();
            }
        });

        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && modalRelatorio.style.display === 'flex') {
                modalRelatorio.style.display = 'none';
            }
        });

        return modalRelatorio;
    }

    function montarBlocoReposicao(lista) {
        if (!lista.length) {
            return `
                <div class="relatorio-bloco bloco-reposicao-ok">
                    <div class="bloco-cabecalho">
                        <h3>Reposição de Materiais</h3>
                        <small>Estoque regular (últimos ${LIMITE_ULTIMOS_30} produtos)</small>
                    </div>
                    <p class="reposicao-msg-ok">
                        Todos os produtos (entre os últimos ${LIMITE_ULTIMOS_30}) estão acima do limite mínimo.
                    </p>
                </div>
            `;
        }

        const cards = lista.map(item => {
            const qtd = Number(item.quantidade ?? 0);
            const minimo = Number(item.estoque_minimo ?? 30);
            const classif = classificarItemEstoque(item);

            return `
                <div class="reposicao-card ${qtd <= 0 ? 'zerado' : ''}">
                    <div class="reposicao-topo">
                        <strong>${escaparHtml(item.produto || '-')}</strong>
                        <span class="reposicao-tag">${classif.label}</span>
                    </div>

                    <div class="reposicao-subinfo">
                        <span>ID: ${escaparHtml(item.id ?? '-')}</span>
                        <span>Lote: ${escaparHtml(item.lote_resumo || item.numero_lote || '-')}</span>
                        <span>Categoria: ${escaparHtml(item.categoria || '-')}</span>
                        <span>Local: ${escaparHtml(item.localizacao || '-')}</span>
                    </div>

                    <div class="reposicao-metricas">
                        <span>Atual: <strong>${qtd}</strong></span>
                        <span>Mínimo: <strong>${minimo}</strong></span>
                        <span>Comprar: <strong>+${classif.falta}</strong></span>
                    </div>
                </div>
            `;
        }).join('');

        return `
            <div class="relatorio-bloco bloco-reposicao-alerta">
                <div class="bloco-cabecalho">
                    <h3>Lista de Reposição</h3>
                    <small>${lista.length} produto(s) entre os últimos ${LIMITE_ULTIMOS_30}</small>
                </div>

                <div class="reposicao-grid">${cards}</div>
            </div>
        `;
    }

    function montarBlocoVencidos(lista) {
        if (!lista.length) {
            return `
                <div class="relatorio-bloco">
                    <div class="bloco-cabecalho">
                        <h3>Controle de Validade</h3>
                        <small>Sem alertas (últimos ${LIMITE_ULTIMOS_30} produtos)</small>
                    </div>
                    <p class="reposicao-msg-ok">
                        Nenhum produto vencido entre os últimos ${LIMITE_ULTIMOS_30} registros.
                    </p>
                </div>
            `;
        }

        const cards = lista.map(item => {
            const validade = analisarValidade(item.validade);

            return `
                <div class="vencido-card">
                    <div class="vencido-topo">
                        <div>
                            <span class="vencido-id">ID: ${escaparHtml(item.id)}</span>
                            <strong>${escaparHtml(item.produto || '-')}</strong>
                        </div>
                        <span class="vencido-badge">VENCIDO</span>
                    </div>

                    <div class="vencido-data-destaque">
                        Validade:
                        <strong>${validade.texto}</strong>
                        <small>(${validade.diasVencido} dias expirado)</small>
                    </div>

                    <div class="vencido-rodape-info">
                        <span>Lote: <strong>${escaparHtml(item.lote_resumo || item.numero_lote || '-')}</strong></span>
                        <span>Quantidade: <strong>${Number(item.quantidade ?? 0)}</strong></span>
                        <span>Categoria: ${escaparHtml(item.categoria || '-')}</span>
                        <span>Local: ${escaparHtml(item.localizacao || '-')}</span>
                    </div>
                </div>
            `;
        }).join('');

        return `
            <div class="relatorio-bloco bloco-vencidos-alerta">
                <div class="bloco-cabecalho">
                    <h3>Produtos com Validade Expirada</h3>
                    <small>${lista.length} vencido(s) entre os últimos ${LIMITE_ULTIMOS_30}</small>
                </div>

                <div class="vencidos-grid">${cards}</div>
            </div>
        `;
    }

    function montarBlocoCategorias(lista, totalProdutos) {
        const categorias = {};

        lista.forEach(item => {
            const nome = String(item.categoria || 'Sem categoria').trim();
            if (!categorias[nome]) {
                categorias[nome] = { produtos: 0, unidades: 0 };
            }

            categorias[nome].produtos++;
            categorias[nome].unidades += Number(item.quantidade ?? 0);
        });

        const ordenadas = Object.entries(categorias)
            .sort((a, b) => b[1].produtos - a[1].produtos);

        if (!ordenadas.length) {
            return '';
        }

        const cards = ordenadas.map(([nome, dados]) => {
            const percentual = totalProdutos
                ? (dados.produtos / totalProdutos) * 100
                : 0;

            return `
                <div class="categoria-card">
                    <strong>${escaparHtml(nome)}</strong>
                    <small>
                        ${dados.produtos} produto(s) •
                        ${dados.unidades.toLocaleString('pt-BR')} unidades
                    </small>

                    <div class="categoria-barra">
                        <span style="width:${percentual.toFixed(1)}%"></span>
                    </div>
                </div>
            `;
        }).join('');

        return `
            <div class="relatorio-bloco">
                <div class="bloco-cabecalho">
                    <h3>Distribuição por Categoria</h3>
                    <small>${ordenadas.length} categoria(s) (últimos ${LIMITE_ULTIMOS_30} produtos)</small>
                </div>

                <div class="categoria-grid">${cards}</div>
            </div>
        `;
    }

    function montarHistoricoDeDados(historico) {
        if (!Array.isArray(historico) || !historico.length) {
            return `
                <div class="relatorio-bloco">
                    <div class="bloco-cabecalho">
                        <h3>Histórico de Alterações</h3>
                        <small>0 registros (limite: últimos ${LIMITE_ULTIMOS_30})</small>
                    </div>
                    <p class="relatorio-vazio">Nenhuma movimentação registrada.</p>
                </div>
            `;
        }

        const linhas = historico.map(reg => {
            const dataHora = reg.created_at ? new Date(reg.created_at).toLocaleString('pt-BR') : '-';
            const matchLote = String(reg.detalhe || '').match(/\[Lote:\s*([^\]]+)\]/i);
            const loteTexto = matchLote ? matchLote[1].trim() : '-';
            return `
                <tr>
                    <td>${escaparHtml(dataHora)}</td>
                    <td><strong>${escaparHtml(reg.usuario || 'Não identificado')}</strong></td>
                    <td>${escaparHtml(reg.tipo || '-')}</td>
                    <td><strong>${escaparHtml(loteTexto)}</strong></td>
                    <td>${escaparHtml(reg.detalhe || '-')}</td>
                </tr>
            `;
        }).join('');

        return `
            <div class="relatorio-bloco">
                <div class="bloco-cabecalho">
                    <h3>Histórico de Alterações</h3>
                    <small>Últimos ${historico.length} registro(s) (limitado aos últimos ${LIMITE_ULTIMOS_30})</small>
                </div>

                <div class="relatorio-tabela-wrap">
                    <table class="relatorio-tabela">
                        <thead>
                            <tr>
                                <th>Data / Hora</th>
                                <th>Responsável</th>
                                <th>Ação</th>
                                <th>Lote</th>
                                <th>Detalhamento</th>
                            </tr>
                        </thead>
                        <tbody>${linhas}</tbody>
                    </table>
                </div>
            </div>
        `;
    }

    function obterInfoProdutoPorMaterial(nomeMaterial) {
        const chave = normalizarChaveMaterial(nomeMaterial);
        if (!chave) {
            return { estoqueAtual: null, loteResumo: '-', lotesDetalhados: [], unMedida: '' };
        }

        const entry = indiceProdutosPorNome.get(chave);
        if (!entry) {
            return { estoqueAtual: null, loteResumo: '-', lotesDetalhados: [], unMedida: '' };
        }

        return {
            estoqueAtual: entry.estoqueAtual,
            loteResumo: entry.lotesSet.size ? [...entry.lotesSet].join(' • ') : '-',
            lotesDetalhados: entry.lotesDetalhados,
            unMedida: entry.unMedida
        };
    }

    function resolverLoteEntrega(reg, infoProd) {
        const loteDireto = String(
            reg.numero_lote ??
            reg.lote ??
            reg.lote_numero ??
            reg.codigo_lote ??
            reg.lote_selecionado ??
            ''
        ).trim();

        const validadeDireta = String(
            reg.validade ??
            reg.data_validade ??
            reg.validade_lote ??
            ''
        ).trim();

        if (loteDireto) {
            const matchLote = Array.isArray(infoProd.lotesDetalhados)
                ? infoProd.lotesDetalhados.find(
                    (l) => String(l.numeroLote || '').trim().toLowerCase() === loteDireto.toLowerCase()
                )
                : null;
            const valFinal = validadeDireta || (matchLote && matchLote.validade ? matchLote.validade : '');
            return valFinal ? `${loteDireto} • Val: ${valFinal}` : loteDireto;
        }

        if (validadeDireta) {
            return `Val: ${validadeDireta}`;
        }

        return infoProd.loteResumo || '-';
    }

    function normalizarEntregasUnidade(entregas, unidades) {
        const mapaUnidades = new Map();
        if (Array.isArray(unidades)) {
            unidades.forEach((u) => mapaUnidades.set(String(u.id), u.nome || `Unidade #${u.id}`));
        }

        return (Array.isArray(entregas) ? entregas : []).map((reg) => {
            const infoProd = obterInfoProdutoPorMaterial(reg.material);
            const unMedida = String(reg.unidade_medida || infoProd.unMedida || '').trim();
            const loteEntrega = resolverLoteEntrega(reg, infoProd);

            return {
                ...reg,
                unidadeNome: mapaUnidades.get(String(reg.unidade_id)) || `Unidade #${reg.unidade_id || '-'}`,
                competencia: reg.competencia || (reg.criado_em ? String(reg.criado_em).slice(0, 7) : 'Sem mês'),
                quantidade_entregue: Number(reg.quantidade_entregue ?? 0),
                unidade_medida: unMedida,
                lote_exibicao: loteEntrega || '-'
            };
        });
    }

    function montarBlocoSaidasPendentesDeDados(pendentes, unidades) {
        if (!Array.isArray(pendentes) || !pendentes.length) return '';

        const mapaUnidades = new Map(
            (Array.isArray(unidades) ? unidades : []).map((u) => [String(u.id), u.nome])
        );

        const linhas = pendentes.map((reg) => {
            const nomeUnidade = mapaUnidades.get(String(reg.unidade_id)) || `Unidade #${reg.unidade_id || '-'}`;
            const dataHora = reg.criado_em ? new Date(reg.criado_em).toLocaleString('pt-BR') : '-';
            return `
                <tr>
                    <td>#${escaparHtml(reg.id)}</td>
                    <td><strong>${escaparHtml(nomeUnidade)}</strong></td>
                    <td><strong>${escaparHtml(reg.material || '-')}</strong></td>
                    <td><strong>${Number(reg.quantidade_entregue ?? 0).toLocaleString('pt-BR')}</strong></td>
                    <td>${escaparHtml(reg.responsavel || '-')}</td>
                    <td>${escaparHtml(dataHora)}</td>
                    <td>
                        <button type="button" class="btn-confirmar-saida-pendente" data-id="${escaparHtml(reg.id)}" style="padding:6px 10px;border:0;border-radius:6px;background:#16a36a;color:#fff;font-weight:700;cursor:pointer;">Confirmar</button>
                    </td>
                </tr>
            `;
        }).join('');

        return `
            <div class="relatorio-bloco bloco-reposicao-alerta" id="bloco-saidas-pendentes">
                <div class="bloco-cabecalho">
                    <h3>Saídas Aguardando Confirmação</h3>
                    <small>${pendentes.length} pendente(s) (últimos ${LIMITE_ULTIMOS_30})</small>
                </div>
                <div class="relatorio-tabela-wrap">
                    <table class="relatorio-tabela">
                        <thead>
                            <tr>
                                <th>ID</th>
                                <th>Unidade</th>
                                <th>Material</th>
                                <th>Quantidade</th>
                                <th>Lançado por</th>
                                <th>Data / Hora</th>
                                <th>Ação</th>
                            </tr>
                        </thead>
                        <tbody>${linhas}</tbody>
                    </table>
                </div>
            </div>
        `;
    }

    function ativarBotoesConfirmarSaidaPendente(container) {
        if (!container) return;
        container.querySelectorAll('.btn-confirmar-saida-pendente').forEach((btn) => {
            btn.addEventListener('click', async () => {
                const idEntrega = btn.dataset.id;
                if (!idEntrega) return;

                btn.disabled = true;
                btn.textContent = 'Aprovando...';

                try {
                    if (typeof window.confirmarSaidaPendente === 'function') {
                        await window.confirmarSaidaPendente(idEntrega);
                    } else {
                        const authToken = obterTokenRelatorio();
                        const resp = await fetch(
                            `${SUPABASE_URL}/rest/v1/entregas_unidade?id=eq.${encodeURIComponent(idEntrega)}`,
                            {
                                method: 'PATCH',
                                headers: {
                                    'Content-Type': 'application/json',
                                    'apikey': SUPABASE_KEY,
                                    'Authorization': `Bearer ${authToken}`,
                                    'Prefer': 'return=representation'
                                },
                                body: JSON.stringify({
                                    status_aprovacao: 'aprovado',
                                    aprovado_por: obterIdentificadorUsuarioRelatorio() || 'Aprovador'
                                })
                            }
                        );
                        if (!resp.ok) {
                            throw new Error(`Erro HTTP ${resp.status}: ${await resp.text()}`);
                        }
                    }
                    await abrirRelatorio();
                } catch (err) {
                    console.error('Erro ao confirmar saída pendente:', err);
                    btn.disabled = false;
                    btn.textContent = 'Confirmar';
                }
            });
        });
    }

    function montarLinhasConsumoUnidade(lista) {
        if (!lista.length) {
            return `
                <tr>
                    <td colspan="7" class="relatorio-vazio">
                        Nenhuma entrega registrada para o filtro selecionado.
                    </td>
                </tr>
            `;
        }

        return lista.map((reg) => {
            const dataHora = reg.criado_em ? new Date(reg.criado_em).toLocaleString('pt-BR') : '-';
            const unTexto = reg.unidade_medida ? ` ${reg.unidade_medida}` : '';
            return `
                <tr>
                    <td><strong>${escaparHtml(reg.competencia)}</strong></td>
                    <td><strong>${escaparHtml(reg.unidadeNome)}</strong></td>
                    <td>${escaparHtml(reg.material || '-')}</td>
                    <td><strong>${escaparHtml(reg.lote_exibicao)}</strong></td>
                    <td><strong>${reg.quantidade_entregue.toLocaleString('pt-BR')}${escaparHtml(unTexto)}</strong></td>
                    <td>${escaparHtml(reg.responsavel || '-')}</td>
                    <td>${escaparHtml(dataHora)}</td>
                </tr>
            `;
        }).join('');
    }

    function montarDetalheUnidadeMaterial(lista) {
        if (!lista.length) {
            return `
                <tr>
                    <td colspan="9" class="relatorio-vazio">Nenhum consumo por unidade e material no recorte.</td>
                </tr>
            `;
        }

        const agrupado = new Map();
        const mesesRecorte = Math.max(new Set(lista.map((r) => r.competencia).filter(Boolean)).size, 1);

        lista.forEach((r) => {
            const comp = r.competencia || 'Sem mês';
            const uni = r.unidadeNome || '-';
            const mat = String(r.material || '-').trim();
            const chave = `${comp}||${uni}||${mat}`;

            const atual = agrupado.get(chave) || {
                competencia: comp,
                unidade: uni,
                material: mat,
                qtd: 0,
                entregas: 0,
                ultimaData: '',
                lotes: new Set()
            };
            atual.qtd += r.quantidade_entregue;
            atual.entregas += 1;
            if (r.lote_exibicao && r.lote_exibicao !== '-') {
                atual.lotes.add(r.lote_exibicao);
            }
            if (r.criado_em) {
                const tsAtual = atual.ultimaData ? new Date(atual.ultimaData).getTime() : 0;
                const tsNovo = new Date(r.criado_em).getTime();
                if (!isNaN(tsNovo) && tsNovo >= tsAtual) {
                    atual.ultimaData = r.criado_em;
                }
            }
            agrupado.set(chave, atual);
        });

        const linhas = [...agrupado.values()]
            .sort((a, b) => b.competencia.localeCompare(a.competencia) || b.qtd - a.qtd || a.unidade.localeCompare(b.unidade, 'pt-BR'));

        return linhas.map((item) => {
            const mediaMes = (item.qtd / mesesRecorte).toFixed(1);
            const sugestao = Math.ceil(item.qtd / mesesRecorte);
            const infoProd = obterInfoProdutoPorMaterial(item.material);
            const estoqueAtual = infoProd.estoqueAtual;
            const saldoTexto = estoqueAtual !== null ? estoqueAtual.toLocaleString('pt-BR') : '-';
            const classeSaldo = estoqueAtual !== null && estoqueAtual <= sugestao ? 'badge-validade-vencida' : '';
            const ultimaSaidaTexto = item.ultimaData ? new Date(item.ultimaData).toLocaleDateString('pt-BR') : '-';
            const lotesTexto = item.lotes.size ? [...item.lotes].join(' • ') : infoProd.loteResumo;

            return `
                <tr>
                    <td><strong>${escaparHtml(item.competencia)}</strong></td>
                    <td><strong>${escaparHtml(item.unidade)}</strong></td>
                    <td>${escaparHtml(item.material)}</td>
                    <td>${escaparHtml(lotesTexto)}</td>
                    <td><strong>${item.qtd.toLocaleString('pt-BR')}</strong> (${item.entregas}x)</td>
                    <td>${mediaMes}</td>
                    <td><strong>${sugestao.toLocaleString('pt-BR')}</strong></td>
                    <td class="${classeSaldo}"><strong>${escaparHtml(saldoTexto)}</strong></td>
                    <td>${escaparHtml(ultimaSaidaTexto)}</td>
                </tr>
            `;
        }).join('');
    }

    function montarLinhasTabela(lista, totalUnidades) {
        if (!lista.length) {
            return `
                <tr>
                    <td colspan="10" class="relatorio-vazio">
                        Nenhum produto encontrado.
                    </td>
                </tr>
            `;
        }

        return lista.map(item => {
            const qtd = Number(item.quantidade ?? 0);
            const minimo = Number(item.estoque_minimo ?? 30);
            const classif = classificarItemEstoque(item);
            const validade = analisarValidade(item.validade);
            const loteTexto = item.lote_resumo || item.numero_lote || '-';

            const percentual = totalUnidades > 0
                ? ((qtd / totalUnidades) * 100).toFixed(1)
                : '0.0';

            const unidade = item.un_medida
                ? escaparHtml(item.un_medida)
                : '';

            const validadeHtml = validade.vencido
                ? `<span class="badge-validade-vencida">
                    ${escaparHtml(validade.texto)} (vencido)
                   </span>`
                : escaparHtml(validade.texto);

            return `
                <tr class="${validade.vencido ? 'linha-vencida' : ''}">
                    <td title="${escaparHtml(item.id)}">
                        ${escaparHtml(item.id)}
                    </td>

                    <td><strong>${escaparHtml(item.produto || '-')}</strong></td>

                    <td><strong>${escaparHtml(loteTexto)}</strong></td>

                    <td>${escaparHtml(item.categoria || '-')}</td>

                    <td>${escaparHtml(item.localizacao || '-')}</td>

                    <td>
                        ${qtd} ${unidade}
                        <small>(${percentual}% do total)</small>
                    </td>

                    <td>${minimo}</td>

                    <td>
                        <span class="badge ${classif.badgeClasse}">
                            ${classif.label}
                        </span>
                    </td>

                    <td>${classif.precisaReposicao ? classif.falta : 0}</td>

                    <td>${validadeHtml}</td>
                </tr>
            `;
        }).join('');
    }

    function formatarVariacaoUnidade(atual, anterior) {
        if (anterior === null || anterior === undefined) {
            return { texto: '-', classe: '' };
        }
        const diff = atual - anterior;
        const sinalQtd = diff > 0 ? `+${diff.toLocaleString('pt-BR')}` : diff.toLocaleString('pt-BR');

        if (anterior === 0) {
            if (atual === 0) return { texto: '0 (0,0%)', classe: '' };
            return { texto: `${sinalQtd} (novo)`, classe: 'badge-validade-vencida' };
        }

        const pct = ((diff / anterior) * 100).toFixed(1);
        const sinalPct = Number(pct) > 0 ? `+${pct}%` : `${pct}%`;
        const classe = diff > 0 ? 'badge-validade-vencida' : diff < 0 ? 'badge normal' : '';
        return { texto: `${sinalQtd} (${sinalPct})`, classe };
    }

    function montarResumoPercentualUnidade(lista) {
        if (!lista.length) {
            return '<p class="relatorio-vazio">Sem dados de consumo por unidade no recorte.</p>';
        }

        const totalGeral = lista.reduce((acc, r) => acc + r.quantidade_entregue, 0);
        if (totalGeral <= 0) {
            return '<p class="relatorio-vazio">Quantidade consumida igual a zero no período.</p>';
        }

        const mapaUnidade = new Map();
        lista.forEach((r) => {
            const atual = mapaUnidade.get(r.unidadeNome) || {
                unidade: r.unidadeNome,
                qtd: 0,
                entregas: 0,
                meses: new Set(),
                materiais: new Map()
            };
            atual.qtd += r.quantidade_entregue;
            atual.entregas += 1;
            if (r.competencia) atual.meses.add(r.competencia);

            const matNome = String(r.material || 'Sem material').trim();
            atual.materiais.set(matNome, (atual.materiais.get(matNome) || 0) + r.quantidade_entregue);
            mapaUnidade.set(r.unidadeNome, atual);
        });

        const ordenado = [...mapaUnidade.values()].sort((a, b) => b.qtd - a.qtd);

        return `
            <div class="categoria-grid">
                ${ordenado.map((u) => {
            const pct = ((u.qtd / totalGeral) * 100).toFixed(1);
            const qtdMeses = Math.max(u.meses.size, 1);
            const mediaMes = (u.qtd / qtdMeses).toFixed(1);
            const sugestaoPedido = Math.ceil(u.qtd / qtdMeses);
            const topMateriais = [...u.materiais.entries()]
                .sort((a, b) => b[1] - a[1])
                .slice(0, 3)
                .map(([nome, q]) => {
                    const saldo = obterInfoProdutoPorMaterial(nome).estoqueAtual;
                    const saldoInfo = saldo !== null ? ` • Est: ${saldo}` : '';
                    return `${nome} (${q}${saldoInfo})`;
                })
                .join(', ');

            return `
                        <div class="categoria-card">
                            <strong>${escaparHtml(u.unidade)}</strong>
                            <small>${u.qtd.toLocaleString('pt-BR')} un. (${pct}%) • ${u.entregas} entrega(s) • ${qtdMeses} mês(es)</small>
                            <small>Média/mês: <strong>${mediaMes}</strong> • Sugestão pedido: <strong>${sugestaoPedido}</strong></small>
                            <small title="${escaparHtml(topMateriais)}">Top itens: ${escaparHtml(topMateriais || '-')}</small>
                            <div class="categoria-barra">
                                <span style="width:${Math.min(Number(pct), 100)}%"></span>
                            </div>
                        </div>
                    `;
        }).join('')}
            </div>
        `;
    }

    function montarComparativoMeses(lista) {
        if (!lista.length) {
            return `
                <tr>
                    <td colspan="7" class="relatorio-vazio">Sem movimentações de unidades para comparar meses.</td>
                </tr>
            `;
        }

        const meses = [...new Set(lista.map((r) => r.competencia))].sort();
        const unidades = [...new Set(lista.map((r) => r.unidadeNome))].sort((a, b) => a.localeCompare(b, 'pt-BR'));

        const linhas = [];
        unidades.forEach((uni) => {
            let qtdAnterior = null;
            meses.forEach((mes) => {
                const registrosMes = lista.filter((r) => r.unidadeNome === uni && r.competencia === mes);
                const qtdMes = registrosMes.reduce((acc, r) => acc + r.quantidade_entregue, 0);
                const totalEntregas = registrosMes.length;

                if (qtdMes === 0 && qtdAnterior === null) return;

                const mapaMat = new Map();
                registrosMes.forEach((r) => {
                    const matNome = String(r.material || 'Sem material').trim();
                    mapaMat.set(matNome, (mapaMat.get(matNome) || 0) + r.quantidade_entregue);
                });
                const resumoMateriais = [...mapaMat.entries()]
                    .sort((a, b) => b[1] - a[1])
                    .map(([nome, q]) => `${nome} (${q.toLocaleString('pt-BR')})`)
                    .join(', ');

                const varInfo = formatarVariacaoUnidade(qtdMes, qtdAnterior);
                const anteriorTexto = qtdAnterior === null ? '1º mês registrado' : qtdAnterior.toLocaleString('pt-BR');
                const sugestaoProx = Math.ceil(qtdMes);

                linhas.push(`
                    <tr>
                        <td><strong>${escaparHtml(mes)}</strong></td>
                        <td><strong>${escaparHtml(uni)}</strong></td>
                        <td><strong>${qtdMes.toLocaleString('pt-BR')} un.</strong> <small>(${totalEntregas}x)</small></td>
                        <td>${escaparHtml(anteriorTexto)}</td>
                        <td class="${varInfo.classe}">${escaparHtml(varInfo.texto)}</td>
                        <td><strong>${sugestaoProx.toLocaleString('pt-BR')} un.</strong></td>
                        <td title="${escaparHtml(resumoMateriais || '-')}">${escaparHtml(resumoMateriais || '-')}</td>
                    </tr>
                `);

                qtdAnterior = qtdMes;
            });
        });

        return linhas.reverse().join('');
    }

    function montarComparativoAnos(lista) {
        if (!lista.length) {
            return `
                <tr>
                    <td colspan="7" class="relatorio-vazio">Sem movimentações de unidades para comparar anos.</td>
                </tr>
            `;
        }

        const obterAno = (comp) => {
            const m = String(comp || '').match(/^(\d{4})/);
            return m ? m[1] : 'Sem ano';
        };

        const anos = [...new Set(lista.map((r) => obterAno(r.competencia)))].sort();
        const unidades = [...new Set(lista.map((r) => r.unidadeNome))].sort((a, b) => a.localeCompare(b, 'pt-BR'));

        const linhas = [];
        unidades.forEach((uni) => {
            let qtdAnoAnterior = null;
            anos.forEach((ano) => {
                const registrosAno = lista.filter((r) => r.unidadeNome === uni && obterAno(r.competencia) === ano);
                const qtdAno = registrosAno.reduce((acc, r) => acc + r.quantidade_entregue, 0);
                const totalEntregas = registrosAno.length;
                const mesesAtivos = new Set(registrosAno.map((r) => r.competencia).filter(Boolean)).size;

                if (qtdAno === 0 && qtdAnoAnterior === null) return;

                const mapaMat = new Map();
                registrosAno.forEach((r) => {
                    const matNome = String(r.material || 'Sem material').trim();
                    mapaMat.set(matNome, (mapaMat.get(matNome) || 0) + r.quantidade_entregue);
                });
                const resumoMateriais = [...mapaMat.entries()]
                    .sort((a, b) => b[1] - a[1])
                    .slice(0, 4)
                    .map(([nome, q]) => `${nome} (${q.toLocaleString('pt-BR')})`)
                    .join(', ');

                const varInfo = formatarVariacaoUnidade(qtdAno, qtdAnoAnterior);
                const anteriorAnoTexto = qtdAnoAnterior === null ? '1º ano registrado' : qtdAnoAnterior.toLocaleString('pt-BR');
                const mediaMensalAno = mesesAtivos > 0 ? (qtdAno / mesesAtivos).toFixed(1) : '0.0';

                linhas.push(`
                    <tr>
                        <td><strong>${escaparHtml(ano)}</strong></td>
                        <td><strong>${escaparHtml(uni)}</strong></td>
                        <td><strong>${qtdAno.toLocaleString('pt-BR')} un.</strong> <small>(${totalEntregas}x)</small></td>
                        <td>${escaparHtml(anteriorAnoTexto)}</td>
                        <td class="${varInfo.classe}">${escaparHtml(varInfo.texto)}</td>
                        <td>${mesesAtivos}</td>
                        <td>${mediaMensalAno} un.</td>
                        <td title="${escaparHtml(resumoMateriais || '-')}">${escaparHtml(resumoMateriais || '-')}</td>
                    </tr>
                `);

                qtdAnoAnterior = qtdAno;
            });
        });

        return linhas.reverse().join('');
    }

    async function abrirRelatorio() {
        garantirEstilosRelatorio();

        const modal = garantirModalRelatorio();
        const conteudo = document.getElementById('relatorio-conteudo');
        const metaEl = document.getElementById('relatorio-meta');

        modal.style.display = 'flex';

        conteudo.innerHTML = `
            <div class="relatorio-carregando">
                Carregando informações do estoque (últimos ${LIMITE_ULTIMOS_30} registros)...
            </div>
        `;

        try {
            const authToken = obterTokenRelatorio();
            const headers = {
                'Content-Type': 'application/json',
                'apikey': SUPABASE_KEY,
                'Authorization': `Bearer ${authToken}`
            };

            const [
                respProdutos,
                respLotes,
                respEntregas,
                respUnidades,
                respPendentes,
                respHistorico
            ] = await Promise.all([
                fetch(`${SUPABASE_URL}/rest/v1/produtos?select=*&order=id.desc&limit=${LIMITE_ULTIMOS_30}`, { method: 'GET', headers }),
                fetch(`${SUPABASE_URL}/rest/v1/lotes_produto?select=*&order=id.desc&limit=${LIMITE_ULTIMOS_30}`, { method: 'GET', headers }),
                fetch(`${SUPABASE_URL}/rest/v1/entregas_unidade?select=*&status_aprovacao=neq.pendente&order=competencia.desc,id.desc&limit=${LIMITE_ULTIMOS_30}`, { method: 'GET', headers }),
                fetch(`${SUPABASE_URL}/rest/v1/unidades?select=id,nome&order=nome.asc`, { method: 'GET', headers }),
                fetch(`${SUPABASE_URL}/rest/v1/entregas_unidade?select=*&status_aprovacao=eq.pendente&order=id.desc&limit=${LIMITE_ULTIMOS_30}`, { method: 'GET', headers }),
                fetch(`${SUPABASE_URL}/rest/v1/movimentacoes_estoque?select=*&order=created_at.desc&limit=${LIMITE_ULTIMOS_30}`, { method: 'GET', headers })
            ]);

            if (!respProdutos.ok) {
                throw new Error(`Erro HTTP ${respProdutos.status}: ${await respProdutos.text()}`);
            }

            const [
                itens,
                linhasLotes,
                entregasBrutas,
                unidadesBrutas,
                pendentesBrutas,
                historicoBruto
            ] = await Promise.all([
                respProdutos.json(),
                respLotes.ok ? respLotes.json() : [],
                respEntregas.ok ? respEntregas.json() : [],
                respUnidades.ok ? respUnidades.json() : [],
                respPendentes.ok ? respPendentes.json() : [],
                respHistorico.ok ? respHistorico.json() : []
            ]);

            const mapaLotes = montarMapaLotesDeLinhas(linhasLotes);

            dadosRelatorioAtuais = (Array.isArray(itens) ? itens : []).map((item) => {
                const lotesProd = mapaLotes.get(String(item.id ?? '').trim()) || [];
                const loteProduto = String(
                    item.numero_lote ?? item.lote ?? item.lote_numero ?? item.codigo_lote ?? ''
                ).trim();

                let loteResumo = '';
                if (loteProduto && !lotesProd.some((l) => String(l.numeroLote || '').trim().toLowerCase() === loteProduto.toLowerCase())) {
                    loteResumo = loteProduto;
                }
                if (lotesProd.length) {
                    const listaLotes = lotesProd.map((l) => l.rotulo).join(' • ');
                    loteResumo = loteResumo ? `${loteResumo} • ${listaLotes}` : listaLotes;
                } else if (!loteResumo) {
                    loteResumo = loteProduto;
                }

                return {
                    ...item,
                    numero_lote: loteProduto || item.numero_lote || '',
                    lotes_detalhados: lotesProd,
                    lote_resumo: loteResumo
                };
            });

            reconstruirIndiceProdutos();

            const entregasUnidade = normalizarEntregasUnidade(entregasBrutas, unidadesBrutas);
            const htmlPendentes = montarBlocoSaidasPendentesDeDados(pendentesBrutas, unidadesBrutas);
            const mesesDisponiveis = [...new Set(entregasUnidade.map((e) => e.competencia))].sort().reverse();
            const unidadesDisponiveis = [...new Set(entregasUnidade.map((e) => e.unidadeNome))].sort((a, b) => a.localeCompare(b, 'pt-BR'));

            const agora = new Date();
            const responsavelRelatorio =
                obterIdentificadorUsuarioRelatorio() || 'Usuário não identificado';

            const dataHora = agora.toLocaleString('pt-BR');

            metaEl.innerHTML = `
                <span>Gerado em: <strong>${escaparHtml(dataHora)}</strong></span>
                <span>•</span>
                <span>Responsável: <strong>${escaparHtml(responsavelRelatorio)}</strong></span>
                <span>•</span>
                <span>Recorte: <strong>Últimos ${LIMITE_ULTIMOS_30} registros por consulta</strong></span>
            `;

            const totalProdutos = dadosRelatorioAtuais.length;

            const totalUnidades = dadosRelatorioAtuais.reduce(
                (acc, item) => acc + Number(item.quantidade ?? 0),
                0
            );

            const itensReposicao = dadosRelatorioAtuais.filter(
                item => classificarItemEstoque(item).precisaReposicao
            );

            const itensVencidos = dadosRelatorioAtuais.filter(
                item => analisarValidade(item.validade).vencido
            );

            const itensNormais = dadosRelatorioAtuais.filter(
                item => !classificarItemEstoque(item).precisaReposicao
            );

            const produtosZerados = dadosRelatorioAtuais.filter(
                item => Number(item.quantidade ?? 0) <= 0
            ).length;

            const totalComprar = itensReposicao.reduce(
                (acc, item) => acc + classificarItemEstoque(item).falta,
                0
            );

            const totalConsumidoUnidades = entregasUnidade.reduce(
                (acc, r) => acc + r.quantidade_entregue,
                0
            );

            conteudo.innerHTML = `
                <div class="relatorio-aviso-limite">
                    Aviso de desempenho: para abrir mais rápido, este relatório considera apenas os últimos ${LIMITE_ULTIMOS_30} registros de cada tabela consultada (produtos, lotes, entregas e histórico).
                </div>

                ${htmlPendentes}

                <div class="relatorio-filtros-inline" style="margin-top: 16px; margin-bottom: 16px;">
                    <button type="button" id="aba-relatorio-geral" style="font-weight: 700;">Visão Geral &amp; Estoque</button>
                    <button type="button" id="aba-relatorio-unidades">Unidades</button>
                </div>

                <div id="painel-relatorio-geral">
                    <div class="relatorio-secao-titulo">
                        <h3>Visão Geral do Estoque</h3>
                        <small>Baseado nos últimos ${LIMITE_ULTIMOS_30} produtos</small>
                    </div>

                    <div class="relatorio-resumo-grid">
                        <div class="relatorio-kpi">
                            <span>Total de Produtos</span>
                            <strong>${totalProdutos.toLocaleString('pt-BR')}</strong>
                            <small>Últimos ${LIMITE_ULTIMOS_30} cadastrados</small>
                        </div>

                        <div class="relatorio-kpi destaque-azul">
                            <span>Unidades em Estoque</span>
                            <strong>${totalUnidades.toLocaleString('pt-BR')}</strong>
                            <small>Soma das quantidades</small>
                        </div>

                        <div class="relatorio-kpi destaque-ok">
                            <span>Estoque Normal</span>
                            <strong>${itensNormais.length}</strong>
                            <small>Acima do limite mínimo</small>
                        </div>

                        <div class="relatorio-kpi destaque-alerta">
                            <span>Reposição Necessária</span>
                            <strong>${itensReposicao.length}</strong>
                            <small>${totalComprar.toLocaleString('pt-BR')} unidades a repor</small>
                        </div>

                        <div class="relatorio-kpi destaque-aviso">
                            <span>Produtos Vencidos</span>
                            <strong>${itensVencidos.length}</strong>
                            <small>${produtosZerados} produto(s) zerado(s)</small>
                        </div>
                    </div>

                    ${montarBlocoCategorias(dadosRelatorioAtuais, totalProdutos)}

                    ${montarBlocoReposicao(itensReposicao)}

                    ${montarBlocoVencidos(itensVencidos)}

                    ${montarHistoricoDeDados(historicoBruto)}

                    <div class="relatorio-bloco">
                        <div class="bloco-cabecalho relatorio-tabela-controles">
                            <h3>Inventário Completo</h3>

                            <div class="relatorio-filtros-inline">
                                <input
                                    type="text"
                                    id="filtro-relatorio-texto"
                                    placeholder="Buscar produto, lote, categoria, local ou ID..."
                                >

                                <select id="filtro-relatorio-situacao">
                                    <option value="todos">Todos os produtos</option>
                                    <option value="reposicao">Comprar / Estoque baixo</option>
                                    <option value="ok">Estoque normal</option>
                                    <option value="vencidos">Produtos vencidos</option>
                                    <option value="zerados">Sem estoque</option>
                                </select>
                            </div>
                        </div>

                        <div class="relatorio-tabela-wrap">
                            <table class="relatorio-tabela">
                                <thead>
                                    <tr>
                                        <th>ID</th>
                                        <th>Produto</th>
                                        <th>Lote</th>
                                        <th>Categoria</th>
                                        <th>Local</th>
                                        <th>Quantidade</th>
                                        <th>Mínimo</th>
                                        <th>Status</th>
                                        <th>Repor</th>
                                        <th>Validade</th>
                                    </tr>
                                </thead>

                                <tbody id="corpo-tabela-relatorio">
                                    ${montarLinhasTabela(dadosRelatorioAtuais, totalUnidades)}
                                </tbody>
                            </table>
                        </div>

                        <div style="margin-top:14px;color:#778397;font-size:11px"
                            id="total-itens-relatorio">
                            Exibindo ${totalProdutos} produtos (limitado aos últimos ${LIMITE_ULTIMOS_30})
                        </div>
                    </div>
                </div>

                <div id="painel-relatorio-unidades" style="display: none;">
                    <div class="relatorio-bloco">
                        <div class="bloco-cabecalho relatorio-tabela-controles">
                            <div>
                                <h3>Consumo por Unidade e Mês</h3>
                                <small id="resumo-consumo-unidade">
                                    ${entregasUnidade.length} entrega(s) • ${totalConsumidoUnidades.toLocaleString('pt-BR')} unidade(s) consumida(s) (últimos ${LIMITE_ULTIMOS_30})
                                </small>
                            </div>

                            <div class="relatorio-filtros-inline">
                                <select id="filtro-consumo-mes">
                                    <option value="">Todos os meses</option>
                                    ${mesesDisponiveis.map((m) => `<option value="${escaparHtml(m)}">${escaparHtml(m)}</option>`).join('')}
                                </select>

                                <select id="filtro-consumo-unidade">
                                    <option value="">Todas as unidades</option>
                                    ${unidadesDisponiveis.map((u) => `<option value="${escaparHtml(u)}">${escaparHtml(u)}</option>`).join('')}
                                </select>

                                <input
                                    type="text"
                                    id="filtro-consumo-material"
                                    placeholder="Filtrar material, lote ou responsável..."
                                >
                            </div>
                        </div>

                        <div class="relatorio-tabela-wrap">
                            <table class="relatorio-tabela">
                                <thead>
                                    <tr>
                                        <th>Mês (Competência)</th>
                                        <th>Unidade</th>
                                        <th>Material</th>
                                        <th>Lote / Validade</th>
                                        <th>Qtd. Consumida</th>
                                        <th>Responsável</th>
                                        <th>Data / Hora</th>
                                    </tr>
                                </thead>
                                <tbody id="corpo-tabela-consumo-unidade">
                                    ${montarLinhasConsumoUnidade(entregasUnidade)}
                                </tbody>
                            </table>
                        </div>
                    </div>

                    <div class="relatorio-bloco">
                        <div class="bloco-cabecalho">
                            <h3>Percentual de Consumo por Unidade</h3>
                            <small>Participação no total filtrado, média mensal e sugestão base de pedido</small>
                        </div>
                        <div id="bloco-percentual-unidade">
                            ${montarResumoPercentualUnidade(entregasUnidade)}
                        </div>
                    </div>

                    <div class="relatorio-bloco">
                        <div class="bloco-cabecalho">
                            <h3>Consumo por Unidade e Material</h3>
                            <small>Detalhamento por item, lotes, média mensal, sugestão de pedido, saldo atual e última saída</small>
                        </div>
                        <div class="relatorio-tabela-wrap">
                            <table class="relatorio-tabela">
                                <thead>
                                    <tr>
                                        <th>Mês</th>
                                        <th>Unidade</th>
                                        <th>Material</th>
                                        <th>Lotes Relacionados</th>
                                        <th>Total (Entregas)</th>
                                        <th>Média/Mês</th>
                                        <th>Sugestão Pedido</th>
                                        <th>Estoque Atual</th>
                                        <th>Última Saída</th>
                                    </tr>
                                </thead>
                                <tbody id="corpo-detalhe-unidade-material">
                                    ${montarDetalheUnidadeMaterial(entregasUnidade)}
                                </tbody>
                            </table>
                        </div>
                    </div>

                    <div class="relatorio-bloco">
                        <div class="bloco-cabecalho">
                            <h3>Comparativo Mensal por Unidade</h3>
                            <small>Soma das unidades de materiais entregues • Mês atual vs. mês anterior</small>
                        </div>
                        <div class="relatorio-tabela-wrap">
                            <table class="relatorio-tabela">
                                <thead>
                                    <tr>
                                        <th>Mês</th>
                                        <th>Unidade</th>
                                        <th>Qtd. Itens no Mês</th>
                                        <th>Mês Anterior</th>
                                        <th>Variação</th>
                                        <th>Base Próx. Pedido</th>
                                        <th>Materiais Entregues</th>
                                    </tr>
                                </thead>
                                <tbody id="corpo-comparativo-meses">
                                    ${montarComparativoMeses(entregasUnidade)}
                                </tbody>
                            </table>
                        </div>
                    </div>

                    <div class="relatorio-bloco">
                        <div class="bloco-cabecalho">
                            <h3>Comparativo Anual por Unidade</h3>
                            <small>Soma das unidades de materiais entregues • Ano atual vs. ano anterior</small>
                        </div>
                        <div class="relatorio-tabela-wrap">
                            <table class="relatorio-tabela">
                                <thead>
                                    <tr>
                                        <th>Ano</th>
                                        <th>Unidade</th>
                                        <th>Qtd. Itens no Ano</th>
                                        <th>Ano Anterior</th>
                                        <th>Variação</th>
                                        <th>Meses Ativos</th>
                                        <th>Média/Mês</th>
                                        <th>Principais Materiais</th>
                                    </tr>
                                </thead>
                                <tbody id="corpo-comparativo-anos">
                                    ${montarComparativoAnos(entregasUnidade)}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </div>

                <div class="relatorio-rodape">
                    MACHSoft • Sistema de Controle de Estoque (Recorte: últimos ${LIMITE_ULTIMOS_30} registros)
                    <br>
                    Documento gerado automaticamente pelo sistema.
                </div>
            `;

            ativarBotoesConfirmarSaidaPendente(conteudo);

            const btnGeral = document.getElementById('aba-relatorio-geral');
            const btnUnidades = document.getElementById('aba-relatorio-unidades');
            const painelGeral = document.getElementById('painel-relatorio-geral');
            const painelUnidades = document.getElementById('painel-relatorio-unidades');

            btnGeral?.addEventListener('click', () => {
                if (painelGeral) painelGeral.style.display = '';
                if (painelUnidades) painelUnidades.style.display = 'none';
                if (btnGeral) btnGeral.style.fontWeight = '700';
                if (btnUnidades) btnUnidades.style.fontWeight = '400';
            });

            btnUnidades?.addEventListener('click', () => {
                if (painelGeral) painelGeral.style.display = 'none';
                if (painelUnidades) painelUnidades.style.display = '';
                if (btnUnidades) btnUnidades.style.fontWeight = '700';
                if (btnGeral) btnGeral.style.fontWeight = '400';
            });

            const inputFiltro = document.getElementById('filtro-relatorio-texto');
            const selectFiltro = document.getElementById('filtro-relatorio-situacao');
            const corpoTabela = document.getElementById('corpo-tabela-relatorio');
            const totalEl = document.getElementById('total-itens-relatorio');

            function aplicarFiltros() {
                const termo = (inputFiltro.value || '').trim().toLowerCase();
                const situacao = selectFiltro.value;

                const filtrados = dadosRelatorioAtuais.filter(item => {
                    const nome = String(item.produto || '').toLowerCase();
                    const lote = String(item.lote_resumo || item.numero_lote || '').toLowerCase();
                    const categoria = String(item.categoria || '').toLowerCase();
                    const local = String(item.localizacao || '').toLowerCase();
                    const id = String(item.id || '').toLowerCase();

                    const correspondeTexto =
                        !termo ||
                        nome.includes(termo) ||
                        lote.includes(termo) ||
                        categoria.includes(termo) ||
                        local.includes(termo) ||
                        id.includes(termo);

                    const classif = classificarItemEstoque(item);
                    const vencido = analisarValidade(item.validade).vencido;
                    const zerado = Number(item.quantidade ?? 0) <= 0;

                    let correspondeSituacao = true;

                    if (situacao === 'reposicao') {
                        correspondeSituacao = classif.precisaReposicao;
                    } else if (situacao === 'ok') {
                        correspondeSituacao = !classif.precisaReposicao;
                    } else if (situacao === 'vencidos') {
                        correspondeSituacao = vencido;
                    } else if (situacao === 'zerados') {
                        correspondeSituacao = zerado;
                    }

                    return correspondeTexto && correspondeSituacao;
                });

                corpoTabela.innerHTML = montarLinhasTabela(filtrados, totalUnidades);

                totalEl.textContent =
                    `Exibindo ${filtrados.length} de ${totalProdutos} produtos (limitado aos últimos ${LIMITE_ULTIMOS_30})`;
            }

            inputFiltro.addEventListener('input', aplicarFiltros);
            selectFiltro.addEventListener('change', aplicarFiltros);

            const selMesConsumo = document.getElementById('filtro-consumo-mes');
            const selUnidadeConsumo = document.getElementById('filtro-consumo-unidade');
            const inpMaterialConsumo = document.getElementById('filtro-consumo-material');
            const corpoConsumo = document.getElementById('corpo-tabela-consumo-unidade');
            const resumoConsumo = document.getElementById('resumo-consumo-unidade');
            const pctEl = document.getElementById('bloco-percentual-unidade');
            const detalheMatEl = document.getElementById('corpo-detalhe-unidade-material');
            const mesBodyEl = document.getElementById('corpo-comparativo-meses');
            const anoBodyEl = document.getElementById('corpo-comparativo-anos');

            function aplicarFiltrosConsumo() {
                const mesSel = selMesConsumo ? selMesConsumo.value : '';
                const uniSel = selUnidadeConsumo ? selUnidadeConsumo.value : '';
                const termo = inpMaterialConsumo ? inpMaterialConsumo.value.trim().toLowerCase() : '';

                const filtrados = entregasUnidade.filter((reg) => {
                    const bateMes = !mesSel || reg.competencia === mesSel;
                    const bateUni = !uniSel || reg.unidadeNome === uniSel;
                    const bateTexto = !termo ||
                        String(reg.material || '').toLowerCase().includes(termo) ||
                        String(reg.lote_exibicao || '').toLowerCase().includes(termo) ||
                        String(reg.responsavel || '').toLowerCase().includes(termo);
                    return bateMes && bateUni && bateTexto;
                });

                const totalQtd = filtrados.reduce((acc, r) => acc + r.quantidade_entregue, 0);
                if (corpoConsumo) corpoConsumo.innerHTML = montarLinhasConsumoUnidade(filtrados);
                if (resumoConsumo) {
                    resumoConsumo.textContent = `${filtrados.length} entrega(s) • ${totalQtd.toLocaleString('pt-BR')} unidade(s) consumida(s) (últimos ${LIMITE_ULTIMOS_30})`;
                }
                if (pctEl) pctEl.innerHTML = montarResumoPercentualUnidade(filtrados);
                if (detalheMatEl) detalheMatEl.innerHTML = montarDetalheUnidadeMaterial(filtrados);
                if (mesBodyEl) mesBodyEl.innerHTML = montarComparativoMeses(filtrados);
                if (anoBodyEl) anoBodyEl.innerHTML = montarComparativoAnos(filtrados);
            }

            selMesConsumo?.addEventListener('change', aplicarFiltrosConsumo);
            selUnidadeConsumo?.addEventListener('change', aplicarFiltrosConsumo);
            inpMaterialConsumo?.addEventListener('input', aplicarFiltrosConsumo);

        } catch (err) {
            console.error('Erro ao gerar relatório:', err);

            conteudo.innerHTML = `
                <div class="relatorio-bloco">
                    <h3>Não foi possível gerar o relatório</h3>
                    <p class="relatorio-vazio">
                        Verifique sua conexão com o banco de dados.
                    </p>
                </div>
            `;
        }
    }

    btnRelatorio.addEventListener('click', (e) => {
        e.preventDefault();
        abrirRelatorio();
    });
}
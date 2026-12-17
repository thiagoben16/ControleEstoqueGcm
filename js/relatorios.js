
function iniciarRelatorioEstoque() {
    const btnRelatorio = document.getElementById('btn-relatorio');
    if (!btnRelatorio) return;

    const TAMANHO_PAGINA_30 = 30;
    let modalRelatorio = document.getElementById('modal-relatorio-estoque');
    let dadosRelatorioAtuais = [];
    let indiceProdutosPorNome = new Map();
    let obterFiltradosInventarioAtual = null;

    function obterTokenRelatorio() {
        return (typeof token !== 'undefined' && token) ||
            localStorage.getItem('tokenEstoque') ||
            localStorage.getItem('token') ||
            localStorage.getItem('authToken') ||
            (typeof SUPABASE_KEY !== 'undefined' ? SUPABASE_KEY : '');
    }

    function obterIdentificadorUsuarioRelatorio() {
        const candidatos = [
            (typeof userName !== 'undefined' ? userName : ''),
            (typeof usuario !== 'undefined' ? usuario : ''),
            (typeof responsavel !== 'undefined' ? responsavel : ''),
            localStorage.getItem('usuarioNome'),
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

    async function buscarTodasPaginasSupabase(baseUrl, headers, tamanhoPagina = 500) {
        const acumulador = [];
        let offset = 0;

        while (true) {
            const sep = baseUrl.includes('?') ? '&' : '?';
            const urlPagina = `${baseUrl}${sep}limit=${tamanhoPagina}&offset=${offset}`;
            const resp = await fetch(urlPagina, { method: 'GET', headers });

            if (!resp.ok) {
                if (offset === 0) {
                    throw new Error(`Erro HTTP ${resp.status}: ${await resp.text()}`);
                }
                break;
            }

            const loteLinhas = await resp.json();
            if (!Array.isArray(loteLinhas) || !loteLinhas.length) {
                break;
            }

            acumulador.push(...loteLinhas);

            if (loteLinhas.length < tamanhoPagina) {
                break;
            }

            offset += tamanhoPagina;
        }

        return acumulador;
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
        const coberturaPct = minimo > 0 ? Math.round((qtd / minimo) * 100) : 100;

        if (qtd <= 0 || status === 'inativo' || status === 'comprar') {
            return {
                label: 'Comprar',
                badgeClasse: 'baixo',
                precisaReposicao: true,
                falta: Math.max(minimo - qtd, 1),
                prioridade: 1,
                coberturaPct
            };
        }

        if (qtd <= minimo) {
            return {
                label: 'Estoque Baixo',
                badgeClasse: 'baixo',
                precisaReposicao: true,
                falta: Math.max(minimo - qtd, 0),
                prioridade: 2,
                coberturaPct
            };
        }

        return {
            label: 'Normal',
            badgeClasse: 'normal',
            precisaReposicao: false,
            falta: 0,
            prioridade: 3,
            coberturaPct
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
            const seiLote = String(lote.sei || '').trim();
            const empLote = String(lote.empenho || '').trim();
            const extraDocs = [
                seiLote ? `SEI: ${seiLote}` : '',
                empLote ? `Emp: ${empLote}` : ''
            ].filter(Boolean).join(' • ');

            if (numLote || valLote || extraDocs) {
                const rotulo = `${numLote || `Lote #${lote.id}`}${qtdLote > 0 ? ` (${qtdLote})` : ''}${valLote ? ` • Val: ${valLote}` : ''}${extraDocs ? ` • ${extraDocs}` : ''}`;
                atual.push({
                    numeroLote: numLote,
                    validade: valLote,
                    sei: seiLote,
                    empenho: empLote,
                    rotulo
                });
            }
            mapa.set(pid, atual);
        });
        return mapa;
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

    function escaparCsv(valor) {
        const texto = String(valor ?? '').replace(/"/g, '""');
        return `"${texto}"`;
    }



    function gerarXmlPlanilhaExcel(abaNome, cabecalho, linhasDados, resumoMeta) {
        const nomeAbaLimpo = String(abaNome || 'Estoque')
            .replace(/[\\/?*[\]:]/g, ' ')
            .slice(0, 31);

        const totalCols = cabecalho.length;
        const dados = Array.isArray(linhasDados) ? linhasDados : [];
        const meta = Array.isArray(resumoMeta) ? resumoMeta : [];

        const escapar = (valor) => escaparHtml(String(valor ?? ''));

        const normalizar = (valor) => String(valor ?? '')
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .toLowerCase()
            .trim();

        const indice = (termos) => cabecalho.findIndex((col) =>
            termos.some((termo) => normalizar(col).includes(termo))
        );

        const idxProduto = indice(['produto']);
        const idxCategoria = indice(['categoria']);
        const idxLocal = indice(['local']);
        const idxSaldo = indice(['saldo atual', 'quantidade', 'saldo']);
        const idxStatus = indice(['status', 'situacao', 'classificacao']);
        const idxValidade = indice(['validade', 'vencimento']);
        const idxComprar = indice(['comprar', 'reposicao']);

        const numero = (valor) => {
            const n = Number(valor);
            return Number.isFinite(n) ? n : 0;
        };

        const totalUnidades = dados.reduce(
            (soma, linha) => soma + numero(linha[idxSaldo]),
            0
        );

        const totalProdutos = dados.length;

        const quantidadeStatus = (expressao) => dados.filter((linha) =>
            expressao.test(String(linha[idxStatus] ?? ''))
        ).length;

        const totalComprar = idxComprar >= 0
            ? dados.filter((linha) => numero(linha[idxComprar]) > 0).length
            : quantidadeStatus(/comprar|reposicao|repor/i);

        const totalBaixo = quantidadeStatus(/baixo/i);

        const totalNormais = quantidadeStatus(/normal|regular/i);

        const totalZerados = idxSaldo >= 0
            ? dados.filter((linha) => numero(linha[idxSaldo]) <= 0).length
            : 0;

        const totalVencidos = idxValidade >= 0
            ? dados.filter((linha) => /vencid[oa]/i.test(String(linha[idxValidade] ?? ''))).length
            : 0;

        // =====================================================
        // AGRUPAMENTOS GERENCIAIS
        // =====================================================

        function agrupar(coluna, usarSaldo = false) {
            if (coluna < 0) return [];

            const mapa = new Map();

            dados.forEach((linha) => {
                const nome = String(linha[coluna] || 'Não informado').trim();
                const chave = nome || 'Não informado';

                const atual = mapa.get(chave) || {
                    nome: chave,
                    itens: 0,
                    unidades: 0
                };

                atual.itens++;
                if (usarSaldo) {
                    atual.unidades += numero(linha[idxSaldo]);
                }

                mapa.set(chave, atual);
            });

            return [...mapa.values()].sort((a, b) =>
                (usarSaldo ? b.unidades - a.unidades : b.itens - a.itens)
            );
        }

        const categorias = agrupar(idxCategoria, true).slice(0, 10);
        const locais = agrupar(idxLocal, true).slice(0, 10);

        const maiorCategoria = Math.max(
            1,
            ...categorias.map((item) => item.unidades)
        );

        const maiorLocal = Math.max(
            1,
            ...locais.map((item) => item.unidades)
        );

        function barra(valor, maximo) {
            const tamanho = Math.max(
                0,
                Math.min(20, Math.round((valor / maximo) * 20))
            );

            return '█'.repeat(tamanho) + '░'.repeat(20 - tamanho);
        }

        // =====================================================
        // ESTILOS
        // =====================================================

        const estilos = `
    <Styles>

        <Style ss:ID="Default" ss:Name="Normal">
            <Alignment ss:Vertical="Center" ss:WrapText="1"/>
            <Font ss:FontName="Aptos" ss:Size="10" ss:Color="#243447"/>
        </Style>

        <Style ss:ID="Titulo">
            <Alignment ss:Vertical="Center" ss:Indent="1"/>
            <Font ss:FontName="Aptos Display" ss:Size="22"
                ss:Bold="1" ss:Color="#FFFFFF"/>
            <Interior ss:Color="#102A43" ss:Pattern="Solid"/>
        </Style>

        <Style ss:ID="Subtitulo">
            <Alignment ss:Vertical="Center" ss:Indent="1"/>
            <Font ss:FontName="Aptos" ss:Size="10"
                ss:Color="#DCEAF2"/>
            <Interior ss:Color="#183F5A" ss:Pattern="Solid"/>
        </Style>

        <Style ss:ID="Secao">
            <Alignment ss:Vertical="Center" ss:Indent="1"/>
            <Font ss:FontName="Aptos" ss:Size="11"
                ss:Bold="1" ss:Color="#FFFFFF"/>
            <Interior ss:Color="#176B72" ss:Pattern="Solid"/>
        </Style>

        <Style ss:ID="CardLabel">
            <Alignment ss:Horizontal="Center" ss:Vertical="Center"/>
            <Font ss:FontName="Aptos" ss:Size="9"
                ss:Bold="1" ss:Color="#526579"/>
            <Interior ss:Color="#EAF0F5" ss:Pattern="Solid"/>
            <Borders>
                <Border ss:Position="Bottom" ss:LineStyle="Continuous"
                    ss:Weight="1" ss:Color="#D6E1E9"/>
            </Borders>
        </Style>

        <Style ss:ID="CardValue">
            <Alignment ss:Horizontal="Center" ss:Vertical="Center"/>
            <Font ss:FontName="Aptos Display" ss:Size="22"
                ss:Bold="1" ss:Color="#102A43"/>
            <Interior ss:Color="#FFFFFF" ss:Pattern="Solid"/>
            <Borders>
                <Border ss:Position="Bottom" ss:LineStyle="Continuous"
                    ss:Weight="3" ss:Color="#D6A84B"/>
                <Border ss:Position="Left" ss:LineStyle="Continuous"
                    ss:Weight="1" ss:Color="#E2E8F0"/>
                <Border ss:Position="Right" ss:LineStyle="Continuous"
                    ss:Weight="1" ss:Color="#E2E8F0"/>
            </Borders>
        </Style>

        <Style ss:ID="CardBlue">
            <Alignment ss:Horizontal="Center" ss:Vertical="Center"/>
            <Font ss:FontName="Aptos Display" ss:Size="22"
                ss:Bold="1" ss:Color="#1769AA"/>
            <Interior ss:Color="#EFF6FF" ss:Pattern="Solid"/>
        </Style>

        <Style ss:ID="CardGreen">
            <Alignment ss:Horizontal="Center" ss:Vertical="Center"/>
            <Font ss:FontName="Aptos Display" ss:Size="22"
                ss:Bold="1" ss:Color="#047857"/>
            <Interior ss:Color="#ECFDF5" ss:Pattern="Solid"/>
        </Style>

        <Style ss:ID="CardOrange">
            <Alignment ss:Horizontal="Center" ss:Vertical="Center"/>
            <Font ss:FontName="Aptos Display" ss:Size="22"
                ss:Bold="1" ss:Color="#B45309"/>
            <Interior ss:Color="#FFFBEB" ss:Pattern="Solid"/>
        </Style>

        <Style ss:ID="CardRed">
            <Alignment ss:Horizontal="Center" ss:Vertical="Center"/>
            <Font ss:FontName="Aptos Display" ss:Size="22"
                ss:Bold="1" ss:Color="#B91C1C"/>
            <Interior ss:Color="#FEF2F2" ss:Pattern="Solid"/>
        </Style>

        <Style ss:ID="TabelaTitulo">
            <Alignment ss:Vertical="Center" ss:Indent="1"/>
            <Font ss:FontName="Aptos" ss:Size="10"
                ss:Bold="1" ss:Color="#FFFFFF"/>
            <Interior ss:Color="#123B55" ss:Pattern="Solid"/>
        </Style>

        <Style ss:ID="TabelaCabecalho">
            <Alignment ss:Horizontal="Center" ss:Vertical="Center"
                ss:WrapText="1"/>
            <Font ss:FontName="Aptos" ss:Size="10"
                ss:Bold="1" ss:Color="#FFFFFF"/>
            <Interior ss:Color="#123B55" ss:Pattern="Solid"/>
            <Borders>
                <Border ss:Position="Bottom" ss:LineStyle="Continuous"
                    ss:Weight="3" ss:Color="#D6A84B"/>
                <Border ss:Position="Right" ss:LineStyle="Continuous"
                    ss:Weight="1" ss:Color="#315B72"/>
            </Borders>
        </Style>

        <Style ss:ID="TabelaNormal">
            <Alignment ss:Vertical="Center" ss:WrapText="1"/>
            <Font ss:FontName="Aptos" ss:Size="10" ss:Color="#263445"/>
            <Interior ss:Color="#FFFFFF" ss:Pattern="Solid"/>
            <Borders>
                <Border ss:Position="Bottom" ss:LineStyle="Continuous"
                    ss:Weight="1" ss:Color="#E4EBF0"/>
            </Borders>
        </Style>

        <Style ss:ID="TabelaZebra">
            <Alignment ss:Vertical="Center" ss:WrapText="1"/>
            <Font ss:FontName="Aptos" ss:Size="10" ss:Color="#263445"/>
            <Interior ss:Color="#F1F6F9" ss:Pattern="Solid"/>
            <Borders>
                <Border ss:Position="Bottom" ss:LineStyle="Continuous"
                    ss:Weight="1" ss:Color="#E0E8EE"/>
            </Borders>
        </Style>

        <Style ss:ID="TabelaNumero">
            <Alignment ss:Horizontal="Right" ss:Vertical="Center"/>
            <NumberFormat ss:Format="#,##0.##"/>
            <Font ss:FontName="Aptos" ss:Size="10" ss:Color="#123B55"/>
        </Style>

        <Style ss:ID="TabelaPercentual">
            <Alignment ss:Horizontal="Right" ss:Vertical="Center"/>
            <NumberFormat ss:Format="0.0"/>
            <Font ss:FontName="Aptos" ss:Size="10" ss:Color="#123B55"/>
        </Style>

        <Style ss:ID="MetaLabel">
            <Alignment ss:Vertical="Center"/>
            <Font ss:FontName="Aptos" ss:Size="9"
                ss:Bold="1" ss:Color="#526579"/>
            <Interior ss:Color="#EAF0F5" ss:Pattern="Solid"/>
        </Style>

        <Style ss:ID="MetaVal">
            <Alignment ss:Vertical="Center"/>
            <Font ss:FontName="Aptos" ss:Size="10"
                ss:Bold="1" ss:Color="#102A43"/>
            <Interior ss:Color="#F5F8FA" ss:Pattern="Solid"/>
        </Style>

        <Style ss:ID="Barra">
            <Alignment ss:Vertical="Center"/>
            <Font ss:FontName="Consolas" ss:Size="10"
                ss:Bold="1" ss:Color="#168078"/>
        </Style>

        <Style ss:ID="Comprar">
            <Alignment ss:Horizontal="Center" ss:Vertical="Center"/>
            <Font ss:FontName="Aptos" ss:Size="10"
                ss:Bold="1" ss:Color="#991B1B"/>
            <Interior ss:Color="#FEE2E2" ss:Pattern="Solid"/>
        </Style>

        <Style ss:ID="Baixo">
            <Alignment ss:Horizontal="Center" ss:Vertical="Center"/>
            <Font ss:FontName="Aptos" ss:Size="10"
                ss:Bold="1" ss:Color="#92400E"/>
            <Interior ss:Color="#FEF3C7" ss:Pattern="Solid"/>
        </Style>

        <Style ss:ID="Normal">
            <Alignment ss:Horizontal="Center" ss:Vertical="Center"/>
            <Font ss:FontName="Aptos" ss:Size="10"
                ss:Bold="1" ss:Color="#065F46"/>
            <Interior ss:Color="#D1FAE5" ss:Pattern="Solid"/>
        </Style>

        <Style ss:ID="Vencido">
            <Alignment ss:Horizontal="Center" ss:Vertical="Center"/>
            <Font ss:FontName="Aptos" ss:Size="10"
                ss:Bold="1" ss:Color="#991B1B"/>
            <Interior ss:Color="#FECACA" ss:Pattern="Solid"/>
        </Style>

    </Styles>`;

        // =====================================================
        // CONSTRUTOR DE CÉLULAS
        // =====================================================

        function celula(texto, estilo, merge = 0) {
            const mesclagem = merge > 0
                ? ` ss:MergeAcross="${merge}"`
                : '';

            return `<Cell ss:StyleID="${estilo}"${mesclagem}>
            <Data ss:Type="String">${escapar(texto)}</Data>
        </Cell>`;
        }

        function linha(celulas, altura = 25) {
            return `<Row ss:Height="${altura}">${celulas}</Row>`;
        }

        function linhaVazia() {
            return '<Row ss:Height="10"/>';
        }

        // =====================================================
        // DASHBOARD: CARTÕES DE INDICADORES
        // =====================================================

        const indicadores = [
            { label: 'PRODUTOS CADASTRADOS', valor: totalProdutos, estilo: 'CardValue' },
            { label: 'UNIDADES EM ESTOQUE', valor: totalUnidades.toLocaleString('pt-BR'), estilo: 'CardBlue' },
            { label: 'ESTOQUE NORMAL', valor: totalNormais, estilo: 'CardGreen' },
            { label: 'REPOSIÇÃO / COMPRA', valor: totalComprar, estilo: 'CardOrange' },
            { label: 'ITENS ZERADOS', valor: totalZerados, estilo: 'CardRed' },
            { label: 'ESTOQUE BAIXO', valor: totalBaixo, estilo: 'CardOrange' },
            { label: 'PRODUTOS VENCIDOS', valor: totalVencidos, estilo: 'CardRed' },
            {
                label: 'PERCENTUAL NORMAL',
                valor: totalProdutos
                    ? `${((totalNormais / totalProdutos) * 100).toFixed(1).replace('.', ',')}%`
                    : '0%',
                estilo: 'CardGreen'
            }
        ];

        const linhasIndicadores = [];

        for (let i = 0; i < indicadores.length; i += 4) {
            const grupo = indicadores.slice(i, i + 4);

            const rotulos = grupo.map((item) =>
                celula(item.label, 'CardLabel', 1)
            ).join('');

            const valores = grupo.map((item) =>
                celula(item.valor, item.estilo, 1)
            ).join('');

            linhasIndicadores.push(linha(rotulos, 27));
            linhasIndicadores.push(linha(valores, 48));
        }

        // =====================================================
        // RESUMO POR CATEGORIA
        // =====================================================

        const linhasCategorias = categorias.length
            ? categorias.map((item) => linha(
                celula(item.nome, 'TabelaNormal') +
                celula(item.itens, 'TabelaNormal') +
                celula(item.unidades, 'TabelaNormal') +
                celula(barra(item.unidades, maiorCategoria), 'Barra') +
                celula(
                    `${((item.unidades / (totalUnidades || 1)) * 100).toFixed(1).replace('.', ',')}%`,
                    'TabelaNormal'
                ),
                25
            )).join('')
            : linha(celula('Nenhuma categoria disponível.', 'TabelaNormal', 4));

        // =====================================================
        // RESUMO POR LOCAL
        // =====================================================

        const linhasLocais = locais.length
            ? locais.map((item) => linha(
                celula(item.nome, 'TabelaNormal') +
                celula(item.itens, 'TabelaNormal') +
                celula(item.unidades, 'TabelaNormal') +
                celula(barra(item.unidades, maiorLocal), 'Barra'),
                25
            )).join('')
            : linha(celula('Nenhum local disponível.', 'TabelaNormal', 3));

        // =====================================================
        // METADADOS DA EXPORTAÇÃO
        // =====================================================

        const linhasMeta = meta.map((item) =>
            linha(
                celula(item[0], 'MetaLabel') +
                celula(item[1], 'MetaVal', 2),
                23
            )
        ).join('');

        const dashboard = `
    <Worksheet ss:Name="Dashboard">

        <Table ss:ExpandedColumnCount="8" x:FullColumns="1" x:FullRows="1">

            <Column ss:Width="150"/>
            <Column ss:Width="95"/>
            <Column ss:Width="145"/>
            <Column ss:Width="95"/>
            <Column ss:Width="150"/>
            <Column ss:Width="95"/>
            <Column ss:Width="145"/>
            <Column ss:Width="95"/>

            ${linha(
            celula('MACHSoft | PAINEL EXECUTIVO DE ESTOQUE', 'Titulo', 7),
            45
        )}

            ${linha(
            celula('GESTÃO INTELIGENTE DE MATERIAIS • RELATÓRIO GERENCIAL', 'Subtitulo', 7),
            26
        )}

            ${linha(
            celula('INDICADORES PRINCIPAIS', 'Secao', 7),
            29
        )}

            ${linhasIndicadores.join('')}

            ${linhaVazia()}

            ${linha(
            celula('ANÁLISE DE ESTOQUE POR CATEGORIA', 'Secao', 7),
            29
        )}

            ${linha(
            celula('CATEGORIA', 'TabelaCabecalho') +
            celula('ITENS', 'TabelaCabecalho') +
            celula('UNIDADES', 'TabelaCabecalho') +
            celula('DISTRIBUIÇÃO', 'TabelaCabecalho', 1) +
            celula('% DO TOTAL', 'TabelaCabecalho', 2),
            28
        )}

            ${linhasCategorias}

            ${linhaVazia()}

            ${linha(
            celula('DISTRIBUIÇÃO POR LOCAL DE ARMAZENAMENTO', 'Secao', 7),
            29
        )}

            ${linha(
            celula('LOCAL', 'TabelaCabecalho') +
            celula('ITENS', 'TabelaCabecalho') +
            celula('UNIDADES', 'TabelaCabecalho') +
            celula('DISTRIBUIÇÃO', 'TabelaCabecalho', 4),
            28
        )}

            ${linhasLocais}

            ${linhaVazia()}

            ${linha(
            celula('INFORMAÇÕES DA EXPORTAÇÃO', 'Secao', 7),
            29
        )}

            ${linhasMeta}

            ${linhaVazia()}

            ${linha(
            celula('MACHSoft • Controle e Gestão de Estoque', 'Subtitulo', 7),
            26
        )}

        </Table>

        <WorksheetOptions xmlns="urn:schemas-microsoft-com:office:excel">
            <PageSetup>
                <Layout x:Orientation="Landscape"/>
                <PageMargins x:Bottom="0.4" x:Left="0.3"
                    x:Right="0.3" x:Top="0.4"/>
            </PageSetup>
            <Print>
                <FitWidth>1</FitWidth>
                <FitHeight>1</FitHeight>
            </Print>
            <Selected/>
            <Panes>
                <Pane>
                    <Number>3</Number>
                    <ActiveRow>0</ActiveRow>
                    <ActiveCol>0</ActiveCol>
                </Pane>
            </Panes>
        </WorksheetOptions>

    </Worksheet>`;

        // =====================================================
        // ABA ESTOQUE: TABELA COMPLETA
        // =====================================================

        const larguras = cabecalho.map((col, i) => {
            const nome = normalizar(col);

            if (nome === 'id') return 155;
            if (nome.includes('produto')) return 270;
            if (nome.includes('patrimonio')) return 120;
            if (nome.includes('codigo')) return 145;
            if (nome.includes('lote')) return 210;
            if (nome.includes('categoria')) return 135;
            if (nome.includes('local')) return 155;
            if (nome.includes('validade')) return 145;
            if (nome.includes('status')) return 125;
            if (nome.includes('unidade')) return 90;
            if (nome.includes('saldo')) return 105;
            if (nome.includes('%')) return 105;
            if (nome.includes('cobertura')) return 115;
            if (nome.includes('empenho') || nome.includes('sei')) return 120;

            return [
                70, 220, 110, 110, 110, 120, 170, 120, 120,
                95, 75, 90, 80, 95, 110, 85, 130
            ][i] || 125;
        });

        const colunasEstoque = larguras.map((largura) =>
            `<Column ss:AutoFitWidth="0" ss:Width="${largura}"/>`
        ).join('');

        const cabecalhoEstoque = cabecalho.map((col) =>
            celula(col, 'TabelaCabecalho')
        ).join('');

        const linhasEstoque = dados.map((linhaDados, idx) => {
            const estilo = idx % 2 === 0 ? 'TabelaNormal' : 'TabelaZebra';

            const cells = linhaDados.map((valor, i) => {
                const nome = normalizar(cabecalho[i]);

                if (typeof valor === 'number' && Number.isFinite(valor)) {
                    const percentual =
                        nome.includes('%') ||
                        nome.includes('cobertura') ||
                        nome.includes('percentual');

                    return `<Cell ss:StyleID="${percentual ? 'TabelaPercentual' : 'TabelaNumero'}">
                    <Data ss:Type="Number">${valor}</Data>
                </Cell>`;
                }

                const texto = String(valor ?? '');
                let estiloCelula = estilo;

                if (
                    (nome.includes('status') || nome.includes('situacao')) &&
                    /comprar|reposicao|repor/i.test(texto)
                ) {
                    estiloCelula = 'Comprar';
                } else if (
                    (nome.includes('status') || nome.includes('situacao')) &&
                    /baixo/i.test(texto)
                ) {
                    estiloCelula = 'Baixo';
                } else if (
                    (nome.includes('status') || nome.includes('situacao')) &&
                    /normal|regular/i.test(texto)
                ) {
                    estiloCelula = 'Normal';
                } else if (
                    nome.includes('validade') &&
                    /vencid[oa]/i.test(texto)
                ) {
                    estiloCelula = 'Vencido';
                }

                return celula(texto, estiloCelula);
            }).join('');

            return linha(cells, 27);
        }).join('');

        const linhaCabecalhoEstoque = 4;

        const estoque = `
    <Worksheet ss:Name="${escapar(nomeAbaLimpo)}">

        <Table
            ss:ExpandedColumnCount="${totalCols}"
            ss:ExpandedRowCount="${dados.length + linhaCabecalhoEstoque}"
            x:FullColumns="1"
            x:FullRows="1">

            ${colunasEstoque}

            ${linha(
            celula('MACHSoft | RELATÓRIO DETALHADO DE ESTOQUE', 'Titulo', totalCols - 1),
            42
        )}

            ${linha(
            celula('Base consolidada de produtos e materiais', 'Subtitulo', totalCols - 1),
            25
        )}

            ${linha(
            celula('DADOS DETALHADOS • FILTROS DISPONÍVEIS NO CABEÇALHO', 'Secao', totalCols - 1),
            27
        )}

            ${linha(cabecalhoEstoque, 36)}

            ${linhasEstoque}

        </Table>

        <AutoFilter
            x:Range="R4C1:R${dados.length + 4}C${totalCols}"
            xmlns="urn:schemas-microsoft-com:office:excel"/>

        <WorksheetOptions xmlns="urn:schemas-microsoft-com:office:excel">

            <PageSetup>
                <Layout x:Orientation="Landscape"/>
                <PageMargins x:Bottom="0.4" x:Left="0.25"
                    x:Right="0.25" x:Top="0.4"/>
            </PageSetup>

            <Print>
                <FitWidth>1</FitWidth>
                <FitHeight>0</FitHeight>
            </Print>

            <FreezePanes/>
            <FrozenNoSplit/>
            <SplitHorizontal>4</SplitHorizontal>
            <TopRowBottomPane>4</TopRowBottomPane>
            <ActivePane>2</ActivePane>

        </WorksheetOptions>

    </Worksheet>`;

        // =====================================================
        // ARQUIVO FINAL COM DUAS ABAS
        // =====================================================

        return `<?xml version="1.0" encoding="UTF-8"?>
<?mso-application progid="Excel.Sheet"?>

<Workbook
    xmlns="urn:schemas-microsoft-com:office:spreadsheet"
    xmlns:o="urn:schemas-microsoft-com:office:office"
    xmlns:x="urn:schemas-microsoft-com:office:excel"
    xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"
    xmlns:html="http://www.w3.org/TR/REC-html40">

    ${estilos}

    ${dashboard}

    ${estoque}

</Workbook>`;
    }

    function exportarInventarioCsv() {
        try {
            const listaBase = typeof obterFiltradosInventarioAtual === 'function'
                ? obterFiltradosInventarioAtual()
                : dadosRelatorioAtuais;

            const origem = Array.isArray(listaBase) && listaBase.length
                ? listaBase
                : dadosRelatorioAtuais;

            if (!Array.isArray(origem) || !origem.length) {
                alert('Não há itens no estoque para exportar.');
                return;
            }

            // =====================================================
            // 1. IDENTIDADE E INFORMAÇÕES DO RELATÓRIO
            // =====================================================

            const agora = new Date();

            const dataArquivo = [
                agora.getFullYear(),
                String(agora.getMonth() + 1).padStart(2, '0'),
                String(agora.getDate()).padStart(2, '0')
            ].join('-');

            const responsavel =
                obterIdentificadorUsuarioRelatorio() || 'Não identificado';

            const geradoEm = agora.toLocaleString('pt-BR');

            const formatarNumero = (valor, casas = 0) =>
                Number(valor || 0).toLocaleString('pt-BR', {
                    minimumFractionDigits: casas,
                    maximumFractionDigits: casas
                });

            const totalUnidadesBase = origem.reduce(
                (acc, item) => acc + Number(item.quantidade ?? 0),
                0
            );

            // =====================================================
            // 2. INDICADORES GERENCIAIS
            // =====================================================

            let totalNormais = 0;
            let totalEstoqueBaixo = 0;
            let totalComprar = 0;
            let totalZerados = 0;
            let totalVencidos = 0;
            let totalAVencer = 0;
            let totalReposicao = 0;

            const totalCategorias = new Set();
            const totalLocais = new Set();

            let totalUnidadesReposicao = 0;
            let totalProdutosComValidade = 0;

            // =====================================================
            // 3. CABEÇALHO PROFISSIONAL
            // =====================================================

            const cabecalho = [
                'ID',
                'Produto',
                'Patrimônio',
                'SEI',
                'Empenho',
                'Código de Barras',
                'Lote / Validade',
                'Categoria',
                'Localização',
                'Saldo Atual',
                'Unidade',
                '% do Estoque',
                'Estoque Mínimo',
                'Cobertura (%)',
                'Status do Estoque',
                'Quantidade a Comprar',
                'Validade',
                'Situação da Validade',
                'Dias até Vencimento',
                'Necessidade de Reposição',
                'Saldo Acima do Mínimo',
                'Classificação Gerencial'
            ];

            // =====================================================
            // 4. PROCESSAMENTO DOS PRODUTOS
            // =====================================================

            const linhasEstruturadas = origem.map((item) => {

                const qtd = Number(item.quantidade ?? 0);
                const minimo = Number(item.estoque_minimo ?? 30);

                const classif = classificarItemEstoque(item);
                const validade = analisarValidade(item.validade);

                const pctNum = totalUnidadesBase > 0
                    ? Number(((qtd / totalUnidadesBase) * 100).toFixed(1))
                    : 0;

                const comprarQtd = classif.precisaReposicao
                    ? classif.falta
                    : 0;

                // ---------------------------------------------
                // Análise da validade
                // ---------------------------------------------

                let situacaoValidade = 'Não informado';
                let diasAteVencer = '';
                let dataValidade = String(item.validade || '').trim();

                if (!dataValidade || /indeterminado/i.test(dataValidade)) {

                    situacaoValidade = 'Indeterminado';

                } else {

                    let dia;
                    let mes;
                    let ano;

                    // Formato brasileiro: DD/MM/AAAA ou DD-MM-AAAA
                    const matchBR = dataValidade.match(
                        /^(\d{1,2})[\/-](\d{1,2})[\/-](\d{2,4})$/
                    );

                    // Formato internacional: AAAA-MM-DD ou AAAA/MM/DD
                    const matchISO = dataValidade.match(
                        /^(\d{4})[\/-](\d{1,2})[\/-](\d{1,2})$/
                    );

                    if (matchBR) {

                        dia = Number(matchBR[1]);
                        mes = Number(matchBR[2]);
                        ano = Number(matchBR[3]);

                        if (ano < 100) ano += 2000;

                    } else if (matchISO) {

                        ano = Number(matchISO[1]);
                        mes = Number(matchISO[2]);
                        dia = Number(matchISO[3]);
                    }

                    if (dia && mes && ano) {

                        const dataVal = new Date(ano, mes - 1, dia);

                        if (
                            dataVal.getFullYear() === ano &&
                            dataVal.getMonth() === mes - 1 &&
                            dataVal.getDate() === dia
                        ) {

                            const hoje = new Date();
                            hoje.setHours(0, 0, 0, 0);

                            dataVal.setHours(0, 0, 0, 0);

                            const diferenca = Math.round(
                                (dataVal - hoje) / 86400000
                            );

                            diasAteVencer = diferenca;

                            if (diferenca < 0) {
                                situacaoValidade = 'VENCIDO';
                            } else if (diferenca === 0) {
                                situacaoValidade = 'VENCE HOJE';
                            } else if (diferenca <= 30) {
                                situacaoValidade = 'A VENCER';
                            } else {
                                situacaoValidade = 'VÁLIDO';
                            }

                            dataValidade = dataVal.toLocaleDateString('pt-BR');
                        }
                    }
                }

                // ---------------------------------------------
                // Indicadores de estoque
                // ---------------------------------------------

                if (qtd <= 0) {
                    totalZerados++;
                }

                if (classif.label === 'Normal') {
                    totalNormais++;
                } else if (classif.label === 'Estoque Baixo') {
                    totalEstoqueBaixo++;
                } else if (classif.label === 'Comprar') {
                    totalComprar++;
                }

                if (situacaoValidade === 'VENCIDO') {
                    totalVencidos++;
                }

                if (
                    situacaoValidade === 'A VENCER' ||
                    situacaoValidade === 'VENCE HOJE'
                ) {
                    totalAVencer++;
                }

                if (classif.precisaReposicao) {
                    totalReposicao++;
                    totalUnidadesReposicao += Number(classif.falta || 0);
                }

                if (item.validade) {
                    totalProdutosComValidade++;
                }

                if (item.categoria) {
                    totalCategorias.add(String(item.categoria).trim());
                }

                if (item.localizacao) {
                    totalLocais.add(String(item.localizacao).trim());
                }

                // ---------------------------------------------
                // Indicadores adicionais
                // ---------------------------------------------

                const saldoAcimaMinimo = Math.max(qtd - minimo, 0);

                let classificacaoGerencial = 'ESTOQUE REGULAR';

                if (qtd <= 0) {
                    classificacaoGerencial = 'CRÍTICO - SEM ESTOQUE';
                } else if (situacaoValidade === 'VENCIDO') {
                    classificacaoGerencial = 'ATENÇÃO - PRODUTO VENCIDO';
                } else if (classif.precisaReposicao) {
                    classificacaoGerencial = 'ATENÇÃO - REPOSIÇÃO';
                } else if (situacaoValidade === 'A VENCER') {
                    classificacaoGerencial = 'ATENÇÃO - VALIDADE PRÓXIMA';
                }

                return [
                    item.id ?? '',
                    item.produto || '-',
                    item.patrimonio || '-',
                    item.sei || '-',
                    item.empenho || '-',
                    item.codigo_barras || '-',
                    item.lote_resumo || item.numero_lote || '-',
                    item.categoria || '-',
                    item.localizacao || '-',
                    qtd,
                    item.un_medida || '-',
                    pctNum,
                    minimo,
                    classif.coberturaPct,
                    classif.label,
                    comprarQtd,
                    dataValidade || '-',
                    situacaoValidade,
                    diasAteVencer,
                    classif.precisaReposicao ? 'SIM' : 'NÃO',
                    saldoAcimaMinimo,
                    classificacaoGerencial
                ];
            });

            // =====================================================
            // 5. RESUMO EXECUTIVO
            // =====================================================

            const percentualNormal = origem.length
                ? ((totalNormais / origem.length) * 100).toFixed(1)
                : '0.0';

            const percentualReposicao = origem.length
                ? ((totalReposicao / origem.length) * 100).toFixed(1)
                : '0.0';

            const percentualVencidos = origem.length
                ? ((totalVencidos / origem.length) * 100).toFixed(1)
                : '0.0';

            const resumoMeta = [
                ['ORGANIZAÇÃO', 'MACHSoft - Gestão Inteligente de Estoque'],
                ['RELATÓRIO', 'RELATÓRIO GERENCIAL DE INVENTÁRIO'],
                ['DATA DE EMISSÃO', geradoEm],
                ['RESPONSÁVEL PELA EMISSÃO', responsavel],

                ['INDICADORES GERAIS', ''],
                ['TOTAL DE PRODUTOS', formatarNumero(origem.length)],
                ['TOTAL DE UNIDADES EM ESTOQUE', formatarNumero(totalUnidadesBase)],
                ['CATEGORIAS CADASTRADAS', formatarNumero(totalCategorias.size)],
                ['LOCAIS DE ARMAZENAMENTO', formatarNumero(totalLocais.size)],

                ['SITUAÇÃO DO ESTOQUE', ''],
                ['ESTOQUE NORMAL', formatarNumero(totalNormais)],
                ['ESTOQUE BAIXO', formatarNumero(totalEstoqueBaixo)],
                ['PRODUTOS PARA COMPRA', formatarNumero(totalComprar)],
                ['PRODUTOS SEM ESTOQUE', formatarNumero(totalZerados)],
                ['PRODUTOS COM NECESSIDADE DE REPOSIÇÃO', formatarNumero(totalReposicao)],
                ['UNIDADES NECESSÁRIAS PARA REPOSIÇÃO', formatarNumero(totalUnidadesReposicao)],
                ['PERCENTUAL DE PRODUTOS NORMAIS', `${percentualNormal}%`],
                ['PERCENTUAL COM NECESSIDADE DE REPOSIÇÃO', `${percentualReposicao}%`],

                ['CONTROLE DE VALIDADE', ''],
                ['PRODUTOS COM VALIDADE VENCIDA', formatarNumero(totalVencidos)],
                ['PRODUTOS PRÓXIMOS DO VENCIMENTO', formatarNumero(totalAVencer)],
                ['PRODUTOS COM VALIDADE INFORMADA', formatarNumero(totalProdutosComValidade)],
                ['PERCENTUAL DE PRODUTOS VENCIDOS', `${percentualVencidos}%`],

                ['OBSERVAÇÃO', 'Os indicadores foram calculados com base nos produtos incluídos nesta exportação.'],
                ['CRITÉRIO DE REPOSIÇÃO', 'Saldo atual igual ou inferior ao estoque mínimo cadastrado.'],
                ['CRITÉRIO DE VALIDADE', 'Próximo do vencimento: até 30 dias.'],
                ['FONTE DOS DADOS', 'Sistema de Controle de Estoque MACHSoft']
            ];

            // =====================================================
            // 6. GERAÇÃO DO EXCEL
            // =====================================================

            if (typeof gerarXmlPlanilhaExcel !== 'function') {
                throw new Error(
                    'A função gerarXmlPlanilhaExcel não foi encontrada. Verifique se ela está declarada no arquivo relatorios.js.'
                );
            }

            const xmlExcel = gerarXmlPlanilhaExcel(
                'Estoque',
                cabecalho,
                linhasEstruturadas,
                resumoMeta
            );

            if (!xmlExcel || typeof xmlExcel !== 'string') {
                throw new Error('Não foi possível gerar o conteúdo do Excel.');
            }

            // =====================================================
            // 7. DOWNLOAD DO ÚNICO ARQUIVO EXCEL
            // =====================================================

            const blobXls = new Blob(
                ['\uFEFF' + xmlExcel],
                {
                    type: 'application/vnd.ms-excel;charset=utf-8;'
                }
            );

            const urlXls = URL.createObjectURL(blobXls);
            const linkXls = document.createElement('a');

            linkXls.href = urlXls;
            linkXls.download = `estoque-gerencial-${dataArquivo}.xls`;

            document.body.appendChild(linkXls);
            linkXls.click();
            linkXls.remove();

            setTimeout(() => {
                URL.revokeObjectURL(urlXls);
            }, 1500);

            // =====================================================
            // 8. INTEGRAÇÃO OPCIONAL COM GOOGLE PLANILHAS
            // =====================================================

            const webhookUrl =
                localStorage.getItem('googleSheetsWebhookUrl') || '';

            if (webhookUrl) {

                fetch(webhookUrl, {
                    method: 'POST',

                    headers: {
                        'Content-Type': 'text/plain;charset=utf-8'
                    },

                    body: JSON.stringify({

                        titulo: `Estoque - MACHSoft (${dataArquivo})`,

                        responsavel,
                        geradoEm,

                        totalItens: origem.length,
                        totalUnidades: totalUnidadesBase,

                        indicadores: {
                            totalNormais,
                            totalEstoqueBaixo,
                            totalComprar,
                            totalZerados,
                            totalVencidos,
                            totalAVencer,
                            totalReposicao,
                            totalUnidadesReposicao,
                            totalCategorias: totalCategorias.size,
                            totalLocais: totalLocais.size
                        },

                        resumo: resumoMeta,

                        cabecalho,
                        itens: origem

                    })

                })
                    .then((r) => {
                        if (!r.ok) {
                            throw new Error(`Erro HTTP ${r.status}`);
                        }

                        return r.json();
                    })
                    .then((res) => {

                        if (res && res.url) {

                            const abrir = confirm(
                                'Dados enviados ao Google Planilhas. Deseja abrir a planilha agora?'
                            );

                            if (abrir) {
                                window.open(
                                    res.url,
                                    '_blank',
                                    'noopener,noreferrer'
                                );
                            }
                        }
                    })
                    .catch((err) => {
                        console.warn(
                            'Falha ao enviar para Google Planilhas:',
                            err
                        );
                    });
            }

            // =====================================================
            // 9. REGISTRO DA EXPORTAÇÃO
            // =====================================================

            console.log('======================================');
            console.log('RELATÓRIO MACHSoft EXPORTADO');
            console.log('======================================');
            console.log('Produtos:', origem.length);
            console.log('Unidades:', totalUnidadesBase);
            console.log('Estoque normal:', totalNormais);
            console.log('Estoque baixo:', totalEstoqueBaixo);
            console.log('Para comprar:', totalComprar);
            console.log('Vencidos:', totalVencidos);
            console.log('Próximos do vencimento:', totalAVencer);
            console.log('Reposição necessária:', totalUnidadesReposicao);
            console.log('Responsável:', responsavel);
            console.log('Arquivo:', `estoque-gerencial-${dataArquivo}.xls`);
            console.log('======================================');

        } catch (erro) {

            console.error('ERRO AO EXPORTAR RELATÓRIO:', erro);

            alert(
                'Não foi possível exportar o relatório Excel.\n\n' +
                'Erro: ' + (erro.message || erro)
            );
        }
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
                        <button type="button" id="btn-exportar-csv"
                            class="btn-relatorio-csv">Exportar Excel</button>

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

            if (e.target.id === 'btn-exportar-csv') {
                exportarInventarioCsv();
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

    function fatiarPagina30(lista, pagina = 1) {
        const arr = Array.isArray(lista) ? lista : [];
        const totalPaginas = Math.max(1, Math.ceil(arr.length / TAMANHO_PAGINA_30));
        const paginaSegura = Math.min(Math.max(1, Number(pagina) || 1), totalPaginas);
        const inicio = (paginaSegura - 1) * TAMANHO_PAGINA_30;
        const fim = inicio + TAMANHO_PAGINA_30;
        return {
            itensPagina: arr.slice(inicio, fim),
            paginaAtual: paginaSegura,
            totalPaginas,
            totalItens: arr.length,
            inicioIndex: arr.length ? inicio + 1 : 0,
            fimIndex: Math.min(fim, arr.length)
        };
    }

    function montarBlocoReposicao(lista) {
        const ordenada = [...(Array.isArray(lista) ? lista : [])].sort((a, b) => {
            const ca = classificarItemEstoque(a);
            const cb = classificarItemEstoque(b);
            if (ca.prioridade !== cb.prioridade) return ca.prioridade - cb.prioridade;
            if (cb.falta !== ca.falta) return cb.falta - ca.falta;
            return String(a.produto || '').localeCompare(String(b.produto || ''), 'pt-BR');
        });

        if (!ordenada.length) {
            return `
                <div class="relatorio-bloco bloco-reposicao-ok">
                    <div class="bloco-cabecalho">
                        <h3>Fila de Reposição</h3>
                        <small>Todos os itens estão acima do estoque mínimo</small>
                    </div>
                    <p class="reposicao-msg-ok">
                        Nenhum item exige compra ou reposição imediata.
                    </p>
                </div>
            `;
        }

        const totalUnidadesComprar = ordenada.reduce(
            (acc, item) => acc + classificarItemEstoque(item).falta,
            0
        );

        const cards = ordenada.map(item => {
            const qtd = Number(item.quantidade ?? 0);
            const minimo = Number(item.estoque_minimo ?? 30);
            const classif = classificarItemEstoque(item);
            const un = item.un_medida ? ` ${escaparHtml(item.un_medida)}` : '';
            const docs = [
                item.patrimonio ? `Patrim.: ${escaparHtml(item.patrimonio)}` : '',
                item.sei ? `SEI: ${escaparHtml(item.sei)}` : '',
                item.empenho ? `Emp: ${escaparHtml(item.empenho)}` : ''
            ].filter(Boolean).join(' • ');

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
                        ${docs ? `<span>${docs}</span>` : ''}
                    </div>

                    <div class="reposicao-metricas">
                        <span>Saldo: <strong>${qtd}${un}</strong></span>
                        <span>Mínimo: <strong>${minimo}${un}</strong></span>
                        <span>Cobertura: <strong>${classif.coberturaPct}%</strong></span>
                        <span>Comprar: <strong>+${classif.falta}${un}</strong></span>
                    </div>
                </div>
            `;
        }).join('');

        return `
            <div class="relatorio-bloco bloco-reposicao-alerta">
                <div class="bloco-cabecalho">
                    <h3>Fila Prioritária de Reposição</h3>
                    <small>${ordenada.length} item(ns) • +${totalUnidadesComprar.toLocaleString('pt-BR')} unidade(s) a comprar</small>
                </div>

                <div class="reposicao-grid">${cards}</div>
            </div>
        `;
    }

    function montarBlocoCategorias(lista, totalProdutos, totalUnidadesGeral) {
        const categorias = {};

        lista.forEach(item => {
            const nome = String(item.categoria || 'Sem categoria').trim();
            if (!categorias[nome]) {
                categorias[nome] = { produtos: 0, unidades: 0, reposicao: 0, comprarQtd: 0 };
            }

            const classif = classificarItemEstoque(item);
            categorias[nome].produtos++;
            categorias[nome].unidades += Number(item.quantidade ?? 0);
            if (classif.precisaReposicao) {
                categorias[nome].reposicao++;
                categorias[nome].comprarQtd += classif.falta;
            }
        });

        const ordenadas = Object.entries(categorias)
            .sort((a, b) => b[1].unidades - a[1].unidades || b[1].produtos - a[1].produtos);

        if (!ordenadas.length) {
            return '';
        }

        const cards = ordenadas.map(([nome, dados]) => {
            const pctUnidades = totalUnidadesGeral > 0
                ? (dados.unidades / totalUnidadesGeral) * 100
                : (totalProdutos ? (dados.produtos / totalProdutos) * 100 : 0);

            const pendenciaTexto = dados.reposicao > 0
                ? ` • ${dados.reposicao} crítico(s) (+${dados.comprarQtd.toLocaleString('pt-BR')} un.)`
                : ' • Estoque regular';

            return `
                <div class="categoria-card">
                    <strong>${escaparHtml(nome)}</strong>
                    <small>
                        ${dados.produtos} item(ns) •
                        ${dados.unidades.toLocaleString('pt-BR')} un. (${pctUnidades.toFixed(1)}%)
                    </small>
                    <small>${escaparHtml(pendenciaTexto.replace(/^ • /, ''))}</small>

                    <div class="categoria-barra">
                        <span style="width:${Math.min(pctUnidades, 100).toFixed(1)}%"></span>
                    </div>
                </div>
            `;
        }).join('');

        return `
            <div class="relatorio-bloco">
                <div class="bloco-cabecalho">
                    <h3>Resumo por Categoria</h3>
                    <small>${ordenadas.length} categoria(s) • Peso em unidades e necessidade de compra</small>
                </div>

                <div class="categoria-grid">${cards}</div>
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
                    <small>${pendentes.length} pendente(s)</small>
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
                    <td colspan="8" class="relatorio-vazio">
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
                    <td>${escaparHtml(reg.aprovado_por || '-')}</td>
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
                    <td colspan="12" class="relatorio-vazio">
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
            const seiEmp = [
                item.sei ? `SEI: ${escaparHtml(item.sei)}` : '',
                item.empenho ? `Emp: ${escaparHtml(item.empenho)}` : ''
            ].filter(Boolean).join('<br>') || '-';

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
                <tr class="${qtd <= 0 ? 'linha-vencida' : ''}">
                    <td title="${escaparHtml(item.id)}">
                        ${escaparHtml(item.id)}
                    </td>

                    <td><strong>${escaparHtml(item.produto || '-')}</strong></td>

                    <td>${escaparHtml(item.patrimonio || '-')}</td>

                    <td>${seiEmp}</td>

                    <td><strong>${escaparHtml(loteTexto)}</strong></td>

                    <td>${escaparHtml(item.categoria || '-')}</td>

                    <td>${escaparHtml(item.localizacao || '-')}</td>

                    <td>
                        <strong>${qtd}</strong> ${unidade}
                        <small>(${percentual}%)</small>
                    </td>

                    <td>${minimo} <small>(${classif.coberturaPct}%)</small></td>

                    <td>
                        <span class="badge ${classif.badgeClasse}">
                            ${classif.label}
                        </span>
                    </td>

                    <td><strong>${classif.precisaReposicao ? classif.falta : 0}</strong></td>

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
                    <td colspan="8" class="relatorio-vazio">Sem movimentações de unidades para comparar anos.</td>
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
        const modal = garantirModalRelatorio();
        const conteudo = document.getElementById('relatorio-conteudo');
        const metaEl = document.getElementById('relatorio-meta');

        modal.style.display = 'flex';

        conteudo.innerHTML = `
            <div class="relatorio-carregando">
                Carregando informações consolidadas do estoque (${TAMANHO_PAGINA_30} registros por página)...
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
                itens,
                linhasLotes,
                entregasBrutas,
                unidadesBrutas,
                pendentesBrutas
            ] = await Promise.all([
                buscarTodasPaginasSupabase(`${SUPABASE_URL}/rest/v1/produtos?select=*&order=id.desc`, headers),
                buscarTodasPaginasSupabase(`${SUPABASE_URL}/rest/v1/lotes_produto?select=*&order=id.desc`, headers),
                buscarTodasPaginasSupabase(`${SUPABASE_URL}/rest/v1/entregas_unidade?select=*&status_aprovacao=neq.pendente&order=competencia.desc,id.desc`, headers),
                buscarTodasPaginasSupabase(`${SUPABASE_URL}/rest/v1/unidades?select=id,nome&order=nome.asc`, headers),
                buscarTodasPaginasSupabase(`${SUPABASE_URL}/rest/v1/entregas_unidade?select=*&status_aprovacao=eq.pendente&order=id.desc`, headers)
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
            const categoriasDisponiveis = [...new Set(
                dadosRelatorioAtuais.map((item) => String(item.categoria || '').trim()).filter(Boolean)
            )].sort((a, b) => a.localeCompare(b, 'pt-BR'));

            const agora = new Date();
            const responsavelRelatorio =
                obterIdentificadorUsuarioRelatorio() || 'Usuário não identificado';

            const dataHora = agora.toLocaleString('pt-BR');

            metaEl.innerHTML = `
                <span>Gerado em: <strong>${escaparHtml(dataHora)}</strong></span>
                <span>•</span>
                <span>Responsável: <strong>${escaparHtml(responsavelRelatorio)}</strong></span>
                <span>•</span>
                <span>Base: <strong>Consolidada (${TAMANHO_PAGINA_30} registros/página)</strong></span>
            `;

            const totalProdutos = dadosRelatorioAtuais.length;

            const totalUnidades = dadosRelatorioAtuais.reduce(
                (acc, item) => acc + Number(item.quantidade ?? 0),
                0
            );

            const itensReposicao = dadosRelatorioAtuais.filter(
                item => classificarItemEstoque(item).precisaReposicao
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

            let paginaInventario = 1;
            let paginaConsumo = 1;

            conteudo.innerHTML = `
                <div class="relatorio-aviso-limite">
                    Totais e comparativos calculados sobre todos os registros carregados, com exibição paginada em blocos de ${TAMANHO_PAGINA_30} itens por página.
                </div>

                ${htmlPendentes}

                <div class="relatorio-filtros-inline" style="margin-top: 16px; margin-bottom: 16px;">
                    <button type="button" id="aba-relatorio-geral" style="font-weight: 700;">Visão Geral &amp; Estoque</button>
                    <button type="button" id="aba-relatorio-unidades">Unidades</button>
                </div>

                <div id="painel-relatorio-geral">
                    <div class="relatorio-secao-titulo">
                        <h3>Posição de Estoque</h3>
                        <small>Base consolidada (${totalProdutos} itens cadastrados)</small>
                    </div>

                    <div class="relatorio-resumo-grid">
                        <div class="relatorio-kpi">
                            <span>Total de Itens</span>
                            <strong>${totalProdutos.toLocaleString('pt-BR')}</strong>
                            <small>SKUs / registros ativos</small>
                        </div>

                        <div class="relatorio-kpi destaque-azul">
                            <span>Unidades em Estoque</span>
                            <strong>${totalUnidades.toLocaleString('pt-BR')}</strong>
                            <small>Saldo físico total</small>
                        </div>

                        <div class="relatorio-kpi destaque-ok">
                            <span>Estoque Regular</span>
                            <strong>${itensNormais.length}</strong>
                            <small>Acima do estoque mínimo</small>
                        </div>

                        <div class="relatorio-kpi destaque-alerta">
                            <span>Reposição / Compra</span>
                            <strong>${itensReposicao.length}</strong>
                            <small>+${totalComprar.toLocaleString('pt-BR')} un. sugeridas</small>
                        </div>

                        <div class="relatorio-kpi destaque-aviso">
                            <span>Itens Zerados</span>
                            <strong>${produtosZerados}</strong>
                            <small>Sem saldo disponível</small>
                        </div>
                    </div>

                    ${montarBlocoCategorias(dadosRelatorioAtuais, totalProdutos, totalUnidades)}

                    ${montarBlocoReposicao(itensReposicao)}

                    <div class="relatorio-bloco">
                        <div class="bloco-cabecalho relatorio-tabela-controles">
                            <h3>Inventário Completo</h3>

                            <div class="relatorio-filtros-inline">
                                <input
                                    type="text"
                                    id="filtro-relatorio-texto"
                                    placeholder="Buscar produto, patrimônio, SEI, empenho, lote, código ou local..."
                                >

                                <select id="filtro-relatorio-categoria">
                                    <option value="">Todas as categorias</option>
                                    ${categoriasDisponiveis.map((c) => `<option value="${escaparHtml(c)}">${escaparHtml(c)}</option>`).join('')}
                                </select>

                                <select id="filtro-relatorio-situacao">
                                    <option value="todos">Todos os itens</option>
                                    <option value="reposicao">Comprar / Estoque baixo</option>
                                    <option value="ok">Estoque regular</option>
                                    <option value="zerados">Sem estoque (zerados)</option>
                                </select>
                            </div>
                        </div>

                        <div class="relatorio-tabela-wrap">
                            <table class="relatorio-tabela">
                                <thead>
                                    <tr>
                                        <th>ID</th>
                                        <th>Produto</th>
                                        <th>Patrimônio</th>
                                        <th>SEI / Empenho</th>
                                        <th>Lote</th>
                                        <th>Categoria</th>
                                        <th>Local</th>
                                        <th>Saldo</th>
                                        <th>Mínimo / Cob.</th>
                                        <th>Status</th>
                                        <th>Comprar</th>
                                        <th>Validade</th>
                                    </tr>
                                </thead>

                                <tbody id="corpo-tabela-relatorio"></tbody>
                            </table>
                        </div>

                        <div class="relatorio-paginacao">
                            <span id="total-itens-relatorio"></span>
                            <div class="relatorio-paginacao-botoes">
                                <button type="button" id="pag-inv-ant">Anterior</button>
                                <span id="pag-inv-info">Página 1 / 1</span>
                                <button type="button" id="pag-inv-prox">Próxima</button>
                            </div>
                        </div>
                    </div>
                </div>

                <div id="painel-relatorio-unidades" style="display: none;">
                    <div class="relatorio-bloco">
                        <div class="bloco-cabecalho relatorio-tabela-controles">
                            <div>
                                <h3>Consumo por Unidade e Mês</h3>
                                <small id="resumo-consumo-unidade">
                                    ${entregasUnidade.length} entrega(s) • ${totalConsumidoUnidades.toLocaleString('pt-BR')} unidade(s) consumida(s)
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
                                        <th>Aprovado por</th>
                                        <th>Data / Hora</th>
                                    </tr>
                                </thead>
                                <tbody id="corpo-tabela-consumo-unidade"></tbody>
                            </table>
                        </div>

                        <div class="relatorio-paginacao">
                            <span id="pag-cons-resumo"></span>
                            <div class="relatorio-paginacao-botoes">
                                <button type="button" id="pag-cons-ant">Anterior</button>
                                <span id="pag-cons-info">Página 1 / 1</span>
                                <button type="button" id="pag-cons-prox">Próxima</button>
                            </div>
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
                    MACHSoft • Sistema de Controle de Estoque (Paginação: ${TAMANHO_PAGINA_30} registros/página)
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
            const selectCategoria = document.getElementById('filtro-relatorio-categoria');
            const selectFiltro = document.getElementById('filtro-relatorio-situacao');
            const corpoTabela = document.getElementById('corpo-tabela-relatorio');
            const totalEl = document.getElementById('total-itens-relatorio');
            const pagInvInfo = document.getElementById('pag-inv-info');
            const btnInvAnt = document.getElementById('pag-inv-ant');
            const btnInvProx = document.getElementById('pag-inv-prox');

            function obterFiltradosInventario() {
                const termo = (inputFiltro.value || '').trim().toLowerCase();
                const categoriaSel = selectCategoria ? selectCategoria.value : '';
                const situacao = selectFiltro.value;

                return dadosRelatorioAtuais.filter(item => {
                    const nome = String(item.produto || '').toLowerCase();
                    const patrimonio = String(item.patrimonio || '').toLowerCase();
                    const sei = String(item.sei || '').toLowerCase();
                    const empenho = String(item.empenho || '').toLowerCase();
                    const codigoBarras = String(item.codigo_barras || '').toLowerCase();
                    const lote = String(item.lote_resumo || item.numero_lote || '').toLowerCase();
                    const categoria = String(item.categoria || '').trim();
                    const categoriaLower = categoria.toLowerCase();
                    const local = String(item.localizacao || '').toLowerCase();
                    const id = String(item.id || '').toLowerCase();

                    const correspondeCategoria = !categoriaSel || categoria === categoriaSel;

                    const correspondeTexto =
                        !termo ||
                        nome.includes(termo) ||
                        patrimonio.includes(termo) ||
                        sei.includes(termo) ||
                        empenho.includes(termo) ||
                        codigoBarras.includes(termo) ||
                        lote.includes(termo) ||
                        categoriaLower.includes(termo) ||
                        local.includes(termo) ||
                        id.includes(termo);

                    const classif = classificarItemEstoque(item);
                    const zerado = Number(item.quantidade ?? 0) <= 0;

                    let correspondeSituacao = true;

                    if (situacao === 'reposicao') {
                        correspondeSituacao = classif.precisaReposicao;
                    } else if (situacao === 'ok') {
                        correspondeSituacao = !classif.precisaReposicao;
                    } else if (situacao === 'zerados') {
                        correspondeSituacao = zerado;
                    }

                    return correspondeCategoria && correspondeTexto && correspondeSituacao;
                });
            }

            obterFiltradosInventarioAtual = obterFiltradosInventario;

            function renderizarPaginaInventario() {
                const filtrados = obterFiltradosInventario();
                const pag = fatiarPagina30(filtrados, paginaInventario);
                paginaInventario = pag.paginaAtual;

                corpoTabela.innerHTML = montarLinhasTabela(pag.itensPagina, totalUnidades);
                totalEl.textContent = pag.totalItens
                    ? `Exibindo ${pag.inicioIndex}–${pag.fimIndex} de ${pag.totalItens} filtrado(s) (${totalProdutos} no total)`
                    : `0 produtos encontrados (${totalProdutos} no total)`;

                if (pagInvInfo) pagInvInfo.textContent = `Página ${pag.paginaAtual} / ${pag.totalPaginas}`;
                if (btnInvAnt) btnInvAnt.disabled = pag.paginaAtual <= 1;
                if (btnInvProx) btnInvProx.disabled = pag.paginaAtual >= pag.totalPaginas;
            }

            function aplicarFiltros() {
                paginaInventario = 1;
                renderizarPaginaInventario();
            }

            inputFiltro.addEventListener('input', aplicarFiltros);
            selectCategoria?.addEventListener('change', aplicarFiltros);
            selectFiltro.addEventListener('change', aplicarFiltros);
            btnInvAnt?.addEventListener('click', () => {
                if (paginaInventario > 1) {
                    paginaInventario -= 1;
                    renderizarPaginaInventario();
                }
            });
            btnInvProx?.addEventListener('click', () => {
                const filtrados = obterFiltradosInventario();
                const totalPag = Math.max(1, Math.ceil(filtrados.length / TAMANHO_PAGINA_30));
                if (paginaInventario < totalPag) {
                    paginaInventario += 1;
                    renderizarPaginaInventario();
                }
            });
            renderizarPaginaInventario();

            const selMesConsumo = document.getElementById('filtro-consumo-mes');
            const selUnidadeConsumo = document.getElementById('filtro-consumo-unidade');
            const inpMaterialConsumo = document.getElementById('filtro-consumo-material');
            const corpoConsumo = document.getElementById('corpo-tabela-consumo-unidade');
            const resumoConsumo = document.getElementById('resumo-consumo-unidade');
            const pctEl = document.getElementById('bloco-percentual-unidade');
            const detalheMatEl = document.getElementById('corpo-detalhe-unidade-material');
            const mesBodyEl = document.getElementById('corpo-comparativo-meses');
            const anoBodyEl = document.getElementById('corpo-comparativo-anos');
            const pagConsResumo = document.getElementById('pag-cons-resumo');
            const pagConsInfo = document.getElementById('pag-cons-info');
            const btnConsAnt = document.getElementById('pag-cons-ant');
            const btnConsProx = document.getElementById('pag-cons-prox');

            function obterFiltradosConsumo() {
                const mesSel = selMesConsumo ? selMesConsumo.value : '';
                const uniSel = selUnidadeConsumo ? selUnidadeConsumo.value : '';
                const termo = inpMaterialConsumo ? inpMaterialConsumo.value.trim().toLowerCase() : '';

                return entregasUnidade.filter((reg) => {
                    const bateMes = !mesSel || reg.competencia === mesSel;
                    const bateUni = !uniSel || reg.unidadeNome === uniSel;
                    const bateTexto = !termo ||
                        String(reg.material || '').toLowerCase().includes(termo) ||
                        String(reg.lote_exibicao || '').toLowerCase().includes(termo) ||
                        String(reg.responsavel || '').toLowerCase().includes(termo) ||
                        String(reg.aprovado_por || '').toLowerCase().includes(termo);
                    return bateMes && bateUni && bateTexto;
                });
            }

            function renderizarConsumoAtual(resetarPagina = false) {
                if (resetarPagina) paginaConsumo = 1;
                const filtrados = obterFiltradosConsumo();
                const pag = fatiarPagina30(filtrados, paginaConsumo);
                paginaConsumo = pag.paginaAtual;

                const totalQtd = filtrados.reduce((acc, r) => acc + r.quantidade_entregue, 0);
                if (corpoConsumo) corpoConsumo.innerHTML = montarLinhasConsumoUnidade(pag.itensPagina);
                if (resumoConsumo) {
                    resumoConsumo.textContent = `${filtrados.length} entrega(s) • ${totalQtd.toLocaleString('pt-BR')} unidade(s) consumida(s)`;
                }
                if (pagConsResumo) {
                    pagConsResumo.textContent = pag.totalItens
                        ? `Exibindo ${pag.inicioIndex}–${pag.fimIndex} de ${pag.totalItens} entrega(s) (${TAMANHO_PAGINA_30}/pág.)`
                        : '0 entrega(s)';
                }
                if (pagConsInfo) pagConsInfo.textContent = `Página ${pag.paginaAtual} / ${pag.totalPaginas}`;
                if (btnConsAnt) btnConsAnt.disabled = pag.paginaAtual <= 1;
                if (btnConsProx) btnConsProx.disabled = pag.paginaAtual >= pag.totalPaginas;

                if (pctEl) pctEl.innerHTML = montarResumoPercentualUnidade(filtrados);
                if (detalheMatEl) detalheMatEl.innerHTML = montarDetalheUnidadeMaterial(filtrados);
                if (mesBodyEl) mesBodyEl.innerHTML = montarComparativoMeses(filtrados);
                if (anoBodyEl) anoBodyEl.innerHTML = montarComparativoAnos(filtrados);
            }

            selMesConsumo?.addEventListener('change', () => renderizarConsumoAtual(true));
            selUnidadeConsumo?.addEventListener('change', () => renderizarConsumoAtual(true));
            inpMaterialConsumo?.addEventListener('input', () => renderizarConsumoAtual(true));
            btnConsAnt?.addEventListener('click', () => {
                if (paginaConsumo > 1) {
                    paginaConsumo -= 1;
                    renderizarConsumoAtual(false);
                }
            });
            btnConsProx?.addEventListener('click', () => {
                const filtrados = obterFiltradosConsumo();
                const totalPag = Math.max(1, Math.ceil(filtrados.length / TAMANHO_PAGINA_30));
                if (paginaConsumo < totalPag) {
                    paginaConsumo += 1;
                    renderizarConsumoAtual(false);
                }
            });
            renderizarConsumoAtual(true);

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

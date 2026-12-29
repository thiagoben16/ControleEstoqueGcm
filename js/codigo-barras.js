(function inicializarLeitorCodigoBarras() {
    const APROVADORES_SAIDA = Array.isArray(window.APROVADORES_SAIDA_GLOBAL)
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

    function obterTokenValidoCB() {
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

    function obterHeadersCB(extra = {}) {
        if (typeof obterHeadersSupabase === 'function') {
            return obterHeadersSupabase(extra);
        }

        const tk = obterTokenValidoCB();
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

    function ehAprovadorSaida() {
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

        return refs.some((r) => APROVADORES_SAIDA.map(norm).includes(r));
    }

    function escaparValorFiltro(valor) {
        return String(valor || '').replace(/[(),]/g, ' ').trim();
    }

    function montarFiltroCodigo(codigo) {
        const limpo = escaparValorFiltro(codigo);
        const encoded = encodeURIComponent(limpo);
        return `or=(codigo_barras.eq.${encoded},numero_lote.eq.${encoded})`;
    }

    function aplicarBinarizacaoOtsu(ctx, w, altura) {
        const imgData = ctx.getImageData(0, 0, w, altura);
        const data = imgData.data;
        const hist = new Array(256).fill(0);
        const total = w * altura;

        for (let i = 0; i < data.length; i += 4) {
            const lum = Math.round(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]);
            data[i] = data[i + 1] = data[i + 2] = lum;
            hist[lum]++;
        }

        let somaTotal = 0;
        for (let t = 0; t < 256; t++) somaTotal += t * hist[t];

        let somaB = 0;
        let pesoB = 0;
        let maxVar = 0;
        let limiar = 128;

        for (let t = 0; t < 256; t++) {
            pesoB += hist[t];
            if (pesoB === 0) continue;
            const pesoF = total - pesoB;
            if (pesoF === 0) break;

            somaB += t * hist[t];
            const mediaB = somaB / pesoB;
            const mediaF = (somaTotal - somaB) / pesoF;
            const varEntre = pesoB * pesoF * (mediaB - mediaF) ** 2;

            if (varEntre > maxVar) {
                maxVar = varEntre;
                limiar = t;
            }
        }

        for (let i = 0; i < data.length; i += 4) {
            const v = data[i] >= limiar ? 255 : 0;
            data[i] = data[i + 1] = data[i + 2] = v;
        }
        ctx.putImageData(imgData, 0, 0);
    }

    async function decodificarImagemComPreProcessamento(arquivo) {
        if (!arquivo || typeof window.ZXing === 'undefined') return null;

        const objectUrl = URL.createObjectURL(arquivo);
        const img = new Image();
        let containerTemp = null;

        try {
            await new Promise((resolve, reject) => {
                img.onload = resolve;
                img.onerror = reject;
                img.src = objectUrl;
            });

            const canvas = document.createElement('canvas');
            const ctx = canvas.getContext('2d', { willReadFrequently: true });
            const escala = img.width < 800 ? 2 : 1;
            canvas.width = Math.max(1, Math.round(img.width * escala));
            canvas.height = Math.max(1, Math.round(img.height * escala));
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

            containerTemp = document.createElement('div');
            containerTemp.style.cssText = 'position:fixed;left:-9999px;top:-9999px;opacity:0;pointer-events:none;';
            containerTemp.appendChild(canvas);
            document.body.appendChild(containerTemp);

            const leitor = new window.ZXing.BrowserMultiFormatReader();

            try {
                const res = await leitor.decodeFromCanvas(canvas);
                if (res && res.getText) return res.getText().trim();
            } catch (_) {}

            aplicarBinarizacaoOtsu(ctx, canvas.width, canvas.height);
            try {
                const resBin = await leitor.decodeFromCanvas(canvas);
                if (resBin && resBin.getText) return resBin.getText().trim();
            } catch (_) {}

            return null;
        } catch (e) {
            console.warn('Falha ao decodificar imagem de código de barras:', e);
            return null;
        } finally {
            URL.revokeObjectURL(objectUrl);
            if (containerTemp && containerTemp.parentNode) {
                containerTemp.parentNode.removeChild(containerTemp);
            }
        }
    }

    async function buscarProdutoPorCodigo(codigo) {
        const filtro = montarFiltroCodigo(codigo);
        const resp = await fetch(
            `${SUPABASE_URL}/rest/v1/produtos?select=*&${filtro}&limit=5`,
            { headers: obterHeadersCB() }
        );
        if (!resp.ok) return null;
        const itens = await resp.json();
        return Array.isArray(itens) && itens.length > 0 ? itens[0] : null;
    }

    async function buscarLotesDisponiveis(produtoId) {
        const resp = await fetch(
            `${SUPABASE_URL}/rest/v1/lotes_produto?select=*&produto_id=eq.${encodeURIComponent(String(produtoId))}&order=validade.asc.nullslast,id.asc`,
            { headers: obterHeadersCB() }
        );
        if (!resp.ok) return [];
        const lotes = await resp.json();
        return Array.isArray(lotes) ? lotes : [];
    }

    async function registrarMovimentacaoCB(dados) {
        if (typeof registrarHistoricoEstoque === 'function') {
            await registrarHistoricoEstoque(dados);
        }
    }

    async function confirmarSaidaPendente(entrega, aprovadorNome) {
        if (!entrega) return false;
        if (!ehAprovadorSaida()) {
            alert('Apenas usuários aprovadores podem confirmar saídas pendentes.');
            return false;
        }

        const resp = await fetch(
            `${SUPABASE_URL}/rest/v1/entregas_unidade?id=eq.${encodeURIComponent(String(entrega.id))}`,
            {
                method: 'PATCH',
                headers: obterHeadersCB({
                    'Content-Type': 'application/json',
                    Prefer: 'return=minimal'
                }),
                body: JSON.stringify({
                    status: 'aprovada',
                    aprovado_por: aprovadorNome || (typeof obterNomeUsuarioAtual === 'function' ? obterNomeUsuarioAtual() : 'Aprovador'),
                    aprovado_em: new Date().toISOString()
                })
            }
        );

        if (!resp.ok) return false;

        await registrarMovimentacaoCB({
            tipo: 'SAÍDA APROVADA',
            produto_id: entrega.produto_id ?? null,
            produto_nome: entrega.produto_nome || entrega.material || `Produto #${entrega.produto_id || ''}`,
            quantidade: Number(entrega.quantidade) || 0,
            unidade: entrega.unidade_nome || 'UN',
            detalhe: `Saída aprovada via bipe (Unidade ID: ${entrega.unidade_id || '-'})`
        });

        return true;
    }

    async function processarCodigoBarras(codigoBruto) {
        const codigo = String(codigoBruto || '').trim();
        if (!codigo) return;

        const form = document.querySelector('.form-cadastro');
        const modo = form?.dataset?.modo || '';
        const inputCodigo = document.getElementById('codigo-barras');
        const inputProduto = document.getElementById('produto');
        const inputQtd = document.getElementById('quantidade');

        if (inputCodigo) inputCodigo.value = codigo;

        const produto = await buscarProdutoPorCodigo(codigo);
        if (!produto) {
            if (typeof window.mostrarToast === 'function') {
                window.mostrarToast(`Código "${codigo}" não encontrado no estoque.`, 'aviso');
            }
            return;
        }

        if (inputProduto) inputProduto.value = produto.produto || produto.nome || '';

        const lotes = await buscarLotesDisponiveis(produto.id);
        const lotesComSaldo = lotes.filter((l) => (Number(l.quantidade_atual) || 0) > 0);
        const saldoLotes = lotesComSaldo.reduce((acc, l) => acc + (Number(l.quantidade_atual) || 0), 0);
        const disponivel = lotes.length > 0 ? saldoLotes : (Number(produto.quantidade) || 0);

        const qtdInformada = Math.max(1, Number(inputQtd?.value) || 1);

        if (modo === 'entrada') {
            const loteAlvo = lotesComSaldo[0] || lotes[0] || null;
            const novaQtdProd = (Number(produto.quantidade) || 0) + qtdInformada;

            const respProd = await fetch(
                `${SUPABASE_URL}/rest/v1/produtos?id=eq.${encodeURIComponent(String(produto.id))}`,
                {
                    method: 'PATCH',
                    headers: obterHeadersCB({
                        'Content-Type': 'application/json',
                        Prefer: 'return=minimal'
                    }),
                    body: JSON.stringify({ quantidade: novaQtdProd })
                }
            );

            if (respProd.ok && loteAlvo) {
                const novaQtdLote = (Number(loteAlvo.quantidade_atual) || 0) + qtdInformada;
                await fetch(
                    `${SUPABASE_URL}/rest/v1/lotes_produto?id=eq.${encodeURIComponent(String(loteAlvo.id))}`,
                    {
                        method: 'PATCH',
                        headers: obterHeadersCB({
                            'Content-Type': 'application/json',
                            Prefer: 'return=minimal'
                        }),
                        body: JSON.stringify({ quantidade_atual: novaQtdLote })
                    }
                );
            }

            await registrarMovimentacaoCB({
                tipo: 'ENTRADA',
                produto_id: produto.id,
                produto_nome: produto.produto || produto.nome,
                quantidade: qtdInformada,
                unidade: produto.un_medida || produto.unidade || 'UN',
                detalhe: `Entrada via código de barras (${codigo})`
            });

            if (typeof buscarProdutos === 'function') await buscarProdutos(true);
            if (typeof renderizarHistoricoEstoque === 'function') await renderizarHistoricoEstoque();
            return;
        }

        if (modo === 'saida') {
            if (disponivel < qtdInformada) {
                alert(`Saldo insuficiente para saída. Disponível: ${disponivel}`);
                return;
            }

            const unidadeId = document.getElementById('unidadeSelect')?.value || null;
            const respEntrega = await fetch(`${SUPABASE_URL}/rest/v1/entregas_unidade`, {
                method: 'POST',
                headers: obterHeadersCB({
                    'Content-Type': 'application/json',
                    Prefer: 'return=representation'
                }),
                body: JSON.stringify({
                    produto_id: produto.id,
                    produto_nome: produto.produto || produto.nome,
                    unidade_id: unidadeId ? Number(unidadeId) : null,
                    quantidade: qtdInformada,
                    status: 'pendente',
                    solicitado_por: typeof obterNomeUsuarioAtual === 'function'
                        ? obterNomeUsuarioAtual()
                        : 'Sistema'
                })
            });

            if (respEntrega.ok) {
                await registrarMovimentacaoCB({
                    tipo: 'SAÍDA PENDENTE',
                    produto_id: produto.id,
                    produto_nome: produto.produto || produto.nome,
                    quantidade: qtdInformada,
                    unidade: produto.un_medida || produto.unidade || 'UN',
                    detalhe: `Solicitação de saída via bipe (${codigo})`
                });
                alert('Solicitação de saída registrada como pendente de aprovação.');
            }
        }
    }

    function anexarEventosLeitor() {
        const inputCodigo = document.getElementById('codigo-barras');
        if (inputCodigo && inputCodigo.dataset.cbKeydown !== '1') {
            inputCodigo.dataset.cbKeydown = '1';
            inputCodigo.addEventListener('keydown', async (e) => {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    await processarCodigoBarras(inputCodigo.value);
                }
            });
        }

        const inputArquivo = document.getElementById('input-imagem-codigo-barras');
        if (inputArquivo && inputArquivo.dataset.cbFile !== '1') {
            inputArquivo.dataset.cbFile = '1';
            inputArquivo.addEventListener('change', async (e) => {
                const arquivo = e.target.files?.[0];
                if (!arquivo) return;
                const codigo = await decodificarImagemComPreProcessamento(arquivo);
                if (codigo) {
                    await processarCodigoBarras(codigo);
                } else {
                    alert('Não foi possível ler o código de barras na imagem.');
                }
                e.target.value = '';
            });
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', anexarEventosLeitor);
    } else {
        anexarEventosLeitor();
    }

    window.processarCodigoBarrasCB = processarCodigoBarras;
    window.confirmarSaidaPendenteCB = confirmarSaidaPendente;
    window.decodificarImagemComPreProcessamento = decodificarImagemComPreProcessamento;
})();
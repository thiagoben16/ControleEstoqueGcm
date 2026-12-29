function iniciarMovimentacaoEstoque() {
    const btnEntrada = document.getElementById('btn-entrada');
    const btnSaida = document.getElementById('btn-saida');
    if (!btnEntrada && !btnSaida) return;
    if (!secaoCadastro || !formularioCadastro) return;

    let tipoMovimentacao = null;

    function garantirCampoUnidadeNoFormulario() {
        if (document.getElementById('unidadeSelect')) return;

        const bloco = document.createElement('div');
        bloco.className = 'linha-dupla-selecao';
        bloco.innerHTML = '<div><label for="unidadeSelect">Unidade</label><select id="unidadeSelect"><option value="">Carregando unidades...</option></select></div>';

        const blocoQuantidade = document.getElementById('quantidade')?.closest('.linha-dupla, .linha-dupla-selecao');

        if (blocoQuantidade) {
            blocoQuantidade.insertAdjacentElement('afterend', bloco);
        } else {
            formularioCadastro.appendChild(bloco);
        }
    }

    async function carregarUnidadesNaSaida() {
        const select = document.getElementById('unidadeSelect');
        if (!select) return;

        try {
            const resposta = await fetch(`${SUPABASE_URL}/rest/v1/unidades?ativa=eq.true&select=id,nome&order=nome.asc`, {
                headers: obterHeadersSupabase()
            });

            if (!resposta.ok) {
                select.innerHTML = '<option value="">Erro ao carregar unidades</option>';
                return;
            }

            const unidades = await resposta.json();
            select.innerHTML = '<option value="">Escolha a unidade...</option>' + unidades.map((u) => `<option value="${u.id}">${u.nome}</option>`).join('');
        } catch (e) {
            console.error('Erro ao carregar unidades:', e);
            select.innerHTML = '<option value="">Erro ao carregar unidades</option>';
        }
    }

    async function alternarCamposParaMovimentacao(modoMovimentacao) {
        garantirCampoUnidadeNoFormulario();

        const camposForm = formularioCadastro.querySelectorAll('.linha-dupla, .linha-dupla-selecao');
        camposForm.forEach((campo) => {
            const input = campo.querySelector('input, select');
            const idCampo = input ? input.id : '';
            const manterVisivel =
                idCampo === 'produto' ||
                idCampo === 'quantidade' ||
                idCampo === 'codigo-barras' ||
                (tipoMovimentacao === 'entrada' && (idCampo === 'sei' || idCampo === 'empenho' || idCampo === 'validade')) ||
                (tipoMovimentacao === 'saida' && idCampo === 'unidadeSelect');

            if (modoMovimentacao) {
                campo.style.display = manterVisivel ? 'flex' : 'none';
            } else {
                campo.style.display = idCampo === 'unidadeSelect' ? 'none' : 'flex';
            }
        });

        if (modoMovimentacao && tipoMovimentacao === 'saida') {
            const select = document.getElementById('unidadeSelect');
            if (select && select.options.length <= 1) {
                await carregarUnidadesNaSaida();
            }
        }
    }

    async function carregarSugestoesProdutos() {
        const inputProd = document.getElementById('produto');
        if (!inputProd) return;

        let datalist = document.getElementById('lista-produtos-existentes');
        if (!datalist) {
            datalist = document.createElement('datalist');
            datalist.id = 'lista-produtos-existentes';
            document.body.appendChild(datalist);
        }
        inputProd.setAttribute('list', 'lista-produtos-existentes');

        try {
            const resposta = await fetch(`${SUPABASE_URL}/rest/v1/produtos?select=id,produto,quantidade&order=produto.asc`, {
                method: 'GET',
                headers: obterHeadersSupabase()
            });
            if (!resposta.ok) return;

            const itens = await resposta.json();
            datalist.innerHTML = '';
            if (Array.isArray(itens)) {
                itens.forEach((item) => {
                    if (!item.produto) return;
                    const option = document.createElement('option');
                    option.value = item.produto;
                    option.label = `Qtd atual: ${Number(item.quantidade ?? 0)}`;
                    datalist.appendChild(option);
                });
            }
        } catch (e) {
            console.error('Erro ao carregar lista de materiais:', e);
        }
    }

    async function abrirModoMovimentacao(tipo) {
        tipoMovimentacao = tipo;
        window.modoMovimentacaoAtivo = true;
        formularioCadastro.dataset.modo = tipo;

        const acoes = (typeof acoesEditarExcluir !== 'undefined' && acoesEditarExcluir)
            ? acoesEditarExcluir
            : window.acoesEditarExcluir;
        if (acoes && typeof acoes.resetarModoEdicao === 'function') {
            acoes.resetarModoEdicao();
        }

        await alternarCamposParaMovimentacao(true);

        const titulo = secaoCadastro.querySelector('#titulo-form, h3, h2');
        const btnSubmit = document.getElementById('cadastrarForm');

        if (titulo) {
            titulo.textContent = tipo === 'entrada'
                ? 'Entrada de Material Existente'
                : 'Saída de Material Existente';
        }
        if (btnSubmit) {
            btnSubmit.style.display = 'none';
        }

        secaoCadastro.style.display = 'flex';
        secaoCadastro.style.flexDirection = 'column';
        secaoCadastro.style.justifyContent = 'center';
        secaoCadastro.style.alignItems = 'center';
        secaoCadastro.style.position = 'fixed';
        secaoCadastro.style.top = '0';
        secaoCadastro.style.left = '0';
        secaoCadastro.style.width = '100vw';
        secaoCadastro.style.height = '100vh';
        secaoCadastro.style.overflowY = 'auto';
        secaoCadastro.style.padding = '1.5rem';
        secaoCadastro.style.zIndex = '999';
        secaoCadastro.style.background = 'rgba(0, 0, 0, 0.65)';
        secaoCadastro.style.margin = '0';
        secaoCadastro.style.maxWidth = 'none';
        secaoCadastro.style.borderRadius = '0';

        const loteBox = document.getElementById('lote-bipe');
        if (loteBox) {
            loteBox.style.display = 'block';
        }

        formularioCadastro.dispatchEvent(new Event('change'));
        setTimeout(() => {
            const boxAtual = document.getElementById('lote-bipe');
            if (boxAtual && tipoMovimentacao) boxAtual.style.display = 'block';
            formularioCadastro.dispatchEvent(new Event('change'));
            document.getElementById('codigo-barras')?.focus();
        }, 0);

        await carregarSugestoesProdutos();
    }

    async function restaurarModoCadastroPadrao() {
        tipoMovimentacao = null;
        window.modoMovimentacaoAtivo = false;
        delete formularioCadastro.dataset.modo;

        await alternarCamposParaMovimentacao(false);

        const titulo = secaoCadastro.querySelector('#titulo-form, h3, h2');
        let btnSubmit = document.getElementById('cadastrarForm');
        if (titulo) titulo.textContent = 'Cadastro de produtos';
        if (!btnSubmit && formularioCadastro) {
            const divBotao = document.createElement('div');
            divBotao.className = 'cadastrar-btn';
            divBotao.innerHTML = '<button id="cadastrarForm" type="submit">Cadastrar</button>';
            const divLimpar = formularioCadastro.querySelector('#limparForm')?.closest('.cadastrar-btn');
            if (divLimpar) {
                divLimpar.insertAdjacentElement('beforebegin', divBotao);
            } else {
                formularioCadastro.appendChild(divBotao);
            }
            btnSubmit = document.getElementById('cadastrarForm');
        }
        if (btnSubmit) {
            btnSubmit.style.display = '';
            btnSubmit.textContent = 'Cadastrar';
        }
        formularioCadastro.dispatchEvent(new Event('change'));
    }

    if (btnEntrada) {
        btnEntrada.addEventListener('click', async (e) => {
            e.preventDefault();
            await abrirModoMovimentacao('entrada');
        });
    }

    if (btnSaida) {
        btnSaida.addEventListener('click', async (e) => {
            e.preventDefault();
            await abrirModoMovimentacao('saida');
        });
    }

    if (btnCadastrar) {
        btnCadastrar.addEventListener('click', async () => {
            const acoes = (typeof acoesEditarExcluir !== 'undefined' && acoesEditarExcluir)
                ? acoesEditarExcluir
                : window.acoesEditarExcluir;
            if (acoes && typeof acoes.resetarModoEdicao === 'function') {
                acoes.resetarModoEdicao();
            }
            await restaurarModoCadastroPadrao();
        }, true);
    }

    if (btnFecharForm && btnFecharForm.dataset.limpaMovAnexado !== '1') {
        btnFecharForm.dataset.limpaMovAnexado = '1';
        btnFecharForm.addEventListener('click', () => {
            tipoMovimentacao = null;
            window.modoMovimentacaoAtivo = false;
            delete formularioCadastro.dataset.modo;
        });
    }
}
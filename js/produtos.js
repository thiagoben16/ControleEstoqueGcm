let idProdutoEditando = null;
function iniciarAcoesEditarExcluir(atualizarTabelaCallback) {
    function pegarHeadersAuth() {
        const authToken = token || SUPABASE_KEY;
        return {
            'Content-Type': 'application/json',
            'apikey': SUPABASE_KEY,
            'Authorization': `Bearer ${authToken}`,
            'Prefer': 'return=representation'
        };
    }

    function preencherFormularioParaEdicao(item) {
        if (!formularioCadastro || !secaoCadastro) return;

        idProdutoEditando = item.id;

        const camposForm = formularioCadastro.querySelectorAll('.linha-dupla, .linha-dupla-selecao');
        camposForm.forEach((campo) => {
            campo.style.display = campo.querySelector('#unidadeSelect') ? 'none' : 'flex';
        });

        if (document.getElementById('produto')) document.getElementById('produto').value = item.produto || '';
        if (document.getElementById('quantidade')) document.getElementById('quantidade').value = item.quantidade ?? 0;
        if (document.getElementById('patrimonio')) document.getElementById('patrimonio').value = item.patrimonio || '';
        if (document.getElementById('sei')) document.getElementById('sei').value = item.sei || '';
        if (document.getElementById('empenho')) document.getElementById('empenho').value = item.empenho || '';
        if (document.getElementById('codigo-barras')) document.getElementById('codigo-barras').value = item.codigo_barras || '';
        if (document.getElementById('categoria')) document.getElementById('categoria').value = item.categoria || '';
        if (document.getElementById('un-medida')) document.getElementById('un-medida').value = item.un_medida || '';
        if (document.getElementById('localizacao')) document.getElementById('localizacao').value = item.localizacao || '';
        if (document.getElementById('validade')) document.getElementById('validade').value = item.validade || '';
        if (document.getElementById('numero-lote-mov')) document.getElementById('numero-lote-mov').value = item.numero_lote || '';
        if (document.getElementById('status')) document.getElementById('status').value = item.status || 'ativo';

        const tituloForm = secaoCadastro.querySelector('h3');
        if (tituloForm) tituloForm.textContent = `Editar Produto #${item.id}`;

        const btnSubmit = document.getElementById('cadastrarForm');
        btnSubmit.style.display = 'none';
        if (btnSubmit) btnSubmit.textContent = 'Salvar Alterações';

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
    }

    function resetarModoEdicao() {
        idProdutoEditando = null;
        if (formularioCadastro) formularioCadastro.reset();
        const tituloForm = secaoCadastro ? secaoCadastro.querySelector('h3') : null;
        if (tituloForm) tituloForm.textContent = 'Cadastro de produtos';
        const btnSubmit = document.getElementById('cadastrarForm');
        btnSubmit.style.display = ''
        if (btnSubmit) btnSubmit.textContent = 'Cadastrar';
    }

    async function excluirProdutoPorId(id) {
        if (!id) return;

        const confirmar = confirm(`Deseja realmente excluir o produto #${id}?`);
        if (!confirmar) return;

        try {
            let respostaProduto;

            try {
                respostaProduto = await fetch(
                    `${SUPABASE_URL}/rest/v1/produtos?select=*&id=eq.${encodeURIComponent(id)}`,
                    {
                        headers: pegarHeadersAuth()
                    }
                );
            } catch (erroConexao) {
                throw new Error('Falha de conexão com o Supabase. Nenhum produto foi excluído. Verifique sua conexão e tente novamente.');
            }

            if (!respostaProduto.ok) {
                const erroConsulta = await respostaProduto.text();
                throw new Error(`Erro ao consultar produto (${respostaProduto.status}): ${erroConsulta}`);
            }

            const produtosEncontrados = await respostaProduto.json();
            const produtoExcluido = produtosEncontrados[0];

            if (!produtoExcluido) {
                throw new Error('A consulta foi realizada, mas nenhum produto foi encontrado com esse ID. Nenhum produto foi excluído.');
            }

            const resposta = await fetch(
                `${SUPABASE_URL}/rest/v1/produtos?id=eq.${encodeURIComponent(id)}`,
                {
                    method: 'DELETE',
                    headers: pegarHeadersAuth()
                }
            );

            if (!resposta.ok) {
                throw new Error(`Erro ao excluir produto: ${await resposta.text()}`);
            }

            const historicoRegistrado = await registrarHistoricoEstoque(
                'Exclusão',
                `Produto excluído. Dados anteriores: ${JSON.stringify(produtoExcluido)}`
            );

            if (!historicoRegistrado) {
                alert('Produto excluído, mas o histórico não foi registrado. Verifique o banco de dados.');
            }

            if (typeof atualizarTabelaCallback === 'function') {
                await atualizarTabelaCallback();
            } else if (typeof buscarProdutos === 'function') {
                await buscarProdutos();
            }

        } catch (e) {
            console.error('Erro na exclusão:', e);
            alert(e.message);
        }
    }

    function configurarAcoesTabela(listaProdutos) {
        if (!tabelaCorpo) return;

        tabelaCorpo.onclick = async (e) => {
            const btnEditar = e.target.closest('.btn-acao.editar');
            const btnExcluir = e.target.closest('.btn-acao.excluir');

            if (btnEditar) {
                const id = btnEditar.dataset.id;
                const item = listaProdutos.find((p) => String(p.id) === String(id));
                if (item) preencherFormularioParaEdicao(item);
            }

            if (btnExcluir) {
                const id = btnExcluir.dataset.id;
                await excluirProdutoPorId(id);
            }
        };
    }

    if (btnFecharForm && secaoCadastro) {
        btnFecharForm.addEventListener('click', () => {
            resetarModoEdicao();
        });
    }

    return {
        getIdEditando: () => idProdutoEditando,
        pegarHeadersAuth,
        resetarModoEdicao,
        configurarAcoesTabela
    };
}

function formatarProdutoIdLote(idBruto) {
    const str = String(idBruto ?? '').trim();
    if (/^\d+$/.test(str)) return Number(str);
    return str;
}

function normalizarValidadeParaLote(validadeBruta) {
    const limpo = String(validadeBruta ?? '').trim();
    if (!limpo || /indeterminado/i.test(limpo)) return null;
    const matchISO = limpo.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})$/);
    if (matchISO) {
        return `${matchISO[1]}-${String(Number(matchISO[2])).padStart(2, '0')}-${String(Number(matchISO[3])).padStart(2, '0')}`;
    }
    const matchBR = limpo.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/);
    if (matchBR) {
        let ano = Number(matchBR[3]);
        if (ano < 100) ano += 2000;
        return `${ano}-${String(Number(matchBR[2])).padStart(2, '0')}-${String(Number(matchBR[1])).padStart(2, '0')}`;
    }
    return limpo;
}

async function enviandoFormulario(form) {
    const authToken = localStorage.getItem('tokenEstoque') || token || SUPABASE_KEY;
    if (!form) return;

    if (!document.getElementById('lote-cadastro-bloco') && !document.getElementById('numero-lote-mov')) {
        const blocoLoteCad = document.createElement('div');
        blocoLoteCad.id = 'lote-cadastro-bloco';
        blocoLoteCad.className = 'linha-dupla';
        blocoLoteCad.innerHTML = '<div><label for="numero-lote-mov">Número do lote</label><input type="text" id="numero-lote-mov" list="lista-lotes-existentes" placeholder="Digite ou escolha um lote"></div>';
        const datalistLotes = document.createElement('datalist');
        datalistLotes.id = 'lista-lotes-existentes';
        document.body.appendChild(datalistLotes);

        const ancorar = document.getElementById('validade')?.closest('.linha-dupla, .linha-dupla-selecao') || form.lastElementChild;
        if (ancorar) {
            ancorar.insertAdjacentElement('afterend', blocoLoteCad);
        } else {
            form.appendChild(blocoLoteCad);
        }

        fetch(`${SUPABASE_URL}/rest/v1/lotes_produto?select=numero_lote&numero_lote=not.is.null`, {
            headers: {
                'apikey': SUPABASE_KEY,
                'Authorization': `Bearer ${authToken}`
            }
        }).then((r) => r.ok ? r.json() : []).then((linhas) => {
            if (!Array.isArray(linhas)) return;
            const unicos = [...new Set(linhas.map((x) => String(x.numero_lote || '').trim()).filter(Boolean))];
            datalistLotes.innerHTML = unicos.map((num) => `<option value="${num}"></option>`).join('');
        }).catch(() => {});
    }

    form.addEventListener('submit', async (e) => {
        e.preventDefault();

        const loteInputValor = (
            document.getElementById('numero-lote-mov')?.value ||
            document.getElementById('numero_lote')?.value ||
            ''
        ).trim() || null;

        const dadosProduto = {
            produto: document.getElementById('produto').value.trim(),
            patrimonio: document.getElementById('patrimonio').value.trim() || null,
            sei: document.getElementById('sei').value.trim() || null,
            empenho: document.getElementById('empenho').value.trim() || null,
            codigo_barras: document.getElementById('codigo-barras').value.trim() || null,
            categoria: document.getElementById('categoria').value || null,
            un_medida: document.getElementById('un-medida').value || null,
            quantidade: parseInt(document.getElementById('quantidade').value, 10) || 0,
            localizacao: document.getElementById('localizacao').value.trim() || null,
            validade: document.getElementById('validade').value.trim() || null,
            status: document.getElementById('status').value || 'ativo'
        };

        const authTokenSubmit = localStorage.getItem('tokenEstoque') || token || SUPABASE_KEY;
        const idEditando = acoesEditarExcluir ? acoesEditarExcluir.getIdEditando() : null;

        try {
            if (idEditando) {
                const respostaAnterior = await fetch(
                    `${SUPABASE_URL}/rest/v1/produtos?select=*&id=eq.${idEditando}`,
                    {
                        headers: {
                            apikey: SUPABASE_KEY,
                            Authorization: `Bearer ${authTokenSubmit}`
                        }
                    }
                );

                if (!respostaAnterior.ok) {
                    throw new Error('Não foi possível consultar os dados anteriores do produto.');
                }

                const dadosAnteriores = await respostaAnterior.json();
                const produtoAnterior = dadosAnteriores[0];
                console.log('ID DO PRODUTO EM EDIÇÃO:', idEditando);
                console.log('RESPOSTA DA BUSCA:', dadosAnteriores);
                console.log('PRODUTO ANTERIOR:', produtoAnterior);

                if (!produtoAnterior) {
                    throw new Error('Produto não encontrado para edição.');
                }
                const respostaPatch = await fetch(`${SUPABASE_URL}/rest/v1/produtos?id=eq.${encodeURIComponent(idEditando)}`, {
                    method: 'PATCH',
                    headers: {
                        'Content-Type': 'application/json',
                        'apikey': SUPABASE_KEY,
                        'Authorization': `Bearer ${authTokenSubmit}`,
                        'Prefer': 'return=representation'
                    },
                    body: JSON.stringify(dadosProduto)
                });

                if (!respostaPatch.ok) {
                    const erroPatch = await respostaPatch.text();
                    console.error('Erro ao atualizar produto:', respostaPatch.status, erroPatch);
                    return;
                }

                if (loteInputValor) {
                    const qtdLote = Number(dadosProduto.quantidade ?? 0);
                    const payloadLoteEdit = {
                        produto_id: formatarProdutoIdLote(idEditando),
                        codigo_barras: dadosProduto.codigo_barras || null,
                        numero_lote: loteInputValor,
                        validade: normalizarValidadeParaLote(dadosProduto.validade),
                        sei: dadosProduto.sei || null,
                        empenho: dadosProduto.empenho || null,
                        quantidade_inicial: qtdLote,
                        quantidade_atual: qtdLote
                    };
                    const respLoteEdit = await fetch(`${SUPABASE_URL}/rest/v1/lotes_produto`, {
                        method: 'POST',
                        headers: {
                            'Content-Type': 'application/json',
                            'apikey': SUPABASE_KEY,
                            'Authorization': `Bearer ${authTokenSubmit}`,
                            'Prefer': 'return=representation'
                        },
                        body: JSON.stringify(payloadLoteEdit)
                    });
                    if (!respLoteEdit.ok) {
                        console.error('Erro ao salvar lote em lotes_produto:', respLoteEdit.status, await respLoteEdit.text());
                    }
                }

                const historicoRegistrado = await registrarHistoricoEstoque(
                    'Edição',
                    `Produto "${dadosProduto.produto}" (ID #${idEditando})${loteInputValor ? ` [Lote: ${loteInputValor}]` : ''}. Alterações: ${JSON.stringify({
                        antes: produtoAnterior,
                        depois: dadosProduto
                    })}`
                );

                if (!historicoRegistrado) {
                    console.error('Produto atualizado, mas o histórico não foi confirmado.');
                }

                if (acoesEditarExcluir) {
                    acoesEditarExcluir.resetarModoEdicao();
                }
                if (secaoCadastro) {
                    secaoCadastro.style.display = 'none';
                }
                await buscarProdutos();
                return;
            }

            const novoProduto = {
                ...dadosProduto,
                cadastrado_por: responsavel
            };
            const nomeNormalizadoNovo = normalizarTextoProduto(novoProduto.produto);
            const urlBusca = `${SUPABASE_URL}/rest/v1/produtos?select=id,produto`;
            const resBusca = await fetch(urlBusca, {
                method: 'GET',
                headers: {
                    'Content-Type': 'application/json',
                    'apikey': SUPABASE_KEY,
                    'Authorization': `Bearer ${authTokenSubmit}`
                }
            });

            if (resBusca.ok) {
                const existentes = await resBusca.json();
                const jaExiste = Array.isArray(existentes) && existentes.some(
                    (item) => normalizarTextoProduto(item.produto) === nomeNormalizadoNovo
                );

                if (jaExiste) {
                    alert(`O produto "${novoProduto.produto}" já está cadastrado!`);
                    return;
                }
            }

            const resposta = await fetch(`${SUPABASE_URL}/rest/v1/produtos`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'apikey': SUPABASE_KEY,
                    'Authorization': `Bearer ${authTokenSubmit}`,
                    'Prefer': 'return=representation'
                },
                body: JSON.stringify(novoProduto)
            });

            if (!resposta.ok) {
                const erro = await resposta.json();
                if (erro.code === '23505') {
                    alert(`O produto "${novoProduto.produto}" já está cadastrado!`);
                    return;
                }
                console.error("Erro ao salvar produto: ", erro);
                return;
            }

            const salvo = await resposta.json();
            console.log(salvo, "cadastrado com sucesso!");

            const produtoCriado = Array.isArray(salvo) ? salvo.at(0) : salvo;
            const loteCadastroValor = loteInputValor || '';
            const qtdInicialLote = Number(novoProduto.quantidade ?? 0);

            if (produtoCriado?.id && (loteCadastroValor || qtdInicialLote > 0)) {
                const payloadLote = {
                    produto_id: formatarProdutoIdLote(produtoCriado.id),
                    codigo_barras: novoProduto.codigo_barras || null,
                    numero_lote: loteCadastroValor || null,
                    validade: normalizarValidadeParaLote(novoProduto.validade),
                    sei: novoProduto.sei || null,
                    empenho: novoProduto.empenho || null,
                    quantidade_inicial: qtdInicialLote,
                    quantidade_atual: qtdInicialLote
                };

                const respLote = await fetch(`${SUPABASE_URL}/rest/v1/lotes_produto`, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'apikey': SUPABASE_KEY,
                        'Authorization': `Bearer ${authTokenSubmit}`,
                        'Prefer': 'return=representation'
                    },
                    body: JSON.stringify(payloadLote)
                });

                if (!respLote.ok) {
                    console.error('Erro ao salvar lote em lotes_produto:', respLote.status, await respLote.text());
                }
            }

            const historicoRegistrado = await registrarHistoricoEstoque(
                'Cadastro',
                `Produto cadastrado${loteCadastroValor ? ` [Lote: ${loteCadastroValor}]` : ''}. Dados: ${JSON.stringify(novoProduto)}.`
            );

            if (!historicoRegistrado) {
                console.error('Produto cadastrado, mas o histórico não foi confirmado.');
            }
            formularioCadastro.reset();
            if (secaoCadastro) {
                secaoCadastro.style.display = 'none';
            }
            if (typeof buscarProdutos === 'function') {
                await buscarProdutos();
            }
        } catch (err) {
            console.error("Erro na requisição: ", err);
        }
    });
}
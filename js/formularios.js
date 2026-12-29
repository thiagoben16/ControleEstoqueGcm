function movimentarBotao(btncadastro) {
    if (!btncadastro || typeof btncadastro.forEach !== 'function') return;

    btncadastro.forEach(btn => {
        if (!btn || btn.dataset.movimentoAnexado === '1') return;
        btn.dataset.movimentoAnexado = '1';
        btn.style.transition = 'transform 0.2s ease';

        btn.addEventListener('mouseenter', () => {
            btn.style.transform = 'translateX(8px)';
        });
        btn.addEventListener('mouseleave', () => {
            btn.style.transform = 'translateX(0)';
        });
        btn.addEventListener('mousedown', () => {
            btn.style.transform = 'scale(0.96)';
        });
        btn.addEventListener('mouseup', () => {
            btn.style.transform = 'scale(1)';
        });
    });
}

function pegarNomeDoUsuario() {
    const alvoSpan = typeof spanNome !== 'undefined' && spanNome
        ? spanNome
        : document.querySelector('.info-nome');

    const nomeAtual = (
        typeof userName !== 'undefined' && userName
            ? userName
            : (localStorage.getItem('usuarioNome') || '')
    ).trim();

    if (alvoSpan && nomeAtual) {
        alvoSpan.textContent = nomeAtual;
    }
}

function abrirFormulario(elemento, botao) {
    if (!botao || !elemento) return;
    if (botao.dataset.abrirFormAnexado === '1') return;
    botao.dataset.abrirFormAnexado = '1';

    botao.addEventListener('click', (e) => {
        e.preventDefault();

        window.modoMovimentacaoAtivo = false;
        if (typeof formularioCadastro !== 'undefined' && formularioCadastro) {
            delete formularioCadastro.dataset.modo;
        }

        if (typeof prepararFormularioCadastro === 'function') {
            prepararFormularioCadastro();
        } else {
            if (typeof idEmEdicao !== 'undefined') idEmEdicao = null;
            if (typeof idParaExcluir !== 'undefined') idParaExcluir = null;
            if (typeof formularioCadastro !== 'undefined' && formularioCadastro) {
                formularioCadastro.reset();
            }
        }

        elemento.style.display = 'flex';
        elemento.style.flexDirection = 'column';
        elemento.style.justifyContent = 'center';
        elemento.style.alignItems = 'center';
        elemento.style.position = 'fixed';
        elemento.style.top = '0';
        elemento.style.left = '0';
        elemento.style.width = '100vw';
        elemento.style.height = '100vh';
        elemento.style.overflowY = 'auto';
        elemento.style.padding = '1.5rem';
        elemento.style.zIndex = '999';
        elemento.style.background = 'rgba(0, 0, 0, 0.65)';
        elemento.style.margin = '0';
        elemento.style.maxWidth = 'none';
        elemento.style.borderRadius = '0';

        const titulo = elemento.querySelector('#titulo-form, h3, h2');
        const form = elemento.querySelector('.form-cadastro');

        if (titulo) {
            titulo.style.width = '100%';
            titulo.style.maxWidth = '720px';
            titulo.style.background = '#ffffff';
            titulo.style.margin = '0';
            titulo.style.padding = '1.25rem 1.5rem 0.75rem';
            titulo.style.borderRadius = '12px 12px 0 0';
        }

        if (form) {
            form.style.width = '100%';
            form.style.maxWidth = '720px';
            form.style.background = '#ffffff';
            form.style.margin = '0';
            form.style.padding = '1rem 1.5rem 1.5rem';
            form.style.borderRadius = '0 0 12px 12px';
        }
    });
}

function fecharFormulario(secao, botao) {
    if (!secao || !botao) return;
    if (botao.dataset.fecharFormAnexado === '1') return;
    botao.dataset.fecharFormAnexado = '1';

    botao.addEventListener('click', (e) => {
        e.preventDefault();
        secao.style.display = 'none';

        window.modoMovimentacaoAtivo = false;
        if (typeof formularioCadastro !== 'undefined' && formularioCadastro) {
            delete formularioCadastro.dataset.modo;
            formularioCadastro.reset();
        }

        if (typeof idEmEdicao !== 'undefined') idEmEdicao = null;
        if (typeof idParaExcluir !== 'undefined') idParaExcluir = null;

        if (typeof prepararFormularioCadastro === 'function') {
            prepararFormularioCadastro();
        }
    });
}
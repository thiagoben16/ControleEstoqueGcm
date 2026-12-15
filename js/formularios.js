function movimentarBotao(btncadastro) {
    btncadastro.forEach(btn => {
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
    if (userName && spanNome) {
        spanNome.textContent = `${userName}`;
    }
}

function abrirFormulario(elemeto, botao) {
    if (!botao || !elemeto) return;

    botao.addEventListener('click', (e) => {
        e.preventDefault();
        elemeto.style.display = 'flex';
        elemeto.style.flexDirection = 'column';
        elemeto.style.justifyContent = 'center';
        elemeto.style.alignItems = 'center';
        elemeto.style.position = 'fixed';
        elemeto.style.top = '0';
        elemeto.style.left = '0';
        elemeto.style.width = '100vw';
        elemeto.style.height = '100vh';
        elemeto.style.overflowY = 'auto';
        elemeto.style.padding = '1.5rem';
        elemeto.style.zIndex = '999';
        elemeto.style.background = 'rgba(0, 0, 0, 0.65)';
        elemeto.style.margin = '0';
        elemeto.style.maxWidth = 'none';
        elemeto.style.borderRadius = '0';

        const titulo = elemeto.querySelector('h3');
        const form = elemeto.querySelector('.form-cadastro');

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
    botao.addEventListener('click', (e) => {
        e.preventDefault();
        secao.style.display = 'none';
    });
}
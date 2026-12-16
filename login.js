const SUPABASE_URL = "https://ynoqfjyvbpkcvjiphmly.supabase.co"; // Ex: https://supabase.co
const SUPABASE_KEY = "sb_publishable_lU8bdOOvswdnkPaPT9778Q_z3Zpx2eZ";
const formLogin = document.querySelector('.login-form')
formLogin.addEventListener('submit', async (e) => {
    e.preventDefault();

    const email = document.getElementById('usuario').value.trim();
    const senha = document.getElementById('senha').value;

    const url = `${SUPABASE_URL}/auth/v1/token?grant_type=password`;

    try {
        const resposta = await fetch(url, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'apikey': SUPABASE_KEY
            },
            body: JSON.stringify({
                email: email,
                password: senha,
            })
        });

        const dados = await resposta.json();

        if (resposta.ok) {
            const meta = dados.user.user_metadata || {};
            const nome = meta.nome || meta.full_name || meta.name || dados.user.email
            localStorage.setItem('tokenEstoque', dados.access_token);
            if (dados.refresh_token) {
                localStorage.setItem('refreshTokenEstoque', dados.refresh_token);
            }
            localStorage.setItem('usuarioEmail', dados.user.email);
            localStorage.setItem('usuarioNome', nome);
            window.location.href = "index.html";
        } else {
            alert("E-mail ou senha inválidos!");
            console.error("Erro Supabase:", dados);
        }
    } catch (erro) {
        alert("Erro de conexão com o servidor.");
        console.error(erro);
    }
});
(() => {
  const emailInput = document.querySelector('#usuario, input[type="email"]');
  const lembrar = document.querySelector('input[type="checkbox"]');
  const form = emailInput?.closest('form');
  if (!emailInput || !lembrar) return;

  const salvo = localStorage.getItem('emailLembradoEstoque');
  if (salvo) {
    emailInput.value = salvo;
    lembrar.checked = true;
  }

  form?.addEventListener('submit', () => {
    if (lembrar.checked && emailInput.value.trim()) {
      localStorage.setItem('emailLembradoEstoque', emailInput.value.trim());
    } else {
      localStorage.removeItem('emailLembradoEstoque');
    }
  });
})();
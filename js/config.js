const SUPABASE_URL = 'https://yocwfjcvobcojijtwlpj.supabase.co';
const SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InlvY3dmamN2b2Jjb2ppanR3bHBqIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjcwMjEzNzMsImV4cCI6MjA4MjU5NzM3M30.t_zP90b844_5R1g392u6I9d2a1b4E88B0v7_C19aX90';
const token = localStorage.getItem('tokenEstoque');
const responsavel = localStorage.getItem('usuarioNome');
let totalEntradasMes = 0;
let totalSaidasMes = 0;
const userName = localStorage.getItem('usuarioNome');
const spanNome = document.querySelector('.info-nome');
const secaoCadastro = document.querySelector('.container-cadastro-produto');
const btnCadastrar = document.getElementById('btn-cadastro') || document.getElementById('btn-cadastrar');

const filtroStatus = document.getElementById('filtro-status');
const btnFecharForm = document.getElementById('btn-fechar-form') || document.getElementById('fecharForm');
const botoescadastro = document.querySelectorAll('.cadastrar-btn button');
const formularioCadastro = document.querySelector('.form-cadastro');

const tabelaCorpo = document.getElementById('tabela-corpo');
const totalRegistros = document.querySelector('.total-registros');
const inputBusca = document.getElementById('id-nome');
const inputQuantidadeEntrada = document.getElementById('quantidade');
const inputStatus = document.getElementById('status');

let buscarProdutos = async () => [];
let acaoEdicaoExcluir = null;
let registrarHistoricoEstoque = async () => false;

function obterTokenValidoConfig() {
    const tokenBruto = (localStorage.getItem('tokenEstoque') || token || '').trim();
    if (!tokenBruto || tokenBruto === 'undefined' || tokenBruto === 'null') {
        return null;
    }

    const partes = tokenBruto.split('.');
    if (partes.length !== 3) {
        return null;
    }

    try {
        const base64 = partes[1].replace(/-/g, '+').replace(/_/g, '/');
        const payload = JSON.parse(atob(base64));
        if (payload.exp && payload.exp * 1000 <= Date.now()) {
            return null;
        }
        return tokenBruto;
    } catch (e) {
        return null;
    }
}

function obterHeadersSupabase(preferOuExtra = '') {
    const tokenValido = obterTokenValidoConfig();
    const bearer = tokenValido || SUPABASE_KEY;

    const headers = {
        apikey: SUPABASE_KEY,
        Authorization: `Bearer ${bearer}`
    };

    if (typeof preferOuExtra === 'string') {
        const pref = preferOuExtra.trim();
        if (pref) {
            headers.Prefer = pref;
        }
    } else if (preferOuExtra && typeof preferOuExtra === 'object') {
        Object.assign(headers, preferOuExtra);
    }

    return headers;
}

function obterNomeUsuarioAtual() {
    const nome = (localStorage.getItem('usuarioNome') || responsavel || userName || '').trim();
    return nome || 'Sistema';
}

window.obterHeadersSupabase = obterHeadersSupabase;
window.obterNomeUsuarioAtual = obterNomeUsuarioAtual;

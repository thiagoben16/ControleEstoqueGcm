const SUPABASE_URL = "https://ynoqfjyvbpkcvjiphmly.supabase.co";
const SUPABASE_KEY = "sb_publishable_J2K99LYMIBTH4NYE6hkCyg_WUeEp6iX";
const token = localStorage.getItem('tokenEstoque');
const responsavel = localStorage.getItem('usuarioNome');
let totalEntradasMes = 0;
let totalSaidasMes = 0;
const userName = localStorage.getItem('usuarioNome');
const spanNome = document.querySelector('.info-nome');
const secaoCadastro = document.querySelector('.container-cadastro-produto');
const btnCadastrar = document.getElementById('btn-cadastro');
const btnFecharForm = document.getElementById('btn-fechar-form');
const botoesCadastro = document.querySelectorAll('.cadastrar-btn button');
const formularioCadastro = document.querySelector('.form-cadastro');

const tabelaCorpo = document.getElementById('tabela-corpo');
const totalRegistros = document.querySelector('.total-registros');
const inputBusca = document.getElementById('id-nome');
const filtroBusca = document.getElementById('filtro-status');
const inputQuantidadeCadastrada = document.getElementById('quantidade');
const inputStatuts = document.getElementById('status');

let buscarProdutos = async () => { };
let acoesEditarExcluir = null;
let registrarHistoricoEstoque;
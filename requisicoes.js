const SUPABASE_URL = "https://ynoqfjyvbpkcvjiphmly.supabase.co";
const SUPABASE_KEY = "sb_publishable_lU8bdOOvswdnkPaPT9778Q_z3Zpx2eZ";
const token = localStorage.getItem("tokenEstoque");
const responsavel = localStorage.getItem("usuarioNome");

function montarCabecalhosSupabase() {
  return {
    "Content-Type": "application/json",
    apikey: SUPABASE_KEY,
    Authorization: `Bearer ${token || SUPABASE_KEY}`,
    Prefer: "return=representation",
  };
}



function definirMesAtualNaTela() {
  const campo = pegarElemento("competenciaInput");
  if (campo) campo.value = new Date().toISOString().slice(0, 7);
}

async function carregarUnidadesDoBanco() {
  const select = pegarElemento("unidadeSelect");
  if (!select) return;

  const url = `${SUPABASE_URL}/rest/v1/unidades?ativa=eq.true&select=id,nome&order=nome.asc`;
  const resposta = await fetch(url, { headers: montarCabecalhosSupabase() });
  if (!resposta.ok) {
    select.innerHTML = `<option value="">Erro ao carregar unidades</option>`;
    return;
  }

  const unidades = await resposta.json();
  select.innerHTML =
    `<option value="">Escolha a unidade...</option>` +
    unidades.map((u) => `<option value="${u.id}">${protegerTextoHtml(u.nome)}</option>`).join("");
}

function converterNumeroQuantidade(texto) {
  const numero = Number(String(texto || "").trim().replace(/\./g, "").replace(",", "."));
  return Number.isFinite(numero) && numero > 0 ? numero : null;
}

function parecerCabecalhoTabela(colunas) {
  return /(material|produto|descri[cç][aã]o|quantidade|qtd)/i.test(colunas.join(" "));
}

function extrairItensDasTabelas(html) {
  if (!html) return [];
  const doc = new DOMParser().parseFromString(html, "text/html");
  const itens = [];

  for (const linha of doc.querySelectorAll("tr")) {
    const celulas = [...linha.querySelectorAll("th, td")].map((c) =>
      c.textContent.replace(/\s+/g, " ").trim()
    );
    if (celulas.length < 2 || !celulas[0] || parecerCabecalhoTabela(celulas)) continue;

    const q1 = converterNumeroQuantidade(celulas[1]);
    const q2 = celulas.length > 2 ? converterNumeroQuantidade(celulas[2]) : null;
    const quantidade = q2 ?? q1;
    if (quantidade === null) continue;

    itens.push({
      material: celulas[0],
      unidade_medida: q2 !== null ? celulas[1] : "",
      quantidade,
    });
  }

  return itens;
}

async function salvarUmaRequisicaoComItens(item, unidadeId, competencia) {
  const cabecalho = {
    unidade_id: unidadeId,
    competencia,
    arquivo_nome: item.name,
    tipo: item.kind,
    responsavel: pegarElemento("userName")?.textContent || responsavel || "Usuário",
  };

  const respCabecalho = await fetch(`${SUPABASE_URL}/rest/v1/requisicoes`, {
    method: "POST",
    headers: montarCabecalhosSupabase(),
    body: JSON.stringify(cabecalho),
  });
  if (!respCabecalho.ok) {
    throw new Error(`Cabeçalho (${respCabecalho.status}): ${await respCabecalho.text()}`);
  }

  const [{ id: requisicao_id }] = await respCabecalho.json();
  const linhasBanco = extrairItensDasTabelas(item.html).map((i) => ({ requisicao_id, ...i }));
  if (!linhasBanco.length) return 0;

  const respItens = await fetch(`${SUPABASE_URL}/rest/v1/requisicao_itens`, {
    method: "POST",
    headers: montarCabecalhosSupabase(),
    body: JSON.stringify(linhasBanco),
  });
  if (!respItens.ok) {
    throw new Error(`Itens (${respItens.status}): ${await respItens.text()}`);
  }

  return linhasBanco.length;
}

async function salvarRequisicoesNoBanco() {
  const unidadeId = pegarElemento("unidadeSelect")?.value;
  const competencia = pegarElemento("competenciaInput")?.value;

  if (!unidadeId) return alert("Escolha a unidade (CRAS) antes de salvar.");
  if (!competencia) return alert("Escolha o mês da requisição.");
  if (!estado.itens.length) return alert("Importe pelo menos uma requisição.");

  try {
    let totalItens = 0;
    for (const item of estado.itens) {
      totalItens += await salvarUmaRequisicaoComItens(item, unidadeId, competencia);
    }
    alert(`${estado.itens.length} requisição(ões) salva(s) em ${competencia} (${totalItens} item(ns)).`);
  } catch (erro) {
    alert(`Erro ao salvar: ${erro.message}`);
  }
}
const estado = {
  itens: [],
  ativoId: null,
  invalidos: 0,
};

function pegarElemento(id) {
  return document.getElementById(id);
}

function limparTagsHtml(html) {
  return html.replace(/<[^>]+>/g, " ");
}

async function carregarUsuarioLogado() {
  const campoNome = pegarElemento("userName");
  const campoSetor = pegarElemento("userRole");
  if (!campoNome || !campoSetor) return null;

  if (!token) {
    window.location.href = "login.html";
    return null;
  }

  if (responsavel) {
    campoNome.textContent = responsavel;
  }

  try {
    const respAuth = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
      headers: {
        apikey: SUPABASE_KEY,
        Authorization: `Bearer ${token}`,
      },
    });

    if (respAuth.ok) {
      const user = await respAuth.json();
      const nome =
        user.user_metadata?.nome ||
        user.user_metadata?.full_name ||
        responsavel ||
        user.email;
      const setor =
        user.user_metadata?.setor ||
        user.user_metadata?.cargo ||
        "Controle de Materiais";

      campoNome.textContent = nome;
      campoSetor.textContent = setor;
      localStorage.setItem("usuarioNome", nome);
      return { id: user.id, nome, setor };
    }

    if (responsavel) {
      const filtro = encodeURIComponent(responsavel);
      const respBanco = await fetch(
        `${SUPABASE_URL}/rest/v1/usuarios?nome=eq.${filtro}&select=nome,setor,cargo&limit=1`,
        {
          headers: {
            apikey: SUPABASE_KEY,
            Authorization: `Bearer ${SUPABASE_KEY}`,
          },
        }
      );

      if (respBanco.ok) {
        const linhas = await respBanco.json();
        if (linhas.length) {
          campoNome.textContent = linhas[0].nome || responsavel;
          campoSetor.textContent =
            linhas[0].setor || linhas[0].cargo || "Controle de Materiais";
          return linhas[0];
        }
      }
    }

    if (respAuth.status === 401 || respAuth.status === 403) {
      localStorage.removeItem("tokenEstoque");
      window.location.href = "login.html";
      return null;
    }
  } catch (erro) {
    console.error("Erro ao buscar usuário:", erro);
  }

  campoNome.textContent = responsavel || "Usuário";
  campoSetor.textContent = "Setor de Materiais";
  return null;
}

function arquivoIgnoradoDoSistema(nome) {
  const minusculo = nome.toLowerCase();
  return (
    minusculo.startsWith(".") ||
    minusculo.startsWith("~$") ||
    minusculo === "desktop.ini" ||
    minusculo === "thumbs.db"
  );
}

function identificarTipoArquivo(nome) {
  const extensao = nome.includes(".") ? nome.split(".").pop().toLowerCase() : "";
  if (extensao === "docx") return "word";
  if (["xlsx", "xls", "csv"].includes(extensao)) return "excel";
  if (extensao === "pdf") return "pdf";
  return "invalid";
}

async function lerUmArquivo(arquivo) {
  if (arquivoIgnoradoDoSistema(arquivo.name)) return null;

  const tipo = identificarTipoArquivo(arquivo.name);
  if (tipo === "invalid") {
    estado.invalidos += 1;
    return null;
  }

  const item = {
    id: crypto.randomUUID(),
    name: arquivo.name,
    size: arquivo.size,
    kind: tipo,
    html: "",
    text: "",
    pdfUrl: null,
  };

  try {
    if (tipo === "pdf") {
      item.pdfUrl = URL.createObjectURL(arquivo);
      item.text = arquivo.name;
    } else if (tipo === "word") {
      const buffer = await arquivo.arrayBuffer();
      item.html = await lerArquivoWordDocx(buffer);
      item.text = limparTagsHtml(item.html);
    } else if (tipo === "excel") {
      const extensao = arquivo.name.split(".").pop().toLowerCase();
      if (extensao === "csv") {
        const resultado = await lerArquivoCsv(arquivo);
        item.html = resultado.html;
        item.text = resultado.text;
      } else if (extensao === "xlsx") {
        const buffer = await arquivo.arrayBuffer();
        item.html = await lerArquivoExcelXlsx(buffer);
        item.text = limparTagsHtml(item.html);
      } else {
        throw new Error("Formato .xls antigo não abre aqui. Salve como .xlsx ou .csv.");
      }
    }
    return item;
  } catch (erro) {
    estado.invalidos += 1;
    item.html = `<p class="danger">Erro ao ler arquivo: ${protegerTextoHtml(erro.message)}</p>`;
    item.text = arquivo.name;
    return item;
  }
}

async function importarVariosArquivos(listaArquivos) {
  const arquivos = Array.from(listaArquivos || []);
  if (!arquivos.length) return;

  const jaExistem = new Set(estado.itens.map((i) => `${i.name}:${i.size}`));
  const novos = arquivos.filter((a) => !jaExistem.has(`${a.name}:${a.size}`));

  const lidos = await Promise.all(novos.map(lerUmArquivo));
  const validos = lidos.filter(Boolean);

  if (validos.length) {
    estado.itens = [...validos.reverse(), ...estado.itens];
    estado.ativoId = validos[0].id;
  }

  atualizarTela();
}

function atualizarContadores() {
  pegarElemento("statTotal").textContent = estado.itens.length;
  pegarElemento("statWord").textContent = estado.itens.filter((i) => i.kind === "word").length;
  pegarElemento("statExcel").textContent = estado.itens.filter((i) => i.kind === "excel").length;
  pegarElemento("statPdf").textContent = estado.itens.filter((i) => i.kind === "pdf").length;
  pegarElemento("statErro").textContent = estado.invalidos;
}

function filtrarItens() {
  const busca = pegarElemento("searchInput").value.trim().toLowerCase();
  const tipo = pegarElemento("typeFilter").value;

  return estado.itens.filter((item) => {
    const bateTipo = tipo === "all" || item.kind === tipo;
    const bateTexto =
      !busca ||
      item.name.toLowerCase().includes(busca) ||
      item.text.toLowerCase().includes(busca);
    return bateTipo && bateTexto;
  });
}

function desenharLista(itensFiltrados) {
  const lista = pegarElemento("reqList");

  if (!itensFiltrados.length) {
    lista.innerHTML = `<p class="empty-msg">Nenhuma requisição encontrada.</p>`;
    return;
  }

  lista.innerHTML = itensFiltrados
    .map((item) => {
      const classeAtiva = item.id === estado.ativoId ? "active" : "";
      return `
        <div class="req-item ${classeAtiva}" data-id="${item.id}">
          <strong>${protegerTextoHtml(item.name)}</strong>
          <span class="badge">${item.kind.toUpperCase()}</span>
        </div>
      `;
    })
    .join("");

  const botoes = lista.querySelectorAll(".req-item");
  for (const botao of botoes) {
    botao.addEventListener("click", selecionarItemDaLista);
  }
}

function selecionarItemDaLista(evento) {
  estado.ativoId = evento.currentTarget.dataset.id;
  atualizarTela();
}

function desenharVisualizacao() {
  const atual = estado.itens.find((i) => i.id === estado.ativoId);
  if (!atual) {
    pegarElemento("previewTitle").textContent = "Pré-visualização";
    pegarElemento("previewBox").textContent = "Selecione uma requisição à esquerda para visualizar.";
    return;
  }

  pegarElemento("previewTitle").textContent = atual.name;
  if (atual.kind === "pdf") {
    pegarElemento("previewBox").innerHTML =
      `<iframe src="${atual.pdfUrl}" title="${protegerTextoHtml(atual.name)}"></iframe>`;
  } else {
    pegarElemento("previewBox").innerHTML = atual.html;
  }
}

function atualizarTela() {
  atualizarContadores();
  const itensFiltrados = filtrarItens();
  desenharLista(itensFiltrados);
  desenharVisualizacao();
}

function aoEscolherArquivos(evento) {
  importarVariosArquivos(evento.target.files);
  evento.target.value = "";
}

function limparTudo() {
  for (const item of estado.itens) {
    if (item.pdfUrl) URL.revokeObjectURL(item.pdfUrl);
  }
  estado.itens = [];
  estado.ativoId = null;
  estado.invalidos = 0;
  atualizarTela();
}

function exportarJson() {
  const dados = estado.itens.map((item) => ({
    name: item.name,
    kind: item.kind,
    itens: extrairItensDasTabelas(item.html),
  }));
  const blob = new Blob([JSON.stringify(dados, null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "requisicoes-extraidas.json";
  link.click();
  URL.revokeObjectURL(url);
}

function abrirSeletorDeArquivos() {
  pegarElemento("fileInput").click();
}

function aoArrastarPorCima(evento) {
  evento.preventDefault();
  pegarElemento("dropzone").classList.add("dragover");
}

function aoSairDoArraste(evento) {
  evento.preventDefault();
  pegarElemento("dropzone").classList.remove("dragover");
}

function aoSoltarArquivos(evento) {
  evento.preventDefault();
  pegarElemento("dropzone").classList.remove("dragover");
  importarVariosArquivos(evento.dataTransfer.files);
}

function iniciarPagina() {
  pegarElemento("fileInput").addEventListener("change", aoEscolherArquivos);
  pegarElemento("folderInput")?.addEventListener("change", aoEscolherArquivos);
  pegarElemento("searchInput").addEventListener("input", atualizarTela);
  pegarElemento("typeFilter").addEventListener("change", atualizarTela);
  pegarElemento("btnSalvarBanco")?.addEventListener("click", salvarRequisicoesNoBanco);
  pegarElemento("btnLimpar").addEventListener("click", limparTudo);
  pegarElemento("btnExportJson").addEventListener("click", exportarJson);

  const areaSoltar = pegarElemento("dropzone");
  areaSoltar.addEventListener("click", abrirSeletorDeArquivos);
  areaSoltar.addEventListener("dragenter", aoArrastarPorCima);
  areaSoltar.addEventListener("dragover", aoArrastarPorCima);
  areaSoltar.addEventListener("dragleave", aoSairDoArraste);
  areaSoltar.addEventListener("drop", aoSoltarArquivos);

  definirMesAtualNaTela();
  carregarUsuarioLogado();
  carregarUnidadesDoBanco();
}

iniciarPagina();


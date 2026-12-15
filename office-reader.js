const decodificadorTexto = new TextDecoder("utf-8");

function protegerTextoHtml(valor) {
  const texto = String(valor ?? "");
  return texto
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

async function descompactarDeflate(bytesCompactados) {
  const fluxo = new Blob([bytesCompactados])
    .stream()
    .pipeThrough(new DecompressionStream("deflate-raw"));
  const buffer = await new Response(fluxo).arrayBuffer();
  return new Uint8Array(buffer);
}

function encontrarFimDoZip(bytes, dataView) {
  const menorPosicao = Math.max(0, bytes.length - 65557);
  for (let i = bytes.length - 22; i >= menorPosicao; i--) {
    if (dataView.getUint32(i, true) === 0x06054b50) {
      return i;
    }
  }
  return -1;
}

async function extrairArquivosDoZip(arrayBuffer) {
  const bytes = new Uint8Array(arrayBuffer);
  const dataView = new DataView(arrayBuffer);
  const posFim = encontrarFimDoZip(bytes, dataView);

  if (posFim === -1) {
    throw new Error("Arquivo ZIP inválido.");
  }

  const totalArquivos = dataView.getUint16(posFim + 10, true);
  let posicao = dataView.getUint32(posFim + 16, true);
  const arquivos = new Map();

  for (let i = 0; i < totalArquivos; i++) {
    if (dataView.getUint32(posicao, true) !== 0x02014b50) break;

    const metodo = dataView.getUint16(posicao + 10, true);
    const tamanhoCompactado = dataView.getUint32(posicao + 20, true);
    const tamNome = dataView.getUint16(posicao + 28, true);
    const tamExtra = dataView.getUint16(posicao + 30, true);
    const tamComentario = dataView.getUint16(posicao + 32, true);
    const inicioLocal = dataView.getUint32(posicao + 42, true);

    const nome = decodificadorTexto.decode(
      bytes.subarray(posicao + 46, posicao + 46 + tamNome)
    );
    posicao += 46 + tamNome + tamExtra + tamComentario;

    if (nome.endsWith("/")) continue;

    const tamNomeLocal = dataView.getUint16(inicioLocal + 26, true);
    const tamExtraLocal = dataView.getUint16(inicioLocal + 28, true);
    const inicioDados = inicioLocal + 30 + tamNomeLocal + tamExtraLocal;
    const dadosBrutos = bytes.subarray(inicioDados, inicioDados + tamanhoCompactado);

    if (metodo === 0) {
      arquivos.set(nome, dadosBrutos);
    } else if (metodo === 8) {
      arquivos.set(nome, await descompactarDeflate(dadosBrutos));
    }
  }

  return arquivos;
}

function lerXml(bytes) {
  const textoXml = decodificadorTexto.decode(bytes);
  return new DOMParser().parseFromString(textoXml, "application/xml");
}

function letraColunaParaNumero(referenciaCelula) {
  const letras = (referenciaCelula || "").replace(/\d+/g, "").toUpperCase();
  let indice = 0;
  for (let i = 0; i < letras.length; i++) {
    indice = indice * 26 + (letras.charCodeAt(i) - 64);
  }
  return Math.max(0, indice - 1);
}

function converterTabelaWordParaHtml(noTabela) {
  const linhas = Array.from(noTabela.getElementsByTagNameNS("*", "tr"));
  const linhasHtml = [];

  for (const linha of linhas) {
    const celulasHtml = [];
    for (const filho of linha.children) {
      if (filho.localName !== "tc") continue;
      const textos = Array.from(filho.getElementsByTagNameNS("*", "t"));
      const conteudo = textos.map((t) => t.textContent).join(" ").trim();
      celulasHtml.push(`<td>${protegerTextoHtml(conteudo)}</td>`);
    }
    linhasHtml.push(`<tr>${celulasHtml.join("")}</tr>`);
  }

  return `<table>${linhasHtml.join("")}</table>`;
}

async function lerArquivoWordDocx(arrayBuffer) {
  const arquivos = await extrairArquivosDoZip(arrayBuffer);
  const docBytes = arquivos.get("word/document.xml");
  if (!docBytes) {
    throw new Error("Não achei o texto dentro desse .docx.");
  }

  const xml = lerXml(docBytes);
  const corpo = xml.getElementsByTagNameNS("*", "body")[0];
  if (!corpo) return "<p>Documento vazio.</p>";

  const blocosHtml = [];
  for (const item of corpo.children) {
    if (item.localName === "p") {
      const textos = Array.from(item.getElementsByTagNameNS("*", "t"));
      const frase = textos.map((t) => t.textContent).join("");
      if (frase.trim()) {
        blocosHtml.push(`<p>${protegerTextoHtml(frase)}</p>`);
      }
    } else if (item.localName === "tbl") {
      blocosHtml.push(converterTabelaWordParaHtml(item));
    }
  }

  return blocosHtml.join("") || "<p>Sem texto legível.</p>";
}

function lerTextosCompartilhadosExcel(arquivos) {
  const lista = [];
  const bytes = arquivos.get("xl/sharedStrings.xml");
  if (!bytes) return lista;

  const xml = lerXml(bytes);
  const itens = xml.getElementsByTagNameNS("*", "si");
  for (const item of itens) {
    const pedacos = Array.from(item.getElementsByTagNameNS("*", "t"));
    lista.push(pedacos.map((t) => t.textContent).join(""));
  }
  return lista;
}

function lerNomesDasAbasExcel(arquivos) {
  const bytes = arquivos.get("xl/workbook.xml");
  if (!bytes) return [];

  const xml = lerXml(bytes);
  const abas = Array.from(xml.getElementsByTagNameNS("*", "sheet"));
  return abas.map((aba, i) => aba.getAttribute("name") || `Aba ${i + 1}`);
}

function lerValorCelulaExcel(celula, textosCompartilhados) {
  const tipo = celula.getAttribute("t");

  if (tipo === "inlineStr") {
    const pedacos = Array.from(celula.getElementsByTagNameNS("*", "t"));
    return pedacos.map((t) => t.textContent).join("");
  }

  const noValor = celula.getElementsByTagNameNS("*", "v")[0];
  const bruto = noValor ? noValor.textContent : "";

  if (tipo === "s") return textosCompartilhados[Number(bruto)] ?? "";
  if (tipo === "b") return bruto === "1" ? "VERDADEIRO" : "FALSO";
  return bruto;
}

function converterAbaExcelParaHtml(tituloAba, bytesAba, textosCompartilhados) {
  const xml = lerXml(bytesAba);
  const linhas = Array.from(xml.getElementsByTagNameNS("*", "row"));
  const linhasHtml = [];

  for (const linha of linhas) {
    const colunas = [];
    const celulas = Array.from(linha.getElementsByTagNameNS("*", "c"));

    for (const celula of celulas) {
      const idx = letraColunaParaNumero(celula.getAttribute("r"));
      colunas[idx] = lerValorCelulaExcel(celula, textosCompartilhados);
    }

    for (let i = 0; i < colunas.length; i++) {
      if (colunas[i] === undefined) colunas[i] = "";
    }

    const celulasHtml = colunas.map((v) => `<td>${protegerTextoHtml(v)}</td>`);
    linhasHtml.push(`<tr>${celulasHtml.join("")}</tr>`);
  }

  return `<h3>${protegerTextoHtml(tituloAba)}</h3><table>${linhasHtml.join("")}</table>`;
}

async function lerArquivoExcelXlsx(arrayBuffer) {
  const arquivos = await extrairArquivosDoZip(arrayBuffer);
  const textosCompartilhados = lerTextosCompartilhadosExcel(arquivos);
  const nomesAbas = lerNomesDasAbasExcel(arquivos);

  const caminhosAbas = Array.from(arquivos.keys())
    .filter((caminho) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(caminho))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

  if (!caminhosAbas.length) {
    throw new Error("Nenhuma aba encontrada nessa planilha.");
  }

  const abasHtml = [];
  for (let i = 0; i < caminhosAbas.length; i++) {
    const titulo = nomesAbas[i] || `Aba ${i + 1}`;
    const bytesAba = arquivos.get(caminhosAbas[i]);
    abasHtml.push(converterAbaExcelParaHtml(titulo, bytesAba, textosCompartilhados));
  }

  return abasHtml.join("");
}

async function lerArquivoCsv(arquivo) {
  const texto = await arquivo.text();
  const separador = texto.includes(";") ? ";" : ",";
  const linhas = texto.split(/\r?\n/).filter((linha) => linha.trim() !== "");

  const linhasHtml = [];
  const palavras = [];

  for (let i = 0; i < linhas.length; i++) {
    const tag = i === 0 ? "th" : "td";
    const colunas = linhas[i]
      .split(separador)
      .map((col) => col.replace(/^"|"$/g, "").trim());

    palavras.push(...colunas);
    const celulas = colunas.map((col) => `<${tag}>${protegerTextoHtml(col)}</${tag}>`);
    linhasHtml.push(`<tr>${celulas.join("")}</tr>`);
  }

  return {
    html: `<table>${linhasHtml.join("")}</table>`,
    text: palavras.join(" "),
  };
}

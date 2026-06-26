/**
 * danfe.ts — Geração de DANFE PDF e XML NF-e 4.00
 * Layout baseado no modelo real: NF 14737 (TEF LOG / CAFFEINA)
 * Natureza: OUTRAS SAIDAS - RETORNO SIMBOLICO DE ARMAZEM-GERAL
 */

import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";

// ─── TIPOS ────────────────────────────────────────────────────────────────────

export interface EmitenteDanfe {
  razaoSocial: string;
  nomeFantasia?: string;
  cnpj: string;           // formatado: 00.000.000/0001-00
  ie: string;
  endereco: string;       // Logradouro, número
  bairro: string;
  municipio: string;
  uf: string;
  cep: string;
  fone?: string;
}

export interface DestinatarioDanfe {
  razaoSocial: string;
  cnpj: string;
  ie?: string;
  endereco: string;
  bairro: string;
  municipio: string;
  uf: string;
  cep: string;
  fone?: string;
  email?: string;
}

export interface ItemDanfe {
  codigo: string;
  descricao: string;
  ncm: string;
  cfop: string;
  unidade: string;
  quantidade: number;
  valorUnitario: number;
  valorTotal: number;
}

export interface DadosNFe {
  // Identificação
  numero: string;          // número da NF
  serie: string;           // "1"
  chaveAcesso: string;     // 44 dígitos
  protocolo?: string;      // número protocolo autorização
  dataEmissao: Date;
  naturezaOperacao: string;
  tipoOperacao: "0" | "1"; // 0=entrada, 1=saída
  finalidade: string;      // "NF-e Normal"
  // Emitente
  emitente: EmitenteDanfe;
  // Destinatário
  destinatario: DestinatarioDanfe;
  // Itens
  itens: ItemDanfe[];
  // Totais
  valorProdutos: number;
  valorFrete: number;
  valorSeguro: number;
  valorDesconto: number;
  valorOutros: number;
  valorTotal: number;
  // Transporte
  modalFrete: string; // "9 - Sem Frete"
  // Info adicionais
  infAdFisco?: string;
  infComplementar?: string;
  // Ambiente
  ambiente: "1" | "2"; // 1=Produção, 2=Homologação
}

// ─── HELPERS ─────────────────────────────────────────────────────────────────

function fmtCNPJ(v: string): string {
  const d = v.replace(/\D/g, "");
  if (d.length !== 14) return v;
  return `${d.slice(0,2)}.${d.slice(2,5)}.${d.slice(5,8)}/${d.slice(8,12)}-${d.slice(12)}`;
}

function fmtCEP(v: string): string {
  const d = v.replace(/\D/g, "");
  if (d.length !== 8) return v;
  return `${d.slice(0,5)}-${d.slice(5)}`;
}

function fmtChave(v: string): string {
  return v.replace(/(.{4})/g, "$1 ").trim();
}

function fmtDate(d: Date): string {
  return d.toLocaleDateString("pt-BR");
}

function fmtMoeda(v: number): string {
  return v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function fmtQtd(v: number): string {
  return v.toLocaleString("pt-BR", { minimumFractionDigits: 4, maximumFractionDigits: 4 });
}

// ─── GERAÇÃO DANFE PDF ────────────────────────────────────────────────────────

export function gerarDANFE(dados: DadosNFe): jsPDF {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });

  const PW = 210;   // largura A4
  const PH = 297;   // altura A4
  const ML = 5;     // margem esquerda
  const MR = 5;     // margem direita
  const MT = 5;     // margem topo
  const W = PW - ML - MR; // largura útil = 200mm
  let Y = MT;

  // ─── CORES ───
  const COR_BORDA = [80, 80, 80] as [number, number, number];
  const COR_HEADER = [30, 30, 30] as [number, number, number];
  const COR_LABEL = [100, 100, 100] as [number, number, number];
  const COR_DANFE = [200, 100, 20] as [number, number, number]; // laranja NT-TEF

  function linha(x1: number, y1: number, x2: number, y2: number, espessura = 0.2) {
    doc.setDrawColor(...COR_BORDA);
    doc.setLineWidth(espessura);
    doc.line(x1, y1, x2, y2);
  }

  function retangulo(x: number, y: number, w: number, h: number, espessura = 0.2) {
    doc.setDrawColor(...COR_BORDA);
    doc.setLineWidth(espessura);
    doc.rect(x, y, w, h);
  }

  function labelValor(
    x: number, y: number, w: number, h: number,
    label: string, valor: string,
    opts: { fontSize?: number; labelSize?: number; align?: "left" | "right" | "center"; bold?: boolean } = {}
  ) {
    const { fontSize = 8, labelSize = 6, align = "left", bold = false } = opts;
    retangulo(x, y, w, h);
    doc.setFontSize(labelSize);
    doc.setTextColor(...COR_LABEL);
    doc.setFont("helvetica", "normal");
    doc.text(label, x + 1, y + labelSize * 0.3 + 1);
    doc.setFontSize(fontSize);
    doc.setTextColor(...COR_HEADER);
    doc.setFont("helvetica", bold ? "bold" : "normal");
    if (align === "right") {
      doc.text(valor, x + w - 1, y + h - 1.5, { align: "right" });
    } else if (align === "center") {
      doc.text(valor, x + w / 2, y + h - 1.5, { align: "center" });
    } else {
      doc.text(valor, x + 1, y + h - 1.5);
    }
  }

  // ─── BLOCO 1: HEADER ─────────────────────────────────────────────────────
  const hHeader = 30;

  // Emitente (lado esquerdo)
  retangulo(ML, Y, W * 0.45, hHeader, 0.4);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.setTextColor(...COR_HEADER);
  doc.text(dados.emitente.razaoSocial, ML + 2, Y + 6);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7);
  const endEmit = `${dados.emitente.endereco}, ${dados.emitente.bairro}`;
  const cidEmit = `${dados.emitente.municipio} - ${dados.emitente.uf}  CEP: ${fmtCEP(dados.emitente.cep)}`;
  const foneEmit = dados.emitente.fone ? `Fone: ${dados.emitente.fone}` : "";
  doc.text(endEmit, ML + 2, Y + 11);
  doc.text(cidEmit, ML + 2, Y + 15);
  doc.text(foneEmit, ML + 2, Y + 19);
  doc.setFontSize(8);
  doc.text(`CNPJ: ${fmtCNPJ(dados.emitente.cnpj)}`, ML + 2, Y + 24);
  doc.text(`IE: ${dados.emitente.ie}`, ML + 2, Y + 28);

  // DANFE (centro)
  const xDanfe = ML + W * 0.45;
  const wDanfe = W * 0.16;
  retangulo(xDanfe, Y, wDanfe, hHeader, 0.4);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  doc.setTextColor(...COR_DANFE);
  doc.text("DANFE", xDanfe + wDanfe / 2, Y + 8, { align: "center" });
  doc.setFont("helvetica", "normal");
  doc.setFontSize(6.5);
  doc.setTextColor(...COR_LABEL);
  doc.text("Documento Auxiliar da", xDanfe + wDanfe / 2, Y + 13, { align: "center" });
  doc.text("Nota Fiscal Eletrônica", xDanfe + wDanfe / 2, Y + 17, { align: "center" });
  doc.setFontSize(7);
  doc.setTextColor(...COR_HEADER);
  doc.text(`Nº ${dados.numero.padStart(9, "0")}`, xDanfe + wDanfe / 2, Y + 22, { align: "center" });
  doc.text(`Série ${dados.serie}`, xDanfe + wDanfe / 2, Y + 26, { align: "center" });
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  if (dados.tipoOperacao === "1") { doc.setTextColor(180, 60, 0); } else { doc.setTextColor(0, 100, 50); }
  doc.text(dados.tipoOperacao === "1" ? "SAÍDA" : "ENTRADA", xDanfe + wDanfe / 2, Y + 29.5, { align: "center" });

  // Chave de acesso (lado direito)
  const xChave = ML + W * 0.61;
  const wChave = W * 0.39;
  retangulo(xChave, Y, wChave, hHeader, 0.4);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(6);
  doc.setTextColor(...COR_LABEL);
  doc.text("CHAVE DE ACESSO", xChave + 1, Y + 4);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(6.5);
  doc.setTextColor(...COR_HEADER);
  // Chave em grupos de 4
  const chaveFormatada = dados.chaveAcesso.replace(/(.{4})/g, "$1 ").trim();
  // Quebra em 2 linhas de 22 chars aprox (4 grupos de 4 + espaço = 22 chars)
  const chave1 = chaveFormatada.slice(0, 24);
  const chave2 = chaveFormatada.slice(24, 48);
  const chave3 = chaveFormatada.slice(48);
  doc.text(chave1, xChave + 1, Y + 9);
  doc.text(chave2, xChave + 1, Y + 13);
  doc.text(chave3, xChave + 1, Y + 17);

  if (dados.protocolo) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(6);
    doc.setTextColor(...COR_LABEL);
    doc.text("PROTOCOLO DE AUTORIZAÇÃO", xChave + 1, Y + 22);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7);
    doc.setTextColor(0, 120, 0);
    doc.text(dados.protocolo, xChave + 1, Y + 26);
  }

  // Aviso Homologação
  if (dados.ambiente === "2") {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    doc.setTextColor(200, 0, 0);
    doc.text("SEM VALOR FISCAL — HOMOLOGAÇÃO", xChave + wChave / 2, Y + 29.5, { align: "center" });
  }

  Y += hHeader;

  // ─── BLOCO 2: NATUREZA + DATA ─────────────────────────────────────────────
  const h2 = 9;
  const w2a = W * 0.5;
  const w2b = W * 0.17;
  const w2c = W * 0.17;
  const w2d = W - w2a - w2b - w2c;

  labelValor(ML, Y, w2a, h2, "NATUREZA DA OPERAÇÃO", dados.naturezaOperacao, { fontSize: 7 });
  labelValor(ML + w2a, Y, w2b, h2, "INSCRIÇÃO ESTADUAL", dados.emitente.ie);
  labelValor(ML + w2a + w2b, Y, w2c, h2, "DATA EMISSÃO", fmtDate(dados.dataEmissao), { align: "center" });
  labelValor(ML + w2a + w2b + w2c, Y, w2d, h2, "FOLHA", "1/1", { align: "center" });
  Y += h2;

  // ─── BLOCO 3: DESTINATÁRIO ────────────────────────────────────────────────
  const h3a = 9;
  // Linha 1: razão social + data
  const w3a = W * 0.65;
  const w3b = W * 0.22;
  const w3c = W - w3a - w3b;
  labelValor(ML, Y, w3a, h3a, "DESTINATÁRIO / REMETENTE", dados.destinatario.razaoSocial, { fontSize: 7 });
  labelValor(ML + w3a, Y, w3b, h3a, "CNPJ / CPF", fmtCNPJ(dados.destinatario.cnpj));
  labelValor(ML + w3a + w3b, Y, w3c, h3a, "DATA SAÍDA", fmtDate(dados.dataEmissao), { align: "center" });
  Y += h3a;

  // Linha 2: endereço
  const h3b = 8;
  const w3d = W * 0.55;
  const w3e = W * 0.2;
  const w3f = W * 0.12;
  const w3g = W - w3d - w3e - w3f;
  const endDest = `${dados.destinatario.endereco}`;
  labelValor(ML, Y, w3d, h3b, "ENDEREÇO", endDest, { fontSize: 7 });
  labelValor(ML + w3d, Y, w3e, h3b, "BAIRRO / DISTRITO", dados.destinatario.bairro, { fontSize: 7 });
  labelValor(ML + w3d + w3e, Y, w3f, h3b, "CEP", fmtCEP(dados.destinatario.cep));
  labelValor(ML + w3d + w3e + w3f, Y, w3g, h3b, "FONE / FAX", dados.destinatario.fone ?? "");
  Y += h3b;

  // Linha 3: município
  const h3c = 8;
  const w3h = W * 0.45;
  const w3i = W * 0.08;
  const w3j = W * 0.35;
  const w3k = W - w3h - w3i - w3j;
  labelValor(ML, Y, w3h, h3c, "MUNICÍPIO", dados.destinatario.municipio);
  labelValor(ML + w3h, Y, w3i, h3c, "UF", dados.destinatario.uf, { align: "center" });
  labelValor(ML + w3h + w3i, Y, w3j, h3c, "INSCRIÇÃO ESTADUAL", dados.destinatario.ie ?? "ISENTO");
  labelValor(ML + w3h + w3i + w3j, Y, w3k, h3c, "PAÍS", "BRASIL");
  Y += h3c;

  // ─── BLOCO 4: CÁLCULO ICMS (cabeçalho + valores) ─────────────────────────
  const h4 = 16;
  const cols4 = [
    { label: "BASE CÁLC. ICMS", valor: "0,00" },
    { label: "VALOR ICMS", valor: "0,00" },
    { label: "BASE CÁLC. ICMS-ST", valor: "0,00" },
    { label: "VALOR ICMS-ST", valor: "0,00" },
    { label: "VALOR IPI", valor: "0,00" },
    { label: "VALOR TOTAL PRODUTOS", valor: fmtMoeda(dados.valorProdutos) },
    { label: "VALOR FRETE", valor: "0,00" },
    { label: "VALOR SEGURO", valor: "0,00" },
    { label: "DESCONTO", valor: "0,00" },
    { label: "OUTRAS DESPESAS", valor: "0,00" },
    { label: "VALOR TOTAL DA NOTA", valor: fmtMoeda(dados.valorTotal) },
  ];
  const wCol4 = W / cols4.length;
  cols4.forEach((col, i) => {
    const bold = col.label === "VALOR TOTAL DA NOTA";
    labelValor(ML + i * wCol4, Y, wCol4, h4, col.label, col.valor, { fontSize: 8, align: "right", bold });
  });
  Y += h4;

  // ─── BLOCO 5: TRANSPORTADOR ──────────────────────────────────────────────
  const h5 = 9;
  const w5a = W * 0.4;
  const w5b = W * 0.1;
  const w5c = W * 0.25;
  const w5d = W - w5a - w5b - w5c;
  labelValor(ML, Y, w5a, h5, "TRANSPORTADOR / RAZÃO SOCIAL", "SEM TRANSPORTE");
  labelValor(ML + w5a, Y, w5b, h5, "FRETE POR CONTA", "9-SEM");
  labelValor(ML + w5a + w5b, Y, w5c, h5, "CNPJ / CPF", "");
  labelValor(ML + w5a + w5b + w5c, Y, w5d, h5, "INSCRIÇÃO ESTADUAL", "");
  Y += h5;

  // ─── BLOCO 6: TABELA DE PRODUTOS ─────────────────────────────────────────
  const colunasProd = [
    { header: "CÓDIGO", dataKey: "cod", width: 22 },
    { header: "DESCRIÇÃO", dataKey: "desc", width: 62 },
    { header: "NCM/SH", dataKey: "ncm", width: 16 },
    { header: "CFOP", dataKey: "cfop", width: 12 },
    { header: "UN", dataKey: "un", width: 8 },
    { header: "QTDE", dataKey: "qtde", width: 18 },
    { header: "V.UNIT.", dataKey: "vunit", width: 24 },
    { header: "V.TOTAL", dataKey: "vtotal", width: 24 },
    { header: "BC ICMS", dataKey: "bcicms", width: 14 },
  ];

  const linhasProd = dados.itens.map(it => ({
    cod: it.codigo.slice(0, 14),
    desc: it.descricao.slice(0, 50),
    ncm: it.ncm,
    cfop: it.cfop,
    un: it.unidade,
    qtde: fmtQtd(it.quantidade),
    vunit: fmtMoeda(it.valorUnitario),
    vtotal: fmtMoeda(it.valorTotal),
    bcicms: "0,00",
  }));

  autoTable(doc, {
    startY: Y,
    margin: { left: ML, right: MR },
    head: [colunasProd.map(c => c.header)],
    body: linhasProd.map(r => [r.cod, r.desc, r.ncm, r.cfop, r.un, r.qtde, r.vunit, r.vtotal, r.bcicms]),
    theme: "grid",
    styles: { fontSize: 6.5, cellPadding: 1.5, textColor: [30, 30, 30], lineColor: COR_BORDA, lineWidth: 0.2 },
    headStyles: { fontSize: 6, fontStyle: "bold", fillColor: [240, 240, 240] as [number, number, number], textColor: [50, 50, 50], halign: "center" },
    columnStyles: {
      0: { cellWidth: 22 },
      1: { cellWidth: 62 },
      2: { cellWidth: 16, halign: "center" },
      3: { cellWidth: 12, halign: "center" },
      4: { cellWidth: 8, halign: "center" },
      5: { cellWidth: 18, halign: "right" },
      6: { cellWidth: 24, halign: "right" },
      7: { cellWidth: 24, halign: "right" },
      8: { cellWidth: 14, halign: "right" },
    },
  });

  Y = (doc as any).lastAutoTable.finalY + 2;

  // ─── BLOCO 7: INFO ADICIONAIS ─────────────────────────────────────────────
  const hInfo = 28;
  retangulo(ML, Y, W * 0.6, hInfo, 0.4);
  retangulo(ML + W * 0.6, Y, W * 0.4, hInfo, 0.4);

  doc.setFontSize(6);
  doc.setTextColor(...COR_LABEL);
  doc.text("INFORMAÇÕES COMPLEMENTARES", ML + 1, Y + 4);
  doc.setFontSize(7);
  doc.setTextColor(...COR_HEADER);
  const obsText = [
    dados.infAdFisco ?? "",
    dados.infComplementar ?? "",
  ].filter(Boolean).join(" | ");
  const lines = doc.splitTextToSize(obsText, W * 0.6 - 4);
  doc.text(lines, ML + 1, Y + 8);

  doc.setFontSize(6);
  doc.setTextColor(...COR_LABEL);
  doc.text("RESERVADO AO FISCO", ML + W * 0.6 + 1, Y + 4);
  doc.setFontSize(7);
  doc.setTextColor(...COR_HEADER);
  if (dados.infAdFisco) {
    const linFisco = doc.splitTextToSize(dados.infAdFisco, W * 0.4 - 4);
    doc.text(linFisco, ML + W * 0.6 + 1, Y + 8);
  }

  Y += hInfo + 2;

  // ─── RODAPÉ ──────────────────────────────────────────────────────────────
  doc.setFontSize(6);
  doc.setTextColor(...COR_LABEL);
  doc.text(
    `NT-TEF Sistema de Gestão — ${dados.ambiente === "1" ? "PRODUÇÃO" : "HOMOLOGAÇÃO"} | Gerado em ${new Date().toLocaleDateString("pt-BR")} ${new Date().toLocaleTimeString("pt-BR")}`,
    ML, Y + 4
  );

  return doc;
}

// ─── GERAÇÃO XML NF-e 4.00 ────────────────────────────────────────────────────

export interface XmlNFeParams {
  // Identificação
  cUF?: string;       // padrão "35" (SP)
  cNF?: string;       // 8 dígitos aleatórios
  serie?: string;     // "1"
  nNF: string;        // número da NF (sem zeros à esquerda)
  dhEmi: string;      // ISO "2026-06-25T10:40:45-03:00"
  tpAmb?: "1" | "2"; // 1=prod, 2=homo
  // Emitente
  emitente: {
    cnpj: string;
    xNome: string;
    xFant?: string;
    xLgr: string;
    nro: string;
    xBairro: string;
    cMun: string;
    xMun: string;
    uf: string;
    cep: string;
    fone?: string;
    ie: string;
    crt?: string; // padrão "3"
  };
  // Destinatário
  destinatario: {
    cnpj: string;
    xNome: string;
    xLgr: string;
    nro: string;
    xCpl?: string;
    xBairro: string;
    cMun: string;
    xMun: string;
    uf: string;
    cep: string;
    fone?: string;
    ie?: string;
    email?: string;
  };
  // Itens
  itens: {
    codigo: string;
    ean?: string;
    descricao: string;
    ncm?: string;
    cfop: string;
    unidade: string;
    quantidade: number;
    valorUnitario: number;
    valorTotal: number;
    pedido?: string;
  }[];
  // Totais
  vProd: number;
  vNF: number;
  // Transporte
  qVol?: number;
  pesoL?: number;
  pesoB?: number;
  // Info adicionais
  infAdFisco?: string;
  infCpl?: string;
  // Referência NF-e de remessa (obrigatório para CFOP 5.906/5.907)
  refNFeChave?: string;
  // Protocolo (se já autorizado)
  protocolo?: string;
  chaveAcesso?: string;
}

function gerarCNF(): string {
  return String(Math.floor(Math.random() * 99999999)).padStart(8, "0");
}

function gerarChaveAcesso(params: {
  cUF: string; aamm: string; cnpj: string; mod: string;
  serie: string; nNF: string; tpEmis: string; cNF: string;
}): string {
  const sem = `${params.cUF}${params.aamm}${params.cnpj}${params.mod}${params.serie.padStart(3,"0")}${params.nNF.padStart(9,"0")}${params.tpEmis}${params.cNF}`;
  // Calcular dígito verificador (mod 11)
  let soma = 0;
  let peso = 2;
  for (let i = sem.length - 1; i >= 0; i--) {
    soma += parseInt(sem[i]) * peso;
    peso = peso >= 9 ? 2 : peso + 1;
  }
  const resto = soma % 11;
  const dv = resto < 2 ? 0 : 11 - resto;
  return `${sem}${dv}`;
}

export function gerarXMLNFe(p: XmlNFeParams): string {
  const cUF = p.cUF ?? "35";
  const serie = (p.serie ?? "1").padStart(3, "0");
  const nNFpad = p.nNF.padStart(9, "0");
  const cNF = p.cNF ?? gerarCNF();
  const tpAmb = p.tpAmb ?? "1";
  const crt = p.emitente.crt ?? "3";

  const dhEmi = p.dhEmi;
  const aamm = dhEmi.slice(2, 4) + dhEmi.slice(5, 7);

  const cnpjLimpo = p.emitente.cnpj.replace(/\D/g, "");

  let chave: string;
  if (p.chaveAcesso && p.chaveAcesso.length === 44) {
    chave = p.chaveAcesso;
  } else {
    chave = gerarChaveAcesso({ cUF, aamm, cnpj: cnpjLimpo, mod: "55", serie, nNF: p.nNF, tpEmis: "1", cNF });
  }

  // Itens XML
  const itensXML = p.itens.map((it, idx) => {
    const cfopLimpo = it.cfop.replace(".", "");
    const ncm = (it.ncm ?? "21011200").replace(/\D/g, "");
    const ean = it.ean ?? "SEM GTIN";
    const vUnit = it.valorUnitario.toFixed(6);
    const vProd = it.valorTotal.toFixed(2);
    return `<det nItem="${idx + 1}"><prod><cProd>${it.codigo}</cProd><cEAN>${ean}</cEAN><xProd>${it.descricao}</xProd><NCM>${ncm}</NCM><cBenef>SP070010</cBenef><CFOP>${cfopLimpo}</CFOP><uCom>${it.unidade}</uCom><qCom>${it.quantidade.toFixed(4)}</qCom><vUnCom>${vUnit}</vUnCom><vProd>${vProd}</vProd><cEANTrib>${ean}</cEANTrib><uTrib>${it.unidade}</uTrib><qTrib>${it.quantidade.toFixed(4)}</qTrib><vUnTrib>${vUnit}</vUnTrib><indTot>1</indTot><xPed>${it.pedido ?? "0"}</xPed></prod><imposto><ICMS><ICMS40><orig>0</orig><CST>41</CST></ICMS40></ICMS><PIS><PISNT><CST>08</CST></PISNT></PIS><COFINS><COFINSNT><CST>08</CST></COFINSNT></COFINS><IBSCBS><CST>410</CST><cClassTrib>410029</cClassTrib></IBSCBS></imposto><vItem>${vProd}</vItem></det>`;
  }).join("");

  const destCnpjLimpo = p.destinatario.cnpj.replace(/\D/g, "");
  const destCep = p.destinatario.cep.replace(/\D/g, "");
  const emitCep = p.emitente.cep.replace(/\D/g, "");

  const qVol = p.itens.reduce((a, it) => a + it.quantidade, 0);
  const pesoL = (p.pesoL ?? qVol).toFixed(3);
  const pesoB = (p.pesoB ?? qVol * 1.01).toFixed(3);

  const vProdFmt = p.vProd.toFixed(2);
  const vNFFmt = p.vNF.toFixed(2);

  const infAdFisco = p.infAdFisco ?? "Nao-incidencia do ICMS, conforme artigo 7 , inciso III do RICMS/2000-SP";
  const infCpl = p.infCpl ?? "";

  const xml = `<?xml version="1.0" encoding="UTF-8"?><NFe xmlns="http://www.portalfiscal.inf.br/nfe"><infNFe versao="4.00" Id="NFe${chave}"><ide><cUF>${cUF}</cUF><cNF>${cNF}</cNF><natOp>${p.itens?.[0]?.cfop === "5906" || p.itens?.[0]?.cfop === "5.906" ? "RETORNO FISICO DE MERCADORIA DEPOSITADA EM ARMAZEM GERAL - 3PL" : "OUTRAS SAIDAS - RETORNO SIMBOLICO DE ARMAZEM-GERAL"}</natOp><mod>55</mod><serie>${p.serie ?? "1"}</serie><nNF>${p.nNF}</nNF><dhEmi>${dhEmi}</dhEmi><dhSaiEnt>${dhEmi}</dhSaiEnt><tpNF>1</tpNF><idDest>1</idDest><cMunFG>${p.emitente.cMun}</cMunFG><tpImp>1</tpImp><tpEmis>1</tpEmis><cDV>${chave.slice(-1)}</cDV><tpAmb>${tpAmb}</tpAmb><finNFe>1</finNFe><indFinal>0</indFinal><indPres>9</indPres><indIntermed>0</indIntermed><procEmi>0</procEmi><verProc>NT-TEF_v1.0</verProc>${p.refNFeChave ? `<NFref><refNFe>${p.refNFeChave}</refNFe></NFref>` : ""}</ide><emit><CNPJ>${cnpjLimpo}</CNPJ><xNome>${p.emitente.xNome}</xNome><xFant>${p.emitente.xFant ?? p.emitente.xNome}</xFant><enderEmit><xLgr>${p.emitente.xLgr}</xLgr><nro>${p.emitente.nro}</nro><xBairro>${p.emitente.xBairro}</xBairro><cMun>${p.emitente.cMun}</cMun><xMun>${p.emitente.xMun}</xMun><UF>${p.emitente.uf}</UF><CEP>${emitCep}</CEP><cPais>1058</cPais><xPais>Brasil</xPais>${p.emitente.fone ? `<fone>${p.emitente.fone.replace(/\D/g,"")}</fone>` : ""}</enderEmit><IE>${p.emitente.ie.replace(/\D/g,"")}</IE><CRT>${crt}</CRT></emit><dest><CNPJ>${destCnpjLimpo}</CNPJ><xNome>${p.destinatario.xNome}</xNome><enderDest><xLgr>${p.destinatario.xLgr}</xLgr><nro>${p.destinatario.nro}</nro>${p.destinatario.xCpl ? `<xCpl>${p.destinatario.xCpl}</xCpl>` : ""}<xBairro>${p.destinatario.xBairro}</xBairro><cMun>${p.destinatario.cMun}</cMun><xMun>${p.destinatario.xMun}</xMun><UF>${p.destinatario.uf}</UF><CEP>${destCep}</CEP><cPais>1058</cPais><xPais>Brasil</xPais>${p.destinatario.fone ? `<fone>${p.destinatario.fone.replace(/\D/g,"")}</fone>` : ""}</enderDest><indIEDest>1</indIEDest>${p.destinatario.ie ? `<IE>${p.destinatario.ie.replace(/\D/g,"")}</IE>` : ""}</dest>${itensXML}<total><ICMSTot><vBC>0.00</vBC><vICMS>0.00</vICMS><vICMSDeson>0.00</vICMSDeson><vFCP>0.00</vFCP><vBCST>0.00</vBCST><vST>0.00</vST><vFCPST>0.00</vFCPST><vFCPSTRet>0.00</vFCPSTRet><vProd>${vProdFmt}</vProd><vFrete>0.00</vFrete><vSeg>0.00</vSeg><vDesc>0.00</vDesc><vII>0.00</vII><vIPI>0.00</vIPI><vIPIDevol>0.00</vIPIDevol><vPIS>0.00</vPIS><vCOFINS>0.00</vCOFINS><vOutro>0.00</vOutro><vNF>${vNFFmt}</vNF></ICMSTot><IBSCBSTot><vBCIBSCBS>0.00</vBCIBSCBS><gIBS><gIBSUF><vDif>0.00</vDif><vDevTrib>0.00</vDevTrib><vIBSUF>0.00</vIBSUF></gIBSUF><gIBSMun><vDif>0.00</vDif><vDevTrib>0.00</vDevTrib><vIBSMun>0.00</vIBSMun></gIBSMun><vIBS>0.00</vIBS><vCredPres>0.00</vCredPres><vCredPresCondSus>0.00</vCredPresCondSus></gIBS><gCBS><vDif>0.00</vDif><vDevTrib>0.00</vDevTrib><vCBS>0.00</vCBS><vCredPres>0.00</vCredPres><vCredPresCondSus>0.00</vCredPresCondSus></gCBS></IBSCBSTot></total><transp><modFrete>9</modFrete><vol><qVol>${Math.ceil(qVol)}</qVol><pesoL>${pesoL}</pesoL><pesoB>${pesoB}</pesoB></vol></transp><pag><detPag><tPag>90</tPag><vPag>0.00</vPag></detPag></pag><infAdic><infAdFisco>${infAdFisco}</infAdFisco>${infCpl ? `<infCpl>${infCpl}</infCpl>` : ""}</infAdic></infNFe></NFe>`;

  return xml;
}

// ─── DOWNLOAD HELPERS ────────────────────────────────────────────────────────

export function downloadDANFE(dados: DadosNFe, nomeArquivo?: string): void {
  const doc = gerarDANFE(dados);
  const nome = nomeArquivo ?? `NF-${dados.numero.padStart(9, "0")}-S${dados.serie}-DANFE.pdf`;
  doc.save(nome);
}

export function downloadXML(params: XmlNFeParams, nomeArquivo?: string): void {
  const xml = gerarXMLNFe(params);
  const blob = new Blob([xml], { type: "application/xml;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = nomeArquivo ?? `NF-${params.nNF.padStart(9,"0")}-S${params.serie ?? "1"}.xml`;
  a.click();
  URL.revokeObjectURL(url);
}

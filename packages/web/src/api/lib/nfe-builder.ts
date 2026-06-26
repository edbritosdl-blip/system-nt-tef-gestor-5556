/**
 * Construtor de XML NF-e 4.00 — Operações 3PL
 * Tipos: remessa armazenagem, retorno simbólico, transferência, complementar frete
 */
import { v4 as uuidv4 } from "uuid";

export type TipoOperacao3PL = "remessa" | "retorno_simbolico" | "transferencia" | "complementar_frete";
export type AmbienteNFe = "homologacao" | "producao";

export interface EnderecoNFe {
  logradouro: string;
  numero: string;
  complemento?: string;
  bairro: string;
  municipio: string;
  codigoMunicipio: string; // IBGE 7 dígitos
  uf: string;
  cep: string;
  telefone?: string;
}

export interface ParteNFe {
  cnpj: string;
  razaoSocial: string;
  nomeFantasia?: string;
  ie?: string;
  endereco: EnderecoNFe;
  email?: string;
}

export interface ItemNFe {
  numeroItem: number;
  codigo: string;
  descricao: string;
  ncm: string;
  cfop: string;
  unidade: string;
  quantidade: number;
  valorUnitario: number;
  valorTotal: number;
  ean?: string;
  cest?: string;
  // Tributação simplificada 3PL (remessa simbólica = sem tributação efetiva)
  cstIcms?: string;      // ex: "041" para remessa armazenagem SP
  origemMercadoria?: string; // "0" nacional
}

export interface DadosNFe {
  numero: number;
  serie: string;
  ambiente: AmbienteNFe;
  tipoOperacao: TipoOperacao3PL;
  cfopPrincipal: string;
  naturezaOperacao: string;
  emitente: ParteNFe;
  destinatario: ParteNFe;
  itens: ItemNFe[];
  valorFrete?: number;
  modalidadeFrete?: string; // "0"..="9"
  transportadora?: {
    cnpj?: string;
    nome?: string;
    placa?: string;
    uf?: string;
  };
  infAdic?: string;
  // Referência a NF anterior (para retorno simbólico)
  nfReferenciada?: string; // chave 44 dígitos
  observacao?: string;
}

// CFOPs padrão 3PL
export const CFOPS_3PL: Record<TipoOperacao3PL, { intraestadual: string; interestadual: string; descricao: string }> = {
  remessa: { intraestadual: "5.905", interestadual: "6.905", descricao: "Remessa para depósito fechado ou armazém geral" },
  retorno_simbolico: { intraestadual: "5.949", interestadual: "6.949", descricao: "Outra saída de mercadoria ou prestação de serviço não especificado — Retorno Simbólico" },
  transferencia: { intraestadual: "5.152", interestadual: "6.152", descricao: "Transferência de mercadoria adquirida ou recebida de terceiros" },
  complementar_frete: { intraestadual: "5.949", interestadual: "6.949", descricao: "Complementar de frete — operação 3PL" },
};

function pad(n: number, len: number) { return String(n).padStart(len, "0"); }
function fmt2(n: number) { return n.toFixed(2); }
function fmt4(n: number) { return n.toFixed(4); }
function fmt10(n: number) { return n.toFixed(10); }

function gerarChaveAcesso(
  uf: string,
  aamm: string,
  cnpj: string,
  mod: string,
  serie: string,
  numero: string,
  tpEmis: string,
  cNF: string
): string {
  const codUf: Record<string, string> = {
    SP: "35", RJ: "33", MG: "31", RS: "43", PR: "41",
    SC: "42", BA: "29", GO: "52", DF: "53", PE: "26",
    CE: "23", AM: "13", PA: "15", MA: "21", ES: "32",
    MT: "51", MS: "50", RN: "24", AL: "27", PB: "25",
    PI: "22", SE: "28", RO: "11", TO: "17", AC: "12",
    AP: "16", RR: "14",
  };
  const cUF = codUf[uf] ?? "35";
  const chave = `${cUF}${aamm}${cnpj.replace(/\D/g,"")}${mod}${pad(Number(serie),3)}${pad(Number(numero),9)}${tpEmis}${pad(Number(cNF),8)}`;

  // Módulo 11
  let soma = 0, peso = 2;
  for (let i = chave.length - 1; i >= 0; i--) {
    soma += Number(chave[i]) * peso;
    peso = peso === 9 ? 2 : peso + 1;
  }
  const resto = soma % 11;
  const dv = resto < 2 ? 0 : 11 - resto;
  return `${chave}${dv}`;
}

/**
 * Monta o XML completo da NF-e 4.00 (sem assinatura)
 * A assinatura é aplicada depois via certificado.ts
 */
export function buildXmlNFe(dados: DadosNFe): { xml: string; chaveAcesso: string } {
  const agora = new Date();
  const aamm = `${String(agora.getFullYear()).slice(-2)}${pad(agora.getMonth() + 1, 2)}`;
  const dhEmissao = agora.toISOString().replace(/\.\d+Z$/, "-03:00");
  const dhSaidaEntrada = dhEmissao;
  const cnpjLimpo = dados.emitente.cnpj.replace(/\D/g, "");
  const cNF = pad(Math.floor(Math.random() * 99999999), 8);
  const tpAmb = dados.ambiente === "producao" ? "1" : "2";
  const tpNF = "1"; // 1=saída (remessa, retorno, transferência saem do operador)
  const idDest = dados.destinatario.endereco.uf === dados.emitente.endereco.uf ? "1" : "2";
  const mod = "55";
  const versao = "4.00";

  const chaveAcesso = gerarChaveAcesso(
    dados.emitente.endereco.uf, aamm, cnpjLimpo, mod,
    dados.serie, String(dados.numero), "1", cNF
  );
  const nfeId = `NFe${chaveAcesso}`;

  // ── Emitente ──
  const emit = `<emit>
    <CNPJ>${cnpjLimpo}</CNPJ>
    <xNome>${esc(dados.emitente.razaoSocial)}</xNome>
    ${dados.emitente.nomeFantasia ? `<xFant>${esc(dados.emitente.nomeFantasia)}</xFant>` : ""}
    <enderEmit>
      <xLgr>${esc(dados.emitente.endereco.logradouro)}</xLgr>
      <nro>${esc(dados.emitente.endereco.numero)}</nro>
      ${dados.emitente.endereco.complemento ? `<xCpl>${esc(dados.emitente.endereco.complemento)}</xCpl>` : ""}
      <xBairro>${esc(dados.emitente.endereco.bairro)}</xBairro>
      <cMun>${dados.emitente.endereco.codigoMunicipio}</cMun>
      <xMun>${esc(dados.emitente.endereco.municipio)}</xMun>
      <UF>${dados.emitente.endereco.uf}</UF>
      <CEP>${dados.emitente.endereco.cep.replace(/\D/g,"")}</CEP>
      <cPais>1058</cPais>
      <xPais>Brasil</xPais>
      ${dados.emitente.endereco.telefone ? `<fone>${dados.emitente.endereco.telefone.replace(/\D/g,"")}</fone>` : ""}
    </enderEmit>
    <CRT>3</CRT>
    ${dados.emitente.ie ? `<IE>${dados.emitente.ie}</IE>` : "<IE>ISENTO</IE>"}
  </emit>`;

  // ── Destinatário ──
  const dest = `<dest>
    <CNPJ>${dados.destinatario.cnpj.replace(/\D/g,"")}</CNPJ>
    <xNome>${esc(dados.destinatario.razaoSocial)}</xNome>
    <enderDest>
      <xLgr>${esc(dados.destinatario.endereco.logradouro)}</xLgr>
      <nro>${esc(dados.destinatario.endereco.numero)}</nro>
      ${dados.destinatario.endereco.complemento ? `<xCpl>${esc(dados.destinatario.endereco.complemento)}</xCpl>` : ""}
      <xBairro>${esc(dados.destinatario.endereco.bairro)}</xBairro>
      <cMun>${dados.destinatario.endereco.codigoMunicipio}</cMun>
      <xMun>${esc(dados.destinatario.endereco.municipio)}</xMun>
      <UF>${dados.destinatario.endereco.uf}</UF>
      <CEP>${dados.destinatario.endereco.cep.replace(/\D/g,"")}</CEP>
      <cPais>1058</cPais>
      <xPais>Brasil</xPais>
      ${dados.destinatario.endereco.telefone ? `<fone>${dados.destinatario.endereco.telefone.replace(/\D/g,"")}</fone>` : ""}
    </enderDest>
    <indIEDest>1</indIEDest>
    ${dados.destinatario.ie ? `<IE>${dados.destinatario.ie}</IE>` : ""}
    ${dados.destinatario.email ? `<email>${esc(dados.destinatario.email)}</email>` : ""}
  </dest>`;

  // ── Itens ──
  const totalProdutos = dados.itens.reduce((s, i) => s + i.valorTotal, 0);
  const totalFrete = dados.valorFrete ?? 0;
  const totalNF = totalProdutos + totalFrete;

  const detItens = dados.itens.map((item) => {
    const cstIcms = item.cstIcms ?? "041"; // padrão remessa armazenagem SP
    const icmsBlock = `<ICMS>
        <ICMS40>
          <orig>${item.origemMercadoria ?? "0"}</orig>
          <CST>${cstIcms}</CST>
        </ICMS40>
      </ICMS>`;

    return `<det nItem="${item.numeroItem}">
      <prod>
        <cProd>${esc(item.codigo)}</cProd>
        <cEAN>${item.ean ?? "SEM GTIN"}</cEAN>
        <xProd>${esc(item.descricao)}</xProd>
        <NCM>${(item.ncm ?? "99999999").replace(/\D/g,"")}</NCM>
        ${item.cest ? `<CEST>${item.cest}</CEST>` : ""}
        <CFOP>${item.cfop.replace(".", "")}</CFOP>
        <uCom>${esc(item.unidade)}</uCom>
        <qCom>${fmt4(item.quantidade)}</qCom>
        <vUnCom>${fmt10(item.valorUnitario)}</vUnCom>
        <vProd>${fmt2(item.valorTotal)}</vProd>
        <cEANTrib>${item.ean ?? "SEM GTIN"}</cEANTrib>
        <uTrib>${esc(item.unidade)}</uTrib>
        <qTrib>${fmt4(item.quantidade)}</qTrib>
        <vUnTrib>${fmt10(item.valorUnitario)}</vUnTrib>
        <indTot>1</indTot>
      </prod>
      <imposto>
        ${icmsBlock}
        <PIS><PISOutr><CST>99</CST><qBCProd>${fmt4(item.quantidade)}</qBCProd><vAliqProd>0.0000</vAliqProd><vPIS>0.00</vPIS></PISOutr></PIS>
        <COFINS><COFINSOutr><CST>99</CST><qBCProd>${fmt4(item.quantidade)}</qBCProd><vAliqProd>0.0000</vAliqProd><vCOFINS>0.00</vCOFINS></COFINSOutr></COFINS>
      </imposto>
    </det>`;
  }).join("\n");

  // ── Transporte ──
  const transp = `<transp>
    <modFrete>${dados.modalidadeFrete ?? "9"}</modFrete>
    ${dados.transportadora ? `<transporta>
      ${dados.transportadora.cnpj ? `<CNPJ>${dados.transportadora.cnpj.replace(/\D/g,"")}</CNPJ>` : ""}
      ${dados.transportadora.nome ? `<xNome>${esc(dados.transportadora.nome)}</xNome>` : ""}
      ${dados.transportadora.placa ? `<placa>${dados.transportadora.placa}</placa>` : ""}
      ${dados.transportadora.uf ? `<UF>${dados.transportadora.uf}</UF>` : ""}
    </transporta>` : ""}
  </transp>`;

  // ── NFref (referência à NF de remessa no retorno simbólico) ──
  const nfRef = dados.nfReferenciada
    ? `<NFref><refNFe>${dados.nfReferenciada}</refNFe></NFref>`
    : "";

  // ── Totais ──
  const total = `<total>
    <ICMSTot>
      <vBC>0.00</vBC>
      <vICMS>0.00</vICMS>
      <vICMSDeson>0.00</vICMSDeson>
      <vFCPUFDest>0.00</vFCPUFDest>
      <vICMSUFDest>0.00</vICMSUFDest>
      <vICMSUFRemet>0.00</vICMSUFRemet>
      <vFCP>0.00</vFCP>
      <vBCST>0.00</vBCST>
      <vST>0.00</vST>
      <vFCPST>0.00</vFCPST>
      <vFCPSTRet>0.00</vFCPSTRet>
      <vProd>${fmt2(totalProdutos)}</vProd>
      <vFrete>${fmt2(totalFrete)}</vFrete>
      <vSeg>0.00</vSeg>
      <vDesc>0.00</vDesc>
      <vII>0.00</vII>
      <vIPI>0.00</vIPI>
      <vIPIDevol>0.00</vIPIDevol>
      <vPIS>0.00</vPIS>
      <vCOFINS>0.00</vCOFINS>
      <vOutro>0.00</vOutro>
      <vNF>${fmt2(totalNF)}</vNF>
    </ICMSTot>
  </total>`;

  // ── infAdic ──
  const infAdicBlock = `<infAdic>
    <infCpl>${esc(dados.infAdic ?? dados.observacao ?? `Operacao 3PL - ${dados.naturezaOperacao}`)}</infCpl>
  </infAdic>`;

  // ── XML completo ──
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<nfeProc versao="${versao}" xmlns="http://www.portalfiscal.inf.br/nfe">
<NFe xmlns="http://www.portalfiscal.inf.br/nfe">
  <infNFe versao="${versao}" Id="${nfeId}">
    <ide>
      <cUF>${dados.emitente.endereco.uf === "SP" ? "35" : "35"}</cUF>
      <cNF>${cNF}</cNF>
      <natOp>${esc(dados.naturezaOperacao)}</natOp>
      <mod>${mod}</mod>
      <serie>${dados.serie}</serie>
      <nNF>${dados.numero}</nNF>
      <dhEmi>${dhEmissao}</dhEmi>
      <dhSaiEnt>${dhSaidaEntrada}</dhSaiEnt>
      <tpNF>${tpNF}</tpNF>
      <idDest>${idDest}</idDest>
      <cMunFG>${dados.emitente.endereco.codigoMunicipio}</cMunFG>
      <tpImp>1</tpImp>
      <tpEmis>1</tpEmis>
      <cDV>${chaveAcesso.slice(-1)}</cDV>
      <tpAmb>${tpAmb}</tpAmb>
      <finNFe>1</finNFe>
      <indFinal>0</indFinal>
      <indPres>9</indPres>
      <procEmi>0</procEmi>
      <verProc>NT-TEF 1.0</verProc>
      ${nfRef}
    </ide>
    ${emit}
    ${dest}
    ${detItens}
    ${total}
    ${transp}
    ${infAdicBlock}
  </infNFe>
</NFe>
</nfeProc>`;

  return { xml: xml.trim(), chaveAcesso };
}

function esc(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

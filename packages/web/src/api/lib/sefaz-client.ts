/**
 * Cliente SEFAZ SP — NF-e 4.00
 * Autorização, consulta, cancelamento, inutilização
 * Ambientes: homologação + produção
 */

export type AmbienteSefaz = "homologacao" | "producao";

const ENDPOINTS: Record<AmbienteSefaz, Record<string, string>> = {
  homologacao: {
    autorizacao: "https://homologacao.nfe.fazenda.sp.gov.br/nfeweb/services/NFeAutorizacao4",
    retornoAutorizacao: "https://homologacao.nfe.fazenda.sp.gov.br/nfeweb/services/NFeRetAutorizacao4",
    consulta: "https://homologacao.nfe.fazenda.sp.gov.br/nfeweb/services/NFeConsultaProtocolo4",
    cancelamento: "https://homologacao.nfe.fazenda.sp.gov.br/nfeweb/services/NFeRecepcaoEvento4",
    inutilizacao: "https://homologacao.nfe.fazenda.sp.gov.br/nfeweb/services/NFeInutilizacao4",
    statusServico: "https://homologacao.nfe.fazenda.sp.gov.br/nfeweb/services/NFeStatusServico4",
  },
  producao: {
    autorizacao: "https://nfe.fazenda.sp.gov.br/nfeweb/services/NFeAutorizacao4",
    retornoAutorizacao: "https://nfe.fazenda.sp.gov.br/nfeweb/services/NFeRetAutorizacao4",
    consulta: "https://nfe.fazenda.sp.gov.br/nfeweb/services/NFeConsultaProtocolo4",
    cancelamento: "https://nfe.fazenda.sp.gov.br/nfeweb/services/NFeRecepcaoEvento4",
    inutilizacao: "https://nfe.fazenda.sp.gov.br/nfeweb/services/NFeInutilizacao4",
    statusServico: "https://nfe.fazenda.sp.gov.br/nfeweb/services/NFeStatusServico4",
  },
};

export interface RetornoSefaz {
  sucesso: boolean;
  cStat: string;
  xMotivo: string;
  protocolo?: string;
  dhRecbto?: string;
  xmlRetorno?: string;
  chaveAcesso?: string;
}

function buildSoapEnvelope(servico: string, xmlCorpo: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:nfe="http://www.portalfiscal.inf.br/nfe/wsdl/${servico}">
  <soapenv:Header/>
  <soapenv:Body>
    <nfe:nfeDadosMsg>${xmlCorpo}</nfe:nfeDadosMsg>
  </soapenv:Body>
</soapenv:Envelope>`;
}

function extractTag(xml: string, tag: string): string {
  const m = xml.match(new RegExp(`<${tag}[^>]*>([^<]*)</${tag}>`));
  return m?.[1] ?? "";
}

async function postSoap(url: string, envelope: string, soapAction: string): Promise<string> {
  const resp = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "text/xml;charset=UTF-8",
      "SOAPAction": soapAction,
    },
    body: envelope,
  });
  if (!resp.ok) throw new Error(`SEFAZ HTTP ${resp.status}: ${await resp.text()}`);
  return resp.text();
}

/**
 * Envia NF-e para autorização (lote de 1)
 */
export async function autorizarNFe(
  xmlAssinado: string,
  chaveAcesso: string,
  ambiente: AmbienteSefaz
): Promise<RetornoSefaz> {
  const tpAmb = ambiente === "producao" ? "1" : "2";
  const idLote = Date.now().toString().slice(-15);

  const envioXml = `<enviNFe versao="4.00" xmlns="http://www.portalfiscal.inf.br/nfe">
    <idLote>${idLote}</idLote>
    <indSinc>1</indSinc>
    ${xmlAssinado}
  </enviNFe>`;

  const envelope = buildSoapEnvelope("NFeAutorizacao4", envioXml);

  try {
    const respXml = await postSoap(
      ENDPOINTS[ambiente].autorizacao,
      envelope,
      "http://www.portalfiscal.inf.br/nfe/wsdl/NFeAutorizacao4/nfeAutorizacaoLote"
    );

    const cStat = extractTag(respXml, "cStat");
    const xMotivo = extractTag(respXml, "xMotivo");
    const protocolo = extractTag(respXml, "nProt");
    const dhRecbto = extractTag(respXml, "dhRecbto");

    // cStat 100 = autorizada, 150 = autorizada fora prazo
    const sucesso = cStat === "100" || cStat === "150";

    return { sucesso, cStat, xMotivo, protocolo, dhRecbto, xmlRetorno: respXml, chaveAcesso };
  } catch (e: any) {
    return { sucesso: false, cStat: "999", xMotivo: e.message ?? "Erro de comunicação SEFAZ", chaveAcesso };
  }
}

/**
 * Consulta protocolo de NF-e
 */
export async function consultarNFe(
  chaveAcesso: string,
  ambiente: AmbienteSefaz
): Promise<RetornoSefaz> {
  const tpAmb = ambiente === "producao" ? "1" : "2";
  const consSitNFe = `<consSitNFe versao="4.00" xmlns="http://www.portalfiscal.inf.br/nfe">
    <tpAmb>${tpAmb}</tpAmb>
    <xServ>CONSULTAR</xServ>
    <chNFe>${chaveAcesso}</chNFe>
  </consSitNFe>`;

  const envelope = buildSoapEnvelope("NFeConsultaProtocolo4", consSitNFe);

  try {
    const respXml = await postSoap(
      ENDPOINTS[ambiente].consulta,
      envelope,
      "http://www.portalfiscal.inf.br/nfe/wsdl/NFeConsultaProtocolo4/nfeConsultaNF"
    );
    const cStat = extractTag(respXml, "cStat");
    const xMotivo = extractTag(respXml, "xMotivo");
    const protocolo = extractTag(respXml, "nProt");
    return { sucesso: cStat === "100" || cStat === "150", cStat, xMotivo, protocolo, xmlRetorno: respXml, chaveAcesso };
  } catch (e: any) {
    return { sucesso: false, cStat: "999", xMotivo: e.message ?? "Erro de comunicação SEFAZ", chaveAcesso };
  }
}

/**
 * Cancela NF-e autorizada (prazo máximo 24h após emissão / até 168h em SP)
 */
export async function cancelarNFe(
  chaveAcesso: string,
  protocolo: string,
  justificativa: string,
  cnpjEmitente: string,
  ambiente: AmbienteSefaz
): Promise<RetornoSefaz> {
  const tpAmb = ambiente === "producao" ? "1" : "2";
  const dhEvento = new Date().toISOString().replace(/\.\d+Z$/, "-03:00");
  const nSeqEvento = "1";
  const idEvento = `ID110111${chaveAcesso}${nSeqEvento.padStart(2, "0")}`;

  const detEvento = `<detEvento versao="1.00">
    <descEvento>Cancelamento</descEvento>
    <nProt>${protocolo}</nProt>
    <xJust>${justificativa}</xJust>
  </detEvento>`;

  const evtXml = `<envEvento versao="1.00" xmlns="http://www.portalfiscal.inf.br/nfe">
    <idLote>${Date.now()}</idLote>
    <evento versao="1.00">
      <infEvento Id="${idEvento}">
        <cOrgao>35</cOrgao>
        <tpAmb>${tpAmb}</tpAmb>
        <CNPJ>${cnpjEmitente.replace(/\D/g,"")}</CNPJ>
        <chNFe>${chaveAcesso}</chNFe>
        <dhEvento>${dhEvento}</dhEvento>
        <tpEvento>110111</tpEvento>
        <nSeqEvento>${nSeqEvento}</nSeqEvento>
        <verEvento>1.00</verEvento>
        ${detEvento}
      </infEvento>
    </evento>
  </envEvento>`;

  const envelope = buildSoapEnvelope("NFeRecepcaoEvento4", evtXml);

  try {
    const respXml = await postSoap(
      ENDPOINTS[ambiente].cancelamento,
      envelope,
      "http://www.portalfiscal.inf.br/nfe/wsdl/NFeRecepcaoEvento4/nfeRecepcaoEvento"
    );
    const cStat = extractTag(respXml, "cStat");
    const xMotivo = extractTag(respXml, "xMotivo");
    const protocolo2 = extractTag(respXml, "nProt");
    return { sucesso: cStat === "135", cStat, xMotivo, protocolo: protocolo2, xmlRetorno: respXml, chaveAcesso };
  } catch (e: any) {
    return { sucesso: false, cStat: "999", xMotivo: e.message ?? "Erro de comunicação SEFAZ", chaveAcesso };
  }
}

/**
 * Inutiliza faixa de numeração
 */
export async function inutilizarNFe(
  cnpjEmitente: string,
  serie: string,
  numInicio: number,
  numFim: number,
  justificativa: string,
  ambiente: AmbienteSefaz
): Promise<RetornoSefaz> {
  const tpAmb = ambiente === "producao" ? "1" : "2";
  const cnpj = cnpjEmitente.replace(/\D/g,"");
  const aamm = (() => { const d = new Date(); return `${String(d.getFullYear()).slice(-2)}${String(d.getMonth()+1).padStart(2,"0")}`; })();
  const idInut = `ID35${aamm}${cnpj}55${serie.padStart(3,"0")}${String(numInicio).padStart(9,"0")}${String(numFim).padStart(9,"0")}`;

  const inutXml = `<inutNFe versao="4.00" xmlns="http://www.portalfiscal.inf.br/nfe">
    <infInut Id="${idInut}">
      <tpAmb>${tpAmb}</tpAmb>
      <xServ>INUTILIZAR</xServ>
      <cUF>35</cUF>
      <ano>${aamm.slice(0,2)}</ano>
      <CNPJ>${cnpj}</CNPJ>
      <mod>55</mod>
      <serie>${serie}</serie>
      <nNFIni>${numInicio}</nNFIni>
      <nNFFin>${numFim}</nNFFin>
      <xJust>${justificativa}</xJust>
    </infInut>
  </inutNFe>`;

  const envelope = buildSoapEnvelope("NFeInutilizacao4", inutXml);

  try {
    const respXml = await postSoap(
      ENDPOINTS[ambiente].inutilizacao,
      envelope,
      "http://www.portalfiscal.inf.br/nfe/wsdl/NFeInutilizacao4/nfeInutilizacaoNF"
    );
    const cStat = extractTag(respXml, "cStat");
    const xMotivo = extractTag(respXml, "xMotivo");
    const prot = extractTag(respXml, "nProt");
    return { sucesso: cStat === "102", cStat, xMotivo, protocolo: prot, xmlRetorno: respXml };
  } catch (e: any) {
    return { sucesso: false, cStat: "999", xMotivo: e.message ?? "Erro de comunicação SEFAZ" };
  }
}

/**
 * Verifica status do serviço SEFAZ SP
 */
export async function statusServico(ambiente: AmbienteSefaz): Promise<{ online: boolean; xMotivo: string }> {
  const tpAmb = ambiente === "producao" ? "1" : "2";
  const xml = `<consStatServ versao="4.00" xmlns="http://www.portalfiscal.inf.br/nfe">
    <tpAmb>${tpAmb}</tpAmb>
    <cUF>35</cUF>
    <xServ>STATUS</xServ>
  </consStatServ>`;

  const envelope = buildSoapEnvelope("NFeStatusServico4", xml);
  try {
    const respXml = await postSoap(
      ENDPOINTS[ambiente].statusServico,
      envelope,
      "http://www.portalfiscal.inf.br/nfe/wsdl/NFeStatusServico4/nfeStatusServicoNF"
    );
    const cStat = extractTag(respXml, "cStat");
    const xMotivo = extractTag(respXml, "xMotivo");
    return { online: cStat === "107", xMotivo };
  } catch (e: any) {
    return { online: false, xMotivo: e.message ?? "Sem conexão SEFAZ" };
  }
}

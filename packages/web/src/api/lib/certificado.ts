/**
 * Gerenciamento de Certificados Digitais A1 (.pfx)
 * Parsing, validação, assinatura XML para NF-e SEFAZ
 */
import forge from "node-forge";

export interface CertificadoInfo {
  cnpj: string;
  razaoSocial: string;
  validade: Date;
  serialNumber: string;
  pfxBase64: string;
  senha: string;
}

/**
 * Extrai informações do certificado .pfx
 */
export function parseCertificadoPfx(pfxBase64: string, senha: string): CertificadoInfo {
  const pfxDer = forge.util.decode64(pfxBase64);
  const pfxAsn1 = forge.asn1.fromDer(pfxDer);
  const pfx = forge.pkcs12.pkcs12FromAsn1(pfxAsn1, senha);

  const certBags = pfx.getBags({ bagType: forge.pki.oids.certBag });
  const certBag = certBags[forge.pki.oids.certBag]?.[0];
  if (!certBag?.cert) throw new Error("Certificado não encontrado no .pfx");

  const cert = certBag.cert;
  const subject = cert.subject;

  // Extrai CN e CNPJ do subject
  const cn = subject.getField("CN")?.value ?? "";
  const cnpjMatch = cn.match(/(\d{14})/);
  const cnpj = cnpjMatch ? cnpjMatch[1] : "";
  const razaoSocial = cn.replace(/:.*/, "").trim();

  return {
    cnpj,
    razaoSocial,
    validade: cert.validity.notAfter,
    serialNumber: cert.serialNumber,
    pfxBase64,
    senha,
  };
}

/**
 * Assina XML NF-e com certificado A1
 * Implementa xmldsig conforme manual SEFAZ
 */
export function assinarXmlNfe(xmlString: string, pfxBase64: string, senha: string): string {
  const pfxDer = forge.util.decode64(pfxBase64);
  const pfxAsn1 = forge.asn1.fromDer(pfxDer);
  const pfx = forge.pkcs12.pkcs12FromAsn1(pfxAsn1, senha);

  // Extrai chave privada
  const keyBags = pfx.getBags({ bagType: forge.pki.oids.pkcs8ShroudedKeyBag });
  const keyBag = keyBags[forge.pki.oids.pkcs8ShroudedKeyBag]?.[0];
  if (!keyBag?.key) throw new Error("Chave privada não encontrada no .pfx");
  const privateKey = keyBag.key;

  // Extrai certificado
  const certBags = pfx.getBags({ bagType: forge.pki.oids.certBag });
  const certBag = certBags[forge.pki.oids.certBag]?.[0];
  if (!certBag?.cert) throw new Error("Certificado não encontrado no .pfx");
  const cert = certBag.cert;

  // Certificado X509 em base64
  const certDer = forge.asn1.toDer(forge.pki.certificateToAsn1(cert)).getBytes();
  const certBase64 = forge.util.encode64(certDer);

  // Extrai URI de referência (Id do infNFe)
  const uriMatch = xmlString.match(/Id="(NFe[^"]+)"/);
  if (!uriMatch) throw new Error("Id da NF-e não encontrado no XML");
  const uri = uriMatch[1];

  // Extrai o elemento infNFe para canonicalização
  const infNFeMatch = xmlString.match(/(<infNFe[^>]+Id="[^"]*"[\s\S]*?<\/infNFe>)/);
  if (!infNFeMatch) throw new Error("infNFe não encontrado no XML");
  const infNFeXml = infNFeMatch[1];

  // Hash SHA-1 do infNFe (C14N)
  const md = forge.md.sha1.create();
  md.update(infNFeXml, "utf8");
  const digestValue = forge.util.encode64(md.digest().getBytes());

  // SignedInfo
  const signedInfo = `<SignedInfo xmlns="http://www.w3.org/2000/09/xmldsig#"><CanonicalizationMethod Algorithm="http://www.w3.org/TR/2001/REC-xml-c14n-20010315"/><SignatureMethod Algorithm="http://www.w3.org/2000/09/xmldsig#rsa-sha1"/><Reference URI="#${uri}"><Transforms><Transform Algorithm="http://www.w3.org/2000/09/xmldsig#enveloped-signature"/><Transform Algorithm="http://www.w3.org/TR/2001/REC-xml-c14n-20010315"/></Transforms><DigestMethod Algorithm="http://www.w3.org/2000/09/xmldsig#sha1"/><DigestValue>${digestValue}</DigestValue></Reference></SignedInfo>`;

  // Assina o SignedInfo
  const mdSign = forge.md.sha1.create();
  mdSign.update(signedInfo, "utf8");
  const signatureBytes = (privateKey as forge.pki.rsa.PrivateKey).sign(mdSign);
  const signatureValue = forge.util.encode64(signatureBytes);

  // Monta bloco Signature
  const signatureBlock = `<Signature xmlns="http://www.w3.org/2000/09/xmldsig#">${signedInfo}<SignatureValue>${signatureValue}</SignatureValue><KeyInfo><X509Data><X509Certificate>${certBase64}</X509Certificate></X509Data></KeyInfo></Signature>`;

  // Injeta assinatura antes do fechamento de infNFe... depois do infNFe, dentro de NFe
  return xmlString.replace("</infNFe>", `</infNFe>${signatureBlock}`);
}

/**
 * Verifica validade do certificado
 */
export function verificarValidade(pfxBase64: string, senha: string): { valido: boolean; diasRestantes: number; validade: Date } {
  const info = parseCertificadoPfx(pfxBase64, senha);
  const agora = new Date();
  const diasRestantes = Math.floor((info.validade.getTime() - agora.getTime()) / (1000 * 60 * 60 * 24));
  return { valido: diasRestantes > 0, diasRestantes, validade: info.validade };
}

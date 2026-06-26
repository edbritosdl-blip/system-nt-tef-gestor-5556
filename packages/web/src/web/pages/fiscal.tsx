import { useState, useEffect, useCallback } from "react";
import {
  FileText, Plus, CheckCircle, XCircle, Clock,
  ArrowCounterClockwise, DownloadSimple,
  Receipt, ArrowsCounterClockwise, Truck, Link,
  Gear, Lightning, HandPointing, Warning,
  ArrowBendUpLeft, ArrowUUpLeft, Package, Printer,
  CheckSquare, Square, ListChecks, Buildings, Scroll,
  FilePdf, FileCode,
} from "@phosphor-icons/react";
import { downloadDANFE, downloadXML, type DadosNFe, type XmlNFeParams } from "../lib/danfe";

type NFeEmitida = {
  id: number;
  numero: string;
  serie: string;
  tipoOperacao: string;
  naturezaOperacao: string;
  cfop: string;
  ambiente: string;
  emitenteCnpj: string;
  destinatarioCnpj: string;
  destinatarioRazao: string;
  destinatarioUf: string;
  valorTotal: number;
  valorProdutos: number;
  status: string;
  codigoStatus?: string;
  motivoStatus?: string;
  chaveAcesso?: string;
  protocoloAutorizacao?: string;
  nfeOrigemId?: number;
  createdAt: string;
};

type ConfigFiscal = {
  cnpjEmitente: string;
  retornoSimbolicoModo: "auto" | "manual";
  retornoSimbolicoAutoEmitir: boolean;
  ambientePadrao: string;
  seriePadrao: string;
  observacaoPadraoRetorno: string;
};

const STATUS_LABEL: Record<string, { label: string; color: string }> = {
  rascunho:    { label: "Rascunho",    color: "#888" },
  enviando:    { label: "Enviando…",   color: "#E87722" },
  autorizada:  { label: "Autorizada",  color: "#2D5016" },
  rejeitada:   { label: "Rejeitada",   color: "#c0392b" },
  cancelada:   { label: "Cancelada",   color: "#7f8c8d" },
  inutilizada: { label: "Inutilizada", color: "#7f8c8d" },
  denegada:    { label: "Denegada",    color: "#c0392b" },
};

const TIPO_LABEL: Record<string, string> = {
  remessa:            "Remessa Armazenagem",
  retorno_simbolico:  "Retorno Simbólico",
  transferencia:      "Transferência",
  complementar_frete: "Complementar Frete",
};

const CFOP_OPTIONS = [
  { value: "5.906", label: "5.906 — Retorno físico de mercadoria depositada em armazém geral (intraestadual)" },
  { value: "5.907", label: "5.907 — Retorno simbólico de armazém geral (intraestadual)" },
];

const CFOP_REMESSA_OPTIONS = [
  { value: "5.905", label: "5.905 — Remessa armazenagem (intraestadual)" },
  { value: "6.905", label: "6.905 — Remessa armazenagem (interestadual)" },
];

const CFOP_NATUREZA: Record<string, string> = {
  "5.906": "RETORNO FÍSICO DE MERCADORIA DEPOSITADA EM ARMAZÉM GERAL — 3PL",
  "5.907": "OUTRAS SAIDAS - RETORNO SIMBOLICO DE ARMAZEM-GERAL",
  "5.905": "Remessa de Mercadoria para Depósito em Armazém Geral — 3PL",
  "6.905": "Remessa Interestadual de Mercadoria para Depósito em Armazém Geral — 3PL",
};

const UFS = ["SP","RJ","MG","RS","PR","SC","BA","GO","ES","CE","PE","AM","PA","DF","MT","MS","RN","AL","PB","PI","SE","RO","TO","AC","AP","RR","MA"];

export default function FiscalPage() {
  const [nfes, setNfes] = useState<NFeEmitida[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<"lista" | "emitir" | "retorno-simbolico" | "vinculos" | "config">("lista");
  const [filtroStatus, setFiltroStatus] = useState("");
  const [filtroTipo, setFiltroTipo] = useState("");
  const [filtroAmbiente, setFiltroAmbiente] = useState("homologacao");
  const [sefazStatus, setSefazStatus] = useState<{ online: boolean; xMotivo: string } | null>(null);
  const [cancelModal, setCancelModal] = useState<{ id: number; numero: string } | null>(null);
  const [justificativa, setJustificativa] = useState("");
  const [actionLoading, setActionLoading] = useState<number | null>(null);
  const [toast, setToast] = useState<{ msg: string; tipo: "ok" | "erro" | "info" } | null>(null);

  // Retorno simbólico manual modal
  const [retornoModal, setRetornoModal] = useState<NFeEmitida | null>(null);
  const [retornoLoading, setRetornoLoading] = useState(false);

  // Configuração fiscal
  const [config, setConfig] = useState<ConfigFiscal>({
    cnpjEmitente: "",
    retornoSimbolicoModo: "manual",
    retornoSimbolicoAutoEmitir: false,
    ambientePadrao: "homologacao",
    seriePadrao: "001",
    observacaoPadraoRetorno: "",
  });
  const [configCnpjInput, setConfigCnpjInput] = useState("");
  const [configSaving, setConfigSaving] = useState(false);

  // Form emitir
  const [form, setForm] = useState({
    depositanteId: "",
    tipoOperacao: "remessa",
    cfop: "5.905",
    naturezaOperacao: "Remessa de Mercadoria para Depósito em Armazém Geral — 3PL",
    ambiente: "homologacao",
    serie: "001",
    emitenteCnpj: "",
    emitenteRazao: "",
    emitenteIe: "",
    destinatarioCnpj: "",
    destinatarioRazao: "",
    destinatarioUf: "SP",
    observacao: "",
  });
  const [itensForm, setItensForm] = useState([
    { codigo: "", descricao: "", ncm: "", unidade: "UN", quantidade: 1, valorUnitario: 0, valorTotal: 0 }
  ]);

  const showToast = (msg: string, tipo: "ok" | "erro" | "info" = "ok") => {
    setToast({ msg, tipo });
    setTimeout(() => setToast(null), 5000);
  };

  useEffect(() => { fetchNfes(); checkSefaz(); }, [filtroStatus, filtroTipo, filtroAmbiente]);

  // Auto-preenche emitente quando depositante muda
  useEffect(() => {
    if (!form.depositanteId) return;
    (async () => {
      try {
        // 1. Busca dados do depositante
        const depRes = await fetch(`/api/depositantes/${form.depositanteId}`, { credentials: "include" });
        if (!depRes.ok) return;
        const depData = await depRes.json();
        const dep = depData.depositante ?? depData;

        // Se usarGestoraComoEmitente === false, limpa campos emitente (usuário preenche manualmente)
        if (dep.usarGestoraComoEmitente === false) {
          setForm(v => ({ ...v, emitenteCnpj: "", emitenteRazao: "", emitenteIe: "" }));
          return;
        }

        // 2. Determina qual gestora usar: específica do depositante ou global (localStorage)
        const gestoraIdToUse = dep.empresaGestoraId ?? (() => {
          const stored = localStorage.getItem("nt_tef_gestora_id");
          return stored ? Number(stored) : null;
        })();

        if (!gestoraIdToUse) return;

        // 3. Busca dados da gestora
        const gRes = await fetch(`/api/empresas-grupo/${gestoraIdToUse}`, { credentials: "include" });
        if (!gRes.ok) return;
        const gData = await gRes.json();
        const gestora = gData.empresa ?? gData;

        setForm(v => ({
          ...v,
          emitenteCnpj: gestora.cnpj ?? v.emitenteCnpj,
          emitenteRazao: gestora.razaoSocial ?? v.emitenteRazao,
          emitenteIe: gestora.ie ?? v.emitenteIe,
        }));
      } catch (_) { /* silencioso */ }
    })();
  }, [form.depositanteId]);

  async function fetchNfes() {
    setLoading(true);
    const params = new URLSearchParams();
    if (filtroStatus) params.set("status", filtroStatus);
    if (filtroTipo) params.set("tipo", filtroTipo);
    if (filtroAmbiente) params.set("ambiente", filtroAmbiente);
    const res = await fetch(`/api/fiscal?${params}`);
    const data = await res.json();
    setNfes(Array.isArray(data) ? data : []);
    setLoading(false);
  }

  async function checkSefaz() {
    try {
      const res = await fetch(`/api/fiscal/status-sefaz?ambiente=${filtroAmbiente}`);
      setSefazStatus(await res.json());
    } catch { setSefazStatus({ online: false, xMotivo: "Sem conexão" }); }
  }

  async function emitirNFe(id: number) {
    setActionLoading(id);
    const res = await fetch(`/api/fiscal/${id}/emitir`, { method: "POST" });
    const data = await res.json();
    setActionLoading(null);
    if (data.sucesso) {
      let msg = `NF-e ${data.chaveAcesso?.slice(-9)} autorizada! Protocolo: ${data.protocolo}`;
      if (data.retornoSimbolicoGerado) {
        const ret = data.retornoSimbolicoGerado;
        if (ret.autoEmitido) {
          msg += ` | ✔ Retorno Simbólico nº ${ret.numero} emitido automaticamente!`;
        } else {
          msg += ` | ⚡ Retorno Simbólico nº ${ret.numero} criado como rascunho (revise e emita).`;
        }
      }
      showToast(msg, "ok");
    } else {
      showToast(`Rejeitada SEFAZ cStat ${data.cStat}: ${data.xMotivo}`, "erro");
    }
    fetchNfes();
  }

  async function cancelarNFe() {
    if (!cancelModal) return;
    if (justificativa.length < 15) return showToast("Justificativa mínima 15 caracteres", "erro");
    setActionLoading(cancelModal.id);
    const res = await fetch(`/api/fiscal/${cancelModal.id}/cancelar`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ justificativa }),
    });
    const data = await res.json();
    setActionLoading(null);
    setCancelModal(null);
    setJustificativa("");
    if (data.sucesso) showToast("NF-e cancelada com sucesso", "ok");
    else showToast(`Erro cancelamento cStat ${data.cStat}: ${data.xMotivo}`, "erro");
    fetchNfes();
  }

  async function gerarRetornoSimbolicoManual(nfe: NFeEmitida) {
    setRetornoLoading(true);
    // Emitente = gestora (armazém geral, quem emite a NRS)
    // Destinatário = depositante (quem recebe o retorno simbólico)
    const payload = {
      emitenteCnpj: nfe.emitenteCnpj,        // CNPJ da gestora/armazém geral
      emitenteRazao: nfe.emitenteRazao,       // Razão social da gestora
      destinatarioCnpj: nfe.destinatarioCnpj, // CNPJ do depositante
      destinatarioRazao: nfe.destinatarioRazao, // Razão social do depositante
      cfop: "5.907",
      naturezaOperacao: "OUTRAS SAIDAS - RETORNO SIMBOLICO DE ARMAZEM-GERAL",
      ambiente: nfe.ambiente,
      serie: nfe.serie,
      ufDestino: nfe.destinatarioUf,
    };
    const res = await fetch(`/api/fiscal/gerar-retorno-simbolico/${nfe.id}`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    setRetornoLoading(false);
    setRetornoModal(null);
    if (res.ok) {
      showToast(`Retorno Simbólico nº ${data.nfeRetorno?.numero} criado como rascunho. Acesse a listagem para emitir.`, "info");
      fetchNfes();
    } else {
      showToast(data.error ?? "Erro ao gerar retorno simbólico", "erro");
    }
  }

  async function downloadXml(id: number, tipo = "autorizado") {
    const res = await fetch(`/api/fiscal/${id}/xml?tipo=${tipo}`);
    if (!res.ok) return showToast("XML não disponível", "erro");
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a"); a.href = url;
    a.download = `NF-e_${id}_${tipo}.xml`; a.click();
    URL.revokeObjectURL(url);
  }

  function addItem() {
    setItensForm([...itensForm, { codigo: "", descricao: "", ncm: "", unidade: "UN", quantidade: 1, valorUnitario: 0, valorTotal: 0 }]);
  }

  function updateItem(idx: number, field: string, value: any) {
    setItensForm(itensForm.map((item, i) => {
      if (i !== idx) return item;
      const novo = { ...item, [field]: value };
      if (field === "quantidade" || field === "valorUnitario") {
        novo.valorTotal = parseFloat((novo.quantidade * novo.valorUnitario).toFixed(2));
      }
      return novo;
    }));
  }

  async function salvarRascunho() {
    const payload = {
      ...form,
      depositanteId: Number(form.depositanteId),
      valorProdutos: itensForm.reduce((s, i) => s + i.valorTotal, 0),
      itens: itensForm,
    };
    const res = await fetch("/api/fiscal", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (res.ok) { showToast("Rascunho salvo!", "ok"); setTab("lista"); fetchNfes(); }
    else showToast("Erro ao salvar rascunho", "erro");
  }

  async function loadConfig(cnpj: string) {
    if (!cnpj) return;
    const res = await fetch(`/api/fiscal-config/${encodeURIComponent(cnpj)}`);
    if (res.ok) {
      const data = await res.json();
      setConfig({ ...data, cnpjEmitente: cnpj });
    }
  }

  async function saveConfig() {
    if (!config.cnpjEmitente) return showToast("Informe o CNPJ do emitente", "erro");
    setConfigSaving(true);
    const res = await fetch(`/api/fiscal-config/${encodeURIComponent(config.cnpjEmitente)}`, {
      method: "PUT", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(config),
    });
    setConfigSaving(false);
    if (res.ok) showToast("Configurações salvas com sucesso!", "ok");
    else showToast("Erro ao salvar configurações", "erro");
  }

  const totalItens = itensForm.reduce((s, i) => s + i.valorTotal, 0);

  // nfes de remessa autorizadas sem retorno simbólico ainda
  const remessasSemRetorno = nfes.filter(
    n => n.tipoOperacao === "remessa" && n.status === "autorizada" &&
         !nfes.some(r => r.tipoOperacao === "retorno_simbolico" && r.nfeOrigemId === n.id)
  );

  const toastColor = toast?.tipo === "ok" ? "#2D5016" : toast?.tipo === "info" ? "#1565C0" : "#c0392b";

  return (
    <div style={{ padding: "24px" }}>
      {/* Toast */}
      {toast && (
        <div style={{
          position: "fixed", top: 24, right: 24, zIndex: 9999,
          background: toastColor, color: "#fff",
          padding: "12px 20px", borderRadius: 8,
          boxShadow: "0 4px 16px rgba(0,0,0,0.3)", maxWidth: 500,
        }}>{toast.msg}</div>
      )}

      {/* Header */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 24 }}>
        <div>
          <h1 style={{ margin: 0, fontSize: 24, fontWeight: 700, color: "#3D1F00" }}>
            <Receipt size={28} style={{ marginRight: 10, verticalAlign: "middle" }} />
            Fiscal 3PL — NF-e
          </h1>
          <p style={{ margin: "4px 0 0", color: "#888", fontSize: 13 }}>
            Emissão, retorno simbólico, transferência e cancelamento
          </p>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <div style={{
            display: "flex", alignItems: "center", gap: 6,
            background: sefazStatus?.online ? "#e8f5e9" : "#fce4e4",
            border: `1px solid ${sefazStatus?.online ? "#2D5016" : "#c0392b"}`,
            borderRadius: 8, padding: "6px 14px", fontSize: 13,
          }}>
            <div style={{ width: 8, height: 8, borderRadius: "50%", background: sefazStatus?.online ? "#2D5016" : "#c0392b" }} />
            <span style={{ color: sefazStatus?.online ? "#2D5016" : "#c0392b" }}>
              SEFAZ SP {sefazStatus?.online ? "Online" : "Offline"}
            </span>
          </div>
          <button onClick={() => setTab("emitir")}
            style={{ background: "#E87722", color: "#fff", border: "none", borderRadius: 8, padding: "10px 18px", cursor: "pointer", fontWeight: 600, display: "flex", alignItems: "center", gap: 6 }}>
            <Plus size={18} /> Nova NF-e
          </button>
        </div>
      </div>

      {/* Alerta remessas sem retorno (modo manual) */}
      {remessasSemRetorno.length > 0 && (
        <div style={{ background: "#fff8e1", border: "1px solid #ffe082", borderRadius: 8, padding: "10px 16px", marginBottom: 20, display: "flex", alignItems: "center", gap: 10, fontSize: 13 }}>
          <Warning size={20} color="#E87722" />
          <span style={{ color: "#856404" }}>
            <strong>{remessasSemRetorno.length} remessa(s) autorizada(s)</strong> aguardam retorno simbólico.
            {" "}<button onClick={() => setTab("lista")} style={{ background: "none", border: "none", color: "#E87722", cursor: "pointer", textDecoration: "underline", padding: 0 }}>Ver na listagem</button>
          </span>
        </div>
      )}

      {/* Tabs */}
      <div style={{ display: "flex", gap: 4, marginBottom: 24, borderBottom: "2px solid #eee", flexWrap: "wrap" }}>
        {(["lista", "emitir", "retorno-simbolico", "vinculos", "config"] as const).map(t => {
          const labels: Record<string, string> = {
            lista: "NF-e Emitidas",
            emitir: "Nova NF-e",
            "retorno-simbolico": "Retorno Simbólico",
            vinculos: "Vínculos Retorno",
            config: "Configurações",
          };
          const icons: Record<string, JSX.Element> = {
            lista: <FileText size={15} />,
            emitir: <Plus size={15} />,
            "retorno-simbolico": <ArrowUUpLeft size={15} />,
            vinculos: <Link size={15} />,
            config: <Gear size={15} />,
          };
          return (
            <button key={t} onClick={() => setTab(t)} style={{
              background: "none", border: "none", padding: "8px 18px", cursor: "pointer",
              fontWeight: tab === t ? 700 : 400,
              color: tab === t ? "#E87722" : "#666",
              borderBottom: tab === t ? "2px solid #E87722" : "2px solid transparent",
              marginBottom: -2, fontSize: 14, display: "flex", alignItems: "center", gap: 6,
            }}>
              {icons[t]} {labels[t]}
              {t === "lista" && remessasSemRetorno.length > 0 && (
                <span style={{ background: "#E87722", color: "#fff", borderRadius: 10, padding: "1px 7px", fontSize: 11, fontWeight: 700 }}>
                  {remessasSemRetorno.length}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* ── ABA LISTA ── */}
      {tab === "lista" && (
        <>
          <div style={{ display: "flex", gap: 12, marginBottom: 20, flexWrap: "wrap" }}>
            <select value={filtroAmbiente} onChange={e => setFiltroAmbiente(e.target.value)}
              style={{ padding: "8px 12px", borderRadius: 6, border: "1px solid #ddd", fontSize: 13 }}>
              <option value="homologacao">Homologação</option>
              <option value="producao">Produção</option>
            </select>
            <select value={filtroTipo} onChange={e => setFiltroTipo(e.target.value)}
              style={{ padding: "8px 12px", borderRadius: 6, border: "1px solid #ddd", fontSize: 13 }}>
              <option value="">Todos os tipos</option>
              <option value="remessa">Remessa</option>
              <option value="retorno_simbolico">Retorno Simbólico</option>
              <option value="transferencia">Transferência</option>
            </select>
            <select value={filtroStatus} onChange={e => setFiltroStatus(e.target.value)}
              style={{ padding: "8px 12px", borderRadius: 6, border: "1px solid #ddd", fontSize: 13 }}>
              <option value="">Todos os status</option>
              <option value="rascunho">Rascunho</option>
              <option value="autorizada">Autorizada</option>
              <option value="rejeitada">Rejeitada</option>
              <option value="cancelada">Cancelada</option>
            </select>
            <button onClick={fetchNfes} style={{ padding: "8px 14px", borderRadius: 6, border: "1px solid #ddd", background: "#fff", cursor: "pointer" }}>
              <ArrowsCounterClockwise size={16} />
            </button>
          </div>

          {loading ? (
            <div style={{ textAlign: "center", padding: 48, color: "#888" }}>Carregando…</div>
          ) : nfes.length === 0 ? (
            <div style={{ textAlign: "center", padding: 64 }}>
              <Receipt size={48} color="#ddd" />
              <p style={{ color: "#aaa", marginTop: 12 }}>Nenhuma NF-e emitida ainda.</p>
              <button onClick={() => setTab("emitir")}
                style={{ background: "#E87722", color: "#fff", border: "none", borderRadius: 8, padding: "10px 20px", cursor: "pointer", marginTop: 8 }}>
                Criar primeira NF-e
              </button>
            </div>
          ) : (
            <div style={{ background: "#fff", borderRadius: 10, border: "1px solid #eee", overflow: "hidden" }}>
              <table style={{ width: "100%", borderCollapse: "collapse" }}>
                <thead>
                  <tr style={{ background: "#fafafa" }}>
                    {["Nº/Série", "Tipo / CFOP", "Destinatário", "Valor", "Ambiente", "Status", "Ações"].map(h => (
                      <th key={h} style={{ padding: "10px 14px", textAlign: "left", fontSize: 12, color: "#888", fontWeight: 600, borderBottom: "1px solid #eee" }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {nfes.map(nfe => {
                    const st = STATUS_LABEL[nfe.status] ?? { label: nfe.status, color: "#888" };
                    const isRemessaAutSemRetorno =
                      nfe.tipoOperacao === "remessa" &&
                      nfe.status === "autorizada" &&
                      !nfes.some(r => r.tipoOperacao === "retorno_simbolico" && r.nfeOrigemId === nfe.id);

                    return (
                      <tr key={nfe.id} style={{ borderBottom: "1px solid #f5f5f5", background: isRemessaAutSemRetorno ? "#fffef5" : undefined }}>
                        <td style={{ padding: "12px 14px" }}>
                          <div style={{ fontWeight: 600, color: "#3D1F00" }}>{nfe.numero}/{nfe.serie}</div>
                          {nfe.chaveAcesso && <div style={{ fontSize: 10, color: "#aaa", fontFamily: "monospace" }}>{nfe.chaveAcesso.slice(0,20)}…</div>}
                        </td>
                        <td style={{ padding: "12px 14px" }}>
                          <div style={{ fontSize: 12, fontWeight: 600 }}>{TIPO_LABEL[nfe.tipoOperacao] ?? nfe.tipoOperacao}</div>
                          <div style={{ fontSize: 11, color: "#888" }}>CFOP {nfe.cfop}</div>
                        </td>
                        <td style={{ padding: "12px 14px" }}>
                          <div style={{ fontSize: 13 }}>{nfe.destinatarioRazao}</div>
                          <div style={{ fontSize: 11, color: "#aaa" }}>{nfe.destinatarioCnpj}</div>
                        </td>
                        <td style={{ padding: "12px 14px", fontWeight: 600 }}>
                          R$ {(nfe.valorTotal ?? 0).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
                        </td>
                        <td style={{ padding: "12px 14px" }}>
                          <span style={{
                            background: nfe.ambiente === "producao" ? "#fff3cd" : "#e8f4f8",
                            color: nfe.ambiente === "producao" ? "#856404" : "#0c5460",
                            borderRadius: 4, padding: "2px 8px", fontSize: 11, fontWeight: 600,
                          }}>{nfe.ambiente === "producao" ? "PRODUÇÃO" : "HOMOLOGAÇÃO"}</span>
                        </td>
                        <td style={{ padding: "12px 14px" }}>
                          <span style={{
                            background: st.color + "20", color: st.color,
                            borderRadius: 4, padding: "3px 10px", fontSize: 12, fontWeight: 600,
                          }}>{st.label}</span>
                          {nfe.motivoStatus && <div style={{ fontSize: 10, color: "#aaa", marginTop: 2 }}>cStat {nfe.codigoStatus}</div>}
                        </td>
                        <td style={{ padding: "12px 14px" }}>
                          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                            {nfe.status === "rascunho" && (
                              <button onClick={() => emitirNFe(nfe.id)} disabled={actionLoading === nfe.id}
                                style={{ background: "#2D5016", color: "#fff", border: "none", borderRadius: 6, padding: "5px 10px", cursor: "pointer", fontSize: 12 }}>
                                {actionLoading === nfe.id ? "…" : "Emitir"}
                              </button>
                            )}
                            {nfe.status === "rejeitada" && (
                              <button onClick={() => emitirNFe(nfe.id)} disabled={actionLoading === nfe.id}
                                style={{ background: "#E87722", color: "#fff", border: "none", borderRadius: 6, padding: "5px 10px", cursor: "pointer", fontSize: 12 }}>
                                {actionLoading === nfe.id ? "…" : "Reenviar"}
                              </button>
                            )}
                            {nfe.status === "autorizada" && (
                              <button onClick={() => setCancelModal({ id: nfe.id, numero: nfe.numero })}
                                style={{ background: "#fce4e4", color: "#c0392b", border: "none", borderRadius: 6, padding: "5px 10px", cursor: "pointer", fontSize: 12 }}>
                                Cancelar
                              </button>
                            )}
                            {/* Botão Retorno Simbólico Manual — só aparece para remessas autorizadas sem retorno */}
                            {isRemessaAutSemRetorno && (
                              <button
                                onClick={() => setRetornoModal(nfe)}
                                title="Gerar Retorno Simbólico manualmente"
                                style={{
                                  background: "#fff8e1", color: "#856404",
                                  border: "1px solid #ffe082", borderRadius: 6,
                                  padding: "5px 10px", cursor: "pointer", fontSize: 12,
                                  display: "flex", alignItems: "center", gap: 4,
                                }}>
                                <ArrowBendUpLeft size={13} /> Ret. Simbólico
                              </button>
                            )}
                            {["autorizada", "cancelada"].includes(nfe.status) && (
                              <button onClick={() => downloadXml(nfe.id, nfe.status === "cancelada" ? "cancelamento" : "autorizado")}
                                style={{ background: "#f0f0f0", color: "#333", border: "none", borderRadius: 6, padding: "5px 10px", cursor: "pointer", fontSize: 12, display: "flex", alignItems: "center", gap: 4 }}>
                                <DownloadSimple size={13} /> XML
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {/* ── ABA EMITIR ── */}
      {tab === "emitir" && (
        <div style={{ maxWidth: 860 }}>
          <h3 style={{ margin: "0 0 20px", color: "#3D1F00" }}>Nova NF-e</h3>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 16, marginBottom: 20 }}>
            <div>
              <label style={{ fontSize: 12, color: "#666", display: "block", marginBottom: 4 }}>Tipo de Operação *</label>
              <select value={form.tipoOperacao} onChange={e => {
                  const tipo = e.target.value;
                  const opts = tipo === "remessa" ? CFOP_REMESSA_OPTIONS : CFOP_OPTIONS;
                  const novoCfop = opts[0].value;
                  const novaNatureza = CFOP_NATUREZA[novoCfop] ?? "";
                  setForm({ ...form, tipoOperacao: tipo, cfop: novoCfop, naturezaOperacao: novaNatureza });
                }}
                style={{ width: "100%", padding: "9px 12px", borderRadius: 6, border: "1px solid #ddd", fontSize: 13 }}>
                <option value="remessa">Remessa Armazenagem</option>
                <option value="retorno_simbolico">Retorno Simbólico</option>
                <option value="transferencia">Transferência</option>
                <option value="complementar_frete">Complementar Frete</option>
              </select>
            </div>
            <div>
              <label style={{ fontSize: 12, color: "#666", display: "block", marginBottom: 4 }}>CFOP *</label>
              <select value={form.cfop} onChange={e => {
                  const cfop = e.target.value;
                  const natureza = CFOP_NATUREZA[cfop];
                  setForm({ ...form, cfop, ...(natureza ? { naturezaOperacao: natureza } : {}) });
                }}
                style={{ width: "100%", padding: "9px 12px", borderRadius: 6, border: "1px solid #ddd", fontSize: 13 }}>
                {(form.tipoOperacao === "remessa" ? CFOP_REMESSA_OPTIONS : CFOP_OPTIONS).map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            </div>
            <div>
              <label style={{ fontSize: 12, color: "#666", display: "block", marginBottom: 4 }}>Ambiente *</label>
              <select value={form.ambiente} onChange={e => setForm({ ...form, ambiente: e.target.value })}
                style={{ width: "100%", padding: "9px 12px", borderRadius: 6, border: "1px solid #ddd", fontSize: 13 }}>
                <option value="homologacao">Homologação</option>
                <option value="producao">Produção</option>
              </select>
            </div>
          </div>

          <div style={{ marginBottom: 16 }}>
            <label style={{ fontSize: 12, color: "#666", display: "block", marginBottom: 4 }}>Natureza da Operação *</label>
            <input value={form.naturezaOperacao} onChange={e => setForm({ ...form, naturezaOperacao: e.target.value })}
              style={{ width: "100%", padding: "9px 12px", borderRadius: 6, border: "1px solid #ddd", fontSize: 13, boxSizing: "border-box" }} />
          </div>

          <div style={{ background: "#fafafa", borderRadius: 8, padding: 16, marginBottom: 16 }}>
            <h4 style={{ margin: "0 0 12px", color: "#3D1F00", fontSize: 14 }}>Emitente (Operador Logístico)</h4>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 2fr 1fr", gap: 12 }}>
              <div>
                <label style={{ fontSize: 12, color: "#666", display: "block", marginBottom: 4 }}>CNPJ *</label>
                <input value={form.emitenteCnpj} onChange={e => setForm({ ...form, emitenteCnpj: e.target.value })} placeholder="00.000.000/0000-00"
                  style={{ width: "100%", padding: "8px 12px", borderRadius: 6, border: "1px solid #ddd", fontSize: 13, boxSizing: "border-box" }} />
              </div>
              <div>
                <label style={{ fontSize: 12, color: "#666", display: "block", marginBottom: 4 }}>Razão Social *</label>
                <input value={form.emitenteRazao} onChange={e => setForm({ ...form, emitenteRazao: e.target.value })}
                  style={{ width: "100%", padding: "8px 12px", borderRadius: 6, border: "1px solid #ddd", fontSize: 13, boxSizing: "border-box" }} />
              </div>
              <div>
                <label style={{ fontSize: 12, color: "#666", display: "block", marginBottom: 4 }}>IE</label>
                <input value={form.emitenteIe} onChange={e => setForm({ ...form, emitenteIe: e.target.value })} placeholder="Inscr. Estadual"
                  style={{ width: "100%", padding: "8px 12px", borderRadius: 6, border: "1px solid #ddd", fontSize: 13, boxSizing: "border-box" }} />
              </div>
            </div>
          </div>

          <div style={{ background: "#fafafa", borderRadius: 8, padding: 16, marginBottom: 16 }}>
            <h4 style={{ margin: "0 0 12px", color: "#3D1F00", fontSize: 14 }}>Destinatário</h4>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 2fr 1fr", gap: 12 }}>
              <div>
                <label style={{ fontSize: 12, color: "#666", display: "block", marginBottom: 4 }}>CNPJ *</label>
                <input value={form.destinatarioCnpj} onChange={e => setForm({ ...form, destinatarioCnpj: e.target.value })} placeholder="00.000.000/0000-00"
                  style={{ width: "100%", padding: "8px 12px", borderRadius: 6, border: "1px solid #ddd", fontSize: 13, boxSizing: "border-box" }} />
              </div>
              <div>
                <label style={{ fontSize: 12, color: "#666", display: "block", marginBottom: 4 }}>Razão Social *</label>
                <input value={form.destinatarioRazao} onChange={e => setForm({ ...form, destinatarioRazao: e.target.value })}
                  style={{ width: "100%", padding: "8px 12px", borderRadius: 6, border: "1px solid #ddd", fontSize: 13, boxSizing: "border-box" }} />
              </div>
              <div>
                <label style={{ fontSize: 12, color: "#666", display: "block", marginBottom: 4 }}>UF *</label>
                <select value={form.destinatarioUf} onChange={e => setForm({ ...form, destinatarioUf: e.target.value })}
                  style={{ width: "100%", padding: "8px 12px", borderRadius: 6, border: "1px solid #ddd", fontSize: 13 }}>
                  {UFS.map(uf => <option key={uf} value={uf}>{uf}</option>)}
                </select>
              </div>
            </div>
          </div>

          {/* Itens */}
          <div style={{ marginBottom: 20 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
              <h4 style={{ margin: 0, color: "#3D1F00", fontSize: 14 }}>Itens da NF-e</h4>
              <button onClick={addItem} style={{ background: "#E87722", color: "#fff", border: "none", borderRadius: 6, padding: "6px 12px", cursor: "pointer", fontSize: 12, display: "flex", alignItems: "center", gap: 4 }}>
                <Plus size={14} /> Adicionar item
              </button>
            </div>
            {itensForm.map((item, idx) => (
              <div key={idx} style={{ display: "grid", gridTemplateColumns: "1fr 2fr 1fr 80px 110px 110px 110px auto", gap: 8, marginBottom: 8, alignItems: "end" }}>
                <input placeholder="Código" value={item.codigo} onChange={e => updateItem(idx, "codigo", e.target.value)}
                  style={{ padding: "7px 10px", borderRadius: 6, border: "1px solid #ddd", fontSize: 12 }} />
                <input placeholder="Descrição" value={item.descricao} onChange={e => updateItem(idx, "descricao", e.target.value)}
                  style={{ padding: "7px 10px", borderRadius: 6, border: "1px solid #ddd", fontSize: 12 }} />
                <input placeholder="NCM" value={item.ncm} onChange={e => updateItem(idx, "ncm", e.target.value)}
                  style={{ padding: "7px 10px", borderRadius: 6, border: "1px solid #ddd", fontSize: 12 }} />
                <input placeholder="UN" value={item.unidade} onChange={e => updateItem(idx, "unidade", e.target.value)}
                  style={{ padding: "7px 10px", borderRadius: 6, border: "1px solid #ddd", fontSize: 12 }} />
                <input type="number" placeholder="Qtd" value={item.quantidade} onChange={e => updateItem(idx, "quantidade", Number(e.target.value))}
                  style={{ padding: "7px 10px", borderRadius: 6, border: "1px solid #ddd", fontSize: 12 }} />
                <input type="number" placeholder="Vl. Unit." value={item.valorUnitario} onChange={e => updateItem(idx, "valorUnitario", Number(e.target.value))}
                  style={{ padding: "7px 10px", borderRadius: 6, border: "1px solid #ddd", fontSize: 12 }} />
                <input readOnly value={`R$ ${item.valorTotal.toFixed(2)}`}
                  style={{ padding: "7px 10px", borderRadius: 6, border: "1px solid #eee", fontSize: 12, background: "#f9f9f9" }} />
                <button onClick={() => setItensForm(itensForm.filter((_, i) => i !== idx))}
                  style={{ background: "#fce4e4", color: "#c0392b", border: "none", borderRadius: 6, padding: "7px 10px", cursor: "pointer" }}>×</button>
              </div>
            ))}
            <div style={{ textAlign: "right", fontWeight: 700, color: "#3D1F00", marginTop: 8 }}>
              Total: R$ {totalItens.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
            </div>
          </div>

          <div style={{ marginBottom: 16 }}>
            <label style={{ fontSize: 12, color: "#666", display: "block", marginBottom: 4 }}>Observação / Inf. Adicionais</label>
            <textarea value={form.observacao} onChange={e => setForm({ ...form, observacao: e.target.value })} rows={3}
              style={{ width: "100%", padding: "9px 12px", borderRadius: 6, border: "1px solid #ddd", fontSize: 13, boxSizing: "border-box", resize: "vertical" }} />
          </div>

          <div style={{ display: "flex", gap: 12 }}>
            <button onClick={salvarRascunho}
              style={{ background: "#E87722", color: "#fff", border: "none", borderRadius: 8, padding: "11px 24px", cursor: "pointer", fontWeight: 600 }}>
              Salvar Rascunho
            </button>
            <button onClick={() => setTab("lista")}
              style={{ background: "#f5f5f5", color: "#333", border: "none", borderRadius: 8, padding: "11px 24px", cursor: "pointer" }}>
              Cancelar
            </button>
          </div>

          <div style={{ marginTop: 16, background: "#fff8e1", border: "1px solid #ffe082", borderRadius: 8, padding: 12, fontSize: 12, color: "#856404" }}>
            <strong>Fluxo recomendado 3PL:</strong> Salve como rascunho → revise → clique "Emitir" na listagem.
            {config.retornoSimbolicoModo === "auto"
              ? " Retorno Simbólico será gerado automaticamente ao autorizar a remessa."
              : " Retorno Simbólico deve ser gerado manualmente via botão na listagem."}
          </div>
        </div>
      )}

      {/* ── ABA RETORNO SIMBÓLICO ── */}
      {tab === "retorno-simbolico" && (
        <RetornoSimbolicoTab />
      )}

      {/* ── ABA VÍNCULOS ── */}
      {tab === "vinculos" && (
        <div>
          <div style={{ background: "#e8f4f8", border: "1px solid #b8d8e8", borderRadius: 8, padding: 16, marginBottom: 24, fontSize: 13 }}>
            <strong>Ciclo Fiscal 3PL:</strong> Cada remessa deve ter uma NF de retorno simbólico vinculada (CFOP 5.906 — físico ou 5.907 — simbólico).
          </div>
          <VinculosRetorno />
        </div>
      )}

      {/* ── ABA CONFIGURAÇÕES ── */}
      {tab === "config" && (
        <div style={{ maxWidth: 620 }}>
          <h3 style={{ margin: "0 0 8px", color: "#3D1F00" }}>
            <Gear size={20} style={{ verticalAlign: "middle", marginRight: 8 }} />
            Configurações do Módulo Fiscal 3PL
          </h3>
          <p style={{ color: "#888", fontSize: 13, margin: "0 0 24px" }}>
            Defina o comportamento padrão do retorno simbólico e do ambiente por CNPJ emitente.
          </p>

          {/* CNPJ lookup */}
          <div style={{ background: "#fafafa", borderRadius: 8, padding: 16, marginBottom: 24 }}>
            <label style={{ fontSize: 12, color: "#666", display: "block", marginBottom: 4 }}>CNPJ do Emitente (Operador Logístico)</label>
            <div style={{ display: "flex", gap: 8 }}>
              <input value={configCnpjInput} onChange={e => setConfigCnpjInput(e.target.value)} placeholder="00.000.000/0001-00"
                style={{ flex: 1, padding: "9px 12px", borderRadius: 6, border: "1px solid #ddd", fontSize: 13 }} />
              <button onClick={() => { setConfig(c => ({ ...c, cnpjEmitente: configCnpjInput })); loadConfig(configCnpjInput); }}
                style={{ background: "#3D1F00", color: "#fff", border: "none", borderRadius: 6, padding: "9px 16px", cursor: "pointer", fontSize: 13 }}>
                Carregar
              </button>
            </div>
            {config.cnpjEmitente && (
              <div style={{ marginTop: 8, fontSize: 12, color: "#2D5016" }}>✔ Configurações carregadas para: {config.cnpjEmitente}</div>
            )}
          </div>

          {/* Retorno Simbólico */}
          <div style={{ background: "#fff", border: "1px solid #eee", borderRadius: 10, padding: 20, marginBottom: 20 }}>
            <h4 style={{ margin: "0 0 16px", color: "#3D1F00", fontSize: 15 }}>Retorno Simbólico</h4>

            {/* Toggle Automático / Manual */}
            <div style={{ display: "flex", gap: 12, marginBottom: 20 }}>
              <button
                onClick={() => setConfig(c => ({ ...c, retornoSimbolicoModo: "manual" }))}
                style={{
                  flex: 1, padding: "14px 12px", borderRadius: 10, cursor: "pointer",
                  border: config.retornoSimbolicoModo === "manual" ? "2px solid #3D1F00" : "2px solid #eee",
                  background: config.retornoSimbolicoModo === "manual" ? "#FFF8F0" : "#fafafa",
                  textAlign: "left",
                }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
                  <HandPointing size={22} color="#3D1F00" />
                  <strong style={{ color: "#3D1F00", fontSize: 14 }}>Manual</strong>
                  {config.retornoSimbolicoModo === "manual" && (
                    <span style={{ background: "#3D1F00", color: "#fff", borderRadius: 10, padding: "1px 8px", fontSize: 11, marginLeft: "auto" }}>ATIVO</span>
                  )}
                </div>
                <p style={{ margin: 0, fontSize: 12, color: "#666", lineHeight: 1.4 }}>
                  O administrador decide quando gerar o retorno simbólico. Botão aparece na listagem para cada remessa autorizada.
                </p>
              </button>

              <button
                onClick={() => setConfig(c => ({ ...c, retornoSimbolicoModo: "auto" }))}
                style={{
                  flex: 1, padding: "14px 12px", borderRadius: 10, cursor: "pointer",
                  border: config.retornoSimbolicoModo === "auto" ? "2px solid #E87722" : "2px solid #eee",
                  background: config.retornoSimbolicoModo === "auto" ? "#FFF8E1" : "#fafafa",
                  textAlign: "left",
                }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
                  <Lightning size={22} color="#E87722" />
                  <strong style={{ color: "#E87722", fontSize: 14 }}>Automático</strong>
                  {config.retornoSimbolicoModo === "auto" && (
                    <span style={{ background: "#E87722", color: "#fff", borderRadius: 10, padding: "1px 8px", fontSize: 11, marginLeft: "auto" }}>ATIVO</span>
                  )}
                </div>
                <p style={{ margin: 0, fontSize: 12, color: "#666", lineHeight: 1.4 }}>
                  Gerado automaticamente ao autorizar a remessa no SEFAZ. Pode ser apenas rascunho ou já emitido.
                </p>
              </button>
            </div>

            {/* Sub-opção: auto-emitir */}
            {config.retornoSimbolicoModo === "auto" && (
              <div style={{ background: "#fff8e1", border: "1px solid #ffe082", borderRadius: 8, padding: 14, marginBottom: 16 }}>
                <label style={{ display: "flex", alignItems: "center", gap: 10, cursor: "pointer" }}>
                  <input type="checkbox"
                    checked={config.retornoSimbolicoAutoEmitir}
                    onChange={e => setConfig(c => ({ ...c, retornoSimbolicoAutoEmitir: e.target.checked }))}
                    style={{ width: 18, height: 18, cursor: "pointer" }}
                  />
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 600, color: "#856404" }}>
                      Emitir automaticamente (enviar ao SEFAZ)
                    </div>
                    <div style={{ fontSize: 12, color: "#a08020", marginTop: 2 }}>
                      Se desmarcado, apenas cria o rascunho — o admin ainda precisa clicar "Emitir".
                      Se marcado, envia direto ao SEFAZ logo após autorizar a remessa.
                    </div>
                  </div>
                </label>
              </div>
            )}

            {/* Observação padrão */}
            <div style={{ marginBottom: 4 }}>
              <label style={{ fontSize: 12, color: "#666", display: "block", marginBottom: 4 }}>
                Observação padrão no retorno simbólico (opcional)
              </label>
              <textarea
                value={config.observacaoPadraoRetorno}
                onChange={e => setConfig(c => ({ ...c, observacaoPadraoRetorno: e.target.value }))}
                rows={2}
                placeholder="Ex: Retorno simbólico gerado conforme contrato 3PL…"
                style={{ width: "100%", padding: "9px 12px", borderRadius: 6, border: "1px solid #ddd", fontSize: 13, boxSizing: "border-box", resize: "vertical" }}
              />
            </div>
          </div>

          {/* Defaults */}
          <div style={{ background: "#fff", border: "1px solid #eee", borderRadius: 10, padding: 20, marginBottom: 24 }}>
            <h4 style={{ margin: "0 0 16px", color: "#3D1F00", fontSize: 15 }}>Padrões de Emissão</h4>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
              <div>
                <label style={{ fontSize: 12, color: "#666", display: "block", marginBottom: 4 }}>Ambiente Padrão</label>
                <select value={config.ambientePadrao} onChange={e => setConfig(c => ({ ...c, ambientePadrao: e.target.value }))}
                  style={{ width: "100%", padding: "9px 12px", borderRadius: 6, border: "1px solid #ddd", fontSize: 13 }}>
                  <option value="homologacao">Homologação (testes)</option>
                  <option value="producao">Produção (real)</option>
                </select>
              </div>
              <div>
                <label style={{ fontSize: 12, color: "#666", display: "block", marginBottom: 4 }}>Série Padrão</label>
                <input value={config.seriePadrao} onChange={e => setConfig(c => ({ ...c, seriePadrao: e.target.value }))} placeholder="001"
                  style={{ width: "100%", padding: "9px 12px", borderRadius: 6, border: "1px solid #ddd", fontSize: 13, boxSizing: "border-box" }} />
              </div>
            </div>
          </div>

          <button onClick={saveConfig} disabled={configSaving}
            style={{ background: "#E87722", color: "#fff", border: "none", borderRadius: 8, padding: "12px 28px", cursor: "pointer", fontWeight: 700, fontSize: 14 }}>
            {configSaving ? "Salvando…" : "Salvar Configurações"}
          </button>

          <div style={{ marginTop: 16, background: "#f0f7ff", border: "1px solid #b8d8e8", borderRadius: 8, padding: 12, fontSize: 12, color: "#0c5460" }}>
            <strong>Perfil recomendado:</strong> Use <strong>Manual</strong> se quiser revisar cada retorno antes de enviar. Use <strong>Automático + rascunho</strong> se quiser agilidade mas ainda revisar. Use <strong>Automático + Emitir</strong> apenas em produção com certificado válido e operação 100% conferida.
          </div>
        </div>
      )}

      {/* Modal cancelamento */}
      {cancelModal && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)", zIndex: 9999, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <div style={{ background: "#fff", borderRadius: 12, padding: 28, width: 460, boxShadow: "0 8px 32px rgba(0,0,0,0.2)" }}>
            <h3 style={{ margin: "0 0 16px", color: "#c0392b" }}>Cancelar NF-e {cancelModal.numero}</h3>
            <p style={{ fontSize: 13, color: "#666", margin: "0 0 12px" }}>Prazo máximo: 24h após a autorização.</p>
            <label style={{ fontSize: 12, color: "#666", display: "block", marginBottom: 4 }}>Justificativa (mínimo 15 caracteres) *</label>
            <textarea value={justificativa} onChange={e => setJustificativa(e.target.value)} rows={3} placeholder="Descreva o motivo…"
              style={{ width: "100%", padding: "9px 12px", borderRadius: 6, border: "1px solid #ddd", fontSize: 13, boxSizing: "border-box", resize: "vertical" }} />
            <div style={{ display: "flex", gap: 10, marginTop: 16 }}>
              <button onClick={cancelarNFe} disabled={actionLoading !== null}
                style={{ background: "#c0392b", color: "#fff", border: "none", borderRadius: 8, padding: "10px 20px", cursor: "pointer", fontWeight: 600 }}>
                {actionLoading ? "Cancelando…" : "Confirmar Cancelamento"}
              </button>
              <button onClick={() => { setCancelModal(null); setJustificativa(""); }}
                style={{ background: "#f5f5f5", color: "#333", border: "none", borderRadius: 8, padding: "10px 20px", cursor: "pointer" }}>
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Retorno Simbólico Manual */}
      {retornoModal && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)", zIndex: 9999, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <div style={{ background: "#fff", borderRadius: 12, padding: 28, width: 500, boxShadow: "0 8px 32px rgba(0,0,0,0.2)" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 16 }}>
              <ArrowBendUpLeft size={24} color="#856404" />
              <h3 style={{ margin: 0, color: "#3D1F00" }}>Gerar Retorno Simbólico</h3>
            </div>
            <div style={{ background: "#fafafa", borderRadius: 8, padding: 12, marginBottom: 16, fontSize: 13 }}>
              <div><strong>Remessa:</strong> NF-e nº {retornoModal.numero}/{retornoModal.serie}</div>
              <div><strong>Destinatário:</strong> {retornoModal.destinatarioRazao}</div>
              <div><strong>CNPJ:</strong> {retornoModal.destinatarioCnpj}</div>
              <div><strong>Valor:</strong> R$ {(retornoModal.valorTotal ?? 0).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}</div>
            </div>
            <div style={{ background: "#fff8e1", border: "1px solid #ffe082", borderRadius: 8, padding: 12, marginBottom: 20, fontSize: 12, color: "#856404" }}>
              Será criado um <strong>rascunho</strong> da NF-e de Retorno Simbólico (CFOP 5.907) com os mesmos itens e valores da remessa.
              Você poderá revisar e emitir na listagem.
            </div>
            <div style={{ display: "flex", gap: 10 }}>
              <button onClick={() => gerarRetornoSimbolicoManual(retornoModal)} disabled={retornoLoading}
                style={{ background: "#E87722", color: "#fff", border: "none", borderRadius: 8, padding: "10px 20px", cursor: "pointer", fontWeight: 600 }}>
                {retornoLoading ? "Gerando…" : "Gerar Retorno Simbólico"}
              </button>
              <button onClick={() => setRetornoModal(null)}
                style={{ background: "#f5f5f5", color: "#333", border: "none", borderRadius: 8, padding: "10px 20px", cursor: "pointer" }}>
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// ABA RETORNO SIMBÓLICO — Emissão a partir de NF-es importadas + separação OK
// ══════════════════════════════════════════════════════════════════════════════
type NFeElegivel = {
  id: number;
  chaveAcesso: string;
  numero: string | null;
  serie: string | null;
  emitenteCnpj: string | null;
  emitenteNome: string | null;
  emitenteUf: string | null;
  destinatarioCnpj: string | null;
  destinatarioNome: string | null;
  destinatarioUf: string | null;
  valorTotal: number | null;
  dataEmissao: string | null;
  depositanteId: number;
  separacao: { id: number; status: string; checkoutStatus: string | null } | null;
  itens: any[];
};

type RetornoEmitido = {
  id: number;
  numero: string;
  serie: string;
  modalidade: string;
  quantidadeNfsVinculadas: number;
  valorTotalMercadorias: number;
  cfop: string;
  destinatarioRazao: string | null;
  ambiente: string;
  status: string;
  pdfGerado: boolean;
  observacoes: string | null;
  createdAt: string;
};

type SequenciaRetorno = {
  id: number;
  serie: string;
  ambiente: string;
  ultimoNumero: number;
  prefixo: string;
};

function authFetch(url: string, opts?: RequestInit) {
  const token = localStorage.getItem("nt_tef_token");
  return fetch(url, {
    ...opts,
    headers: {
      ...(opts?.headers ?? {}),
      Authorization: token ? `Bearer ${token}` : "",
      "Content-Type": "application/json",
    },
  });
}

function RetornoSimbolicoTab() {
  const [subtab, setSubtab] = useState<"emitir" | "historico" | "sequencia">("emitir");
  const [nfesElegiveis, setNfesElegiveis] = useState<NFeElegivel[]>([]);
  const [retornosEmitidos, setRetornosEmitidos] = useState<RetornoEmitido[]>([]);
  const [sequencias, setSequencias] = useState<SequenciaRetorno[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadingEmitir, setLoadingEmitir] = useState(false);

  // ── Regime Fiscal por Depositante ──
  const [depositanteId, setDepositanteId] = useState<number | null>(null);
  const [depositantes, setDepositantes] = useState<{ id: number; razaoSocial: string; cnpj: string }[]>([]);
  const [regimeNaoFiscal, setRegimeNaoFiscal] = useState(false);
  const [loadingRegime, setLoadingRegime] = useState(false);
  const [showModalRegime, setShowModalRegime] = useState(false);

  // Seleção
  const [selecionadas, setSelecionadas] = useState<Set<number>>(new Set());
  const [modalidade, setModalidade] = useState<"individual" | "lote">("individual");
  const [tamLote, setTamLote] = useState<number>(10);

  // Form emissão
  const [ambiente, setAmbiente] = useState("homologacao");
  const [serie, setSerie] = useState("1");
  const [prefixo, setPrefixo] = useState("NRS");
  const [observacaoExtra, setObservacaoExtra] = useState("");
  const [emitenteCnpj, setEmitenteCnpj] = useState("");
  const [emitenteRazao, setEmitenteRazao] = useState("");
  const [destinatarioCnpj, setDestinatarioCnpj] = useState("");
  const [destinatarioRazao, setDestinatarioRazao] = useState("");

  // Modal PDF
  const [pdfModal, setPdfModal] = useState<{ retorno: RetornoEmitido; refs: any[] } | null>(null);

  // Edição sequência
  const [editSeq, setEditSeq] = useState<{ id: number; ultimoNumero: number; prefixo: string } | null>(null);

  // ── Modal: Resolver NF de Remessa (abre ao clicar em Emitir) ──
  const [showModalResolver, setShowModalResolver] = useState(false);
  const [loadingResolver, setLoadingResolver] = useState(false);
  const [nfesRemessaResolvidas, setNfesRemessaResolvidas] = useState<any[]>([]);
  const [nfRemessaConfirmada, setNfRemessaConfirmada] = useState<any | null>(null);
  const [resolverErro, setResolverErro] = useState<string | null>(null);

  // ── Modal: Vinculação Manual (casos de migração) ──
  const [showModalManual, setShowModalManual] = useState(false);
  const [loadingManual, setLoadingManual] = useState(false);
  const [manualChave, setManualChave] = useState("");
  const [manualNumero, setManualNumero] = useState("");
  const [manualSerie, setManualSerie] = useState("");
  const [manualRazao, setManualRazao] = useState("");
  const [manualCnpj, setManualCnpj] = useState("");
  const [manualObs, setManualObs] = useState("");
  const [manualErro, setManualErro] = useState<string | null>(null);
  const [manualResultado, setManualResultado] = useState<any | null>(null);

  // Toast
  const [toast, setToast] = useState<{ msg: string; tipo: "ok" | "erro" | "info" } | null>(null);
  const showToast = (msg: string, tipo: "ok" | "erro" | "info" = "ok") => {
    setToast({ msg, tipo });
    setTimeout(() => setToast(null), 7000);
  };

  useEffect(() => {
    fetchElegiveis();
    fetchHistorico();
    fetchSequencias();
    fetchDepositantes();
  }, []);

  useEffect(() => {
    if (depositanteId) fetchRegimeDepositante(depositanteId);
    else setRegimeNaoFiscal(false);
  }, [depositanteId]);

  async function fetchDepositantes() {
    try {
      const res = await authFetch("/api/depositantes");
      const data = await res.json();
      setDepositantes(Array.isArray(data.depositantes) ? data.depositantes : []);
    } catch { /* silencioso */ }
  }

  async function fetchRegimeDepositante(id: number) {
    try {
      const res = await authFetch(`/api/retorno-simbolico/regime/${id}`);
      const data = await res.json();
      setRegimeNaoFiscal(data.regimeNaoFiscal === true);
    } catch { setRegimeNaoFiscal(false); }
  }

  async function salvarRegime(novoRegime: boolean) {
    if (!depositanteId) return;
    setLoadingRegime(true);
    try {
      const res = await authFetch(`/api/retorno-simbolico/regime/${depositanteId}`, {
        method: "PUT",
        body: JSON.stringify({ regimeNaoFiscal: novoRegime }),
      });
      const data = await res.json();
      if (data.sucesso) {
        setRegimeNaoFiscal(novoRegime);
        showToast(novoRegime
          ? "⚠️ Modo NÃO FISCAL ativado para este depositante. Demais módulos não são afetados."
          : "✔ Modo FISCAL restaurado para este depositante.",
          novoRegime ? "info" : "ok"
        );
        setShowModalRegime(false);
      } else {
        showToast(data.error ?? "Erro ao salvar regime", "erro");
      }
    } catch { showToast("Erro ao salvar regime", "erro"); }
    setLoadingRegime(false);
  }

  async function fetchElegiveis() {
    setLoading(true);
    try {
      const res = await authFetch("/api/retorno-simbolico/nfes-elegiveis");
      const data = await res.json();
      setNfesElegiveis(Array.isArray(data) ? data : []);
    } catch { showToast("Erro ao carregar NF-es elegíveis", "erro"); }
    setLoading(false);
  }

  async function fetchHistorico() {
    const res = await authFetch("/api/retorno-simbolico");
    const data = await res.json();
    setRetornosEmitidos(Array.isArray(data) ? data : []);
  }

  async function fetchSequencias() {
    const res = await authFetch("/api/retorno-simbolico/sequencia");
    const data = await res.json();
    setSequencias(Array.isArray(data) ? data : []);
  }

  function toggleSelecao(id: number) {
    setSelecionadas(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  function selecionarTodas() {
    if (selecionadas.size === nfesElegiveis.length) {
      setSelecionadas(new Set());
    } else {
      setSelecionadas(new Set(nfesElegiveis.map(n => n.id)));
    }
  }

  function selecionarLote(tam: number) {
    const ids = nfesElegiveis.slice(0, tam).map(n => n.id);
    setSelecionadas(new Set(ids));
  }

  // ── Passo 1: Operador clica "Emitir" → sistema resolve NF-es de remessa automaticamente ──
  async function abrirModalResolver() {
    if (selecionadas.size === 0) return showToast("Selecione ao menos uma NF-e", "erro");

    // Modo NÃO FISCAL: pula resolução de NF de remessa — emite direto
    if (regimeNaoFiscal) {
      await confirmarEEmitir(true);
      return;
    }

    setLoadingResolver(true);
    setNfRemessaConfirmada(null);
    setResolverErro(null);
    setNfesRemessaResolvidas([]);
    setShowModalResolver(true);

    try {
      const res = await authFetch("/api/retorno-simbolico/resolver-nf-remessa", {
        method: "POST",
        body: JSON.stringify({ nfeIds: Array.from(selecionadas) }),
      });
      const data = await res.json();

      if (data.error) {
        setResolverErro(data.error);
      } else {
        setNfesRemessaResolvidas(data.encontradas ?? []);
        // Pré-seleciona FIFO automaticamente
        const sugerida = (data.encontradas ?? []).find((n: any) => n.sugeridaFifo);
        if (sugerida) setNfRemessaConfirmada(sugerida);
      }
    } catch (err: any) {
      setResolverErro(err.message ?? "Erro ao resolver NF-es de remessa");
    }
    setLoadingResolver(false);
  }

  // ── Passo 2: Confirmar e emitir (após seleção de NF de remessa no modal) ──
  async function confirmarEEmitir(semRemessa = false) {
    if (!semRemessa && !nfRemessaConfirmada) {
      showToast("Selecione a NF de remessa antes de confirmar", "erro");
      return;
    }

    const nfeIds = Array.from(selecionadas);
    const nfEntradaPayload = nfRemessaConfirmada ? {
      nfEntradaId: nfRemessaConfirmada.id ?? null,
      nfEntradaChave: nfRemessaConfirmada.chaveAcesso,
      nfEntradaNumero: nfRemessaConfirmada.numero,
      nfEntradaSerie: nfRemessaConfirmada.serie,
      nfEntradaRazao: nfRemessaConfirmada.emitenteNome ?? nfRemessaConfirmada.emitenteCnpj,
      nfEntradaCnpj: nfRemessaConfirmada.emitenteCnpj,
      origemVinculoManual: nfRemessaConfirmada.origemManual ?? false,
    } : {};

    setLoadingEmitir(true);
    setShowModalResolver(false);

    try {
      const res = await authFetch("/api/retorno-simbolico/emitir", {
        method: "POST",
        body: JSON.stringify({
          nfeIds,
          modalidade,
          serie, ambiente, prefixo, observacaoExtra,
          emitenteCnpj: emitenteCnpj || undefined,
          emitenteRazao: emitenteRazao || undefined,
          destinatarioCnpj: destinatarioCnpj || undefined,
          destinatarioRazao: destinatarioRazao || undefined,
          regimeNaoFiscal,
          ...nfEntradaPayload,
        }),
      });
      const data = await res.json();

      if (data.sucesso) {
        if (modalidade === "individual") {
          showToast(`✔ ${data.retornos?.length ?? 1} NRS individual(is) emitido(s) com sucesso!`, "ok");
        } else {
          showToast(`✔ NRS Lote ${data.retorno?.numero ?? ""} emitido — ${nfeIds.length} NF-es vinculadas!`, "ok");
        }
        setSelecionadas(new Set());
        setNfRemessaConfirmada(null);
        fetchElegiveis(); fetchHistorico();
      } else {
        showToast(data.error ?? "Erro ao emitir", "erro");
      }
    } catch (err: any) {
      showToast(err.message ?? "Erro ao emitir", "erro");
    }
    setLoadingEmitir(false);
  }

  // ── Vinculação Manual ──
  async function submeterManual() {
    setManualErro(null);
    if (!manualChave || manualChave.length !== 44) {
      setManualErro("Chave NF-e deve ter exatamente 44 dígitos numéricos");
      return;
    }
    if (!manualNumero || !manualRazao || !manualCnpj) {
      setManualErro("Número, razão social e CNPJ são obrigatórios");
      return;
    }
    setLoadingManual(true);
    try {
      const res = await authFetch("/api/retorno-simbolico/vincular-remessa-manual", {
        method: "POST",
        body: JSON.stringify({
          chave: manualChave,
          numero: manualNumero,
          serie: manualSerie,
          emitenteRazao: manualRazao,
          emitenteCnpj: manualCnpj,
          observacao: manualObs,
        }),
      });
      const data = await res.json();
      if (data.error) {
        setManualErro(data.error);
      } else {
        setManualResultado(data);
      }
    } catch (err: any) {
      setManualErro(err.message ?? "Erro ao validar NF manual");
    }
    setLoadingManual(false);
  }

  function confirmarManualNoResolver() {
    if (!manualResultado) return;
    const nfManual = {
      id: manualResultado.nfeId ?? null,
      chaveAcesso: manualResultado.chaveAcesso,
      numero: manualResultado.numero,
      serie: manualResultado.serie,
      emitenteNome: manualResultado.emitenteNome,
      emitenteCnpj: manualResultado.emitenteCnpj,
      saldoRemanescente: null,
      qtdItens: manualResultado.qtdItens ?? 0,
      origemManual: true,
      sugeridaFifo: false,
    };
    setNfRemessaConfirmada(nfManual);
    setShowModalManual(false);
    setShowModalResolver(true);
    // Limpa form
    setManualChave(""); setManualNumero(""); setManualSerie(""); setManualRazao(""); setManualCnpj(""); setManualObs(""); setManualResultado(null); setManualErro(null);
  }

  async function abrirPdf(retorno: RetornoEmitido) {
    const res = await authFetch(`/api/retorno-simbolico/${retorno.id}/gerar-pdf`, { method: "POST" });
    const data = await res.json();
    if (data.retorno) {
      setPdfModal({ retorno: data.retorno, refs: data.refs ?? [] });
    } else {
      showToast("Erro ao gerar PDF", "erro");
    }
  }

  const [danfeLoading, setDanfeLoading] = useState<number | null>(null);

  async function baixarDANFE(retorno: RetornoEmitido) {
    setDanfeLoading(retorno.id);
    try {
      const res = await authFetch(`/api/retorno-simbolico/${retorno.id}/dados-danfe`);
      const data = await res.json();
      if (data.error) { showToast(data.error, "erro"); return; }

      const { emitente: emit, destinatario: dest, itens, retorno: ret } = data;

      // Monta endereço completo
      const endEmitStr = emit
        ? `${emit.endereco}${emit.numero ? ", " + emit.numero : ""}`
        : "SEM ENDEREÇO";
      const endDestStr = dest
        ? `${dest.endereco}${dest.numero ? ", " + dest.numero : ""}`
        : "SEM ENDEREÇO";

      const dataEmissao = ret.createdAt ? new Date(ret.createdAt) : new Date();

      // Chave fictícia se não houver (NF não transmitida)
      const chaveAcesso = "0".repeat(44);

      const dados: DadosNFe = {
        numero: ret.numero ?? "000001",
        serie: ret.serie ?? "1",
        chaveAcesso,
        dataEmissao,
        naturezaOperacao: "OUTRAS SAIDAS - RETORNO SIMBOLICO DE ARMAZEM-GERAL",
        tipoOperacao: "1",
        finalidade: "NF-e Normal",
        emitente: {
          razaoSocial: emit?.razaoSocial ?? "TEF LOG SOLUCOES LOGISTICAS LTDA ME",
          nomeFantasia: emit?.nomeFantasia ?? "",
          cnpj: emit?.cnpj ?? "13.229.243/0001-48",
          ie: emit?.ie ?? "635387732119",
          endereco: endEmitStr,
          bairro: emit?.bairro ?? "",
          municipio: emit?.municipio ?? "SAO BERNARDO DO CAMPO",
          uf: emit?.uf ?? "SP",
          cep: emit?.cep ?? "09843170",
          fone: emit?.fone ?? "",
        },
        destinatario: {
          razaoSocial: dest?.razaoSocial ?? ret.destinatarioRazao ?? "—",
          cnpj: dest?.cnpj ?? ret.destinatarioCnpj ?? "",
          ie: dest?.ie ?? "",
          endereco: endDestStr,
          bairro: dest?.bairro ?? "",
          municipio: dest?.municipio ?? "",
          uf: dest?.uf ?? ret.destinatarioUf ?? "SP",
          cep: dest?.cep ?? "",
          fone: dest?.fone ?? "",
        },
        itens: (itens ?? []).map((it: any) => ({
          codigo: it.codigo,
          descricao: it.descricao,
          ncm: it.ncm ?? "21011200",
          cfop: (it.cfop ?? ret.cfop ?? "5907").replace(".", ""),
          unidade: it.unidade ?? "NF",
          quantidade: it.quantidade ?? 1,
          valorUnitario: it.valorUnitario ?? 0,
          valorTotal: it.valorTotal ?? 0,
        })),
        valorProdutos: ret.valorTotalMercadorias ?? 0,
        valorFrete: 0,
        valorSeguro: 0,
        valorDesconto: 0,
        valorOutros: 0,
        valorTotal: ret.valorTotalMercadorias ?? 0,
        modalFrete: "9 - Sem Frete",
        infAdFisco: "Nao-incidencia do ICMS, conforme artigo 7 , inciso III do RICMS/2000-SP",
        infComplementar: ret.observacoes ?? "",
        ambiente: ret.ambiente === "producao" ? "1" : "2",
      };

      downloadDANFE(dados, `NRS-${ret.numero}-S${ret.serie}-DANFE.pdf`);
      showToast("DANFE gerado com sucesso!", "ok");
    } catch (err: any) {
      showToast(err.message ?? "Erro ao gerar DANFE", "erro");
    } finally {
      setDanfeLoading(null);
    }
  }

  async function baixarXML(retorno: RetornoEmitido) {
    setDanfeLoading(retorno.id);
    try {
      const res = await authFetch(`/api/retorno-simbolico/${retorno.id}/dados-danfe`);
      const data = await res.json();
      if (data.error) { showToast(data.error, "erro"); return; }

      const { emitente: emit, destinatario: dest, itens, retorno: ret } = data;
      const dataEmissao = ret.createdAt ? new Date(ret.createdAt) : new Date();

      // Formata dhEmi no padrão SEFAZ
      const pad = (n: number) => String(n).padStart(2, "0");
      const dhEmi = `${dataEmissao.getFullYear()}-${pad(dataEmissao.getMonth()+1)}-${pad(dataEmissao.getDate())}T${pad(dataEmissao.getHours())}:${pad(dataEmissao.getMinutes())}:${pad(dataEmissao.getSeconds())}-03:00`;

      const cfopLimpo = (ret.cfop ?? "5907").replace(".", "");

      const params: XmlNFeParams = {
        cUF: "35",
        serie: ret.serie ?? "1",
        nNF: String(parseInt(ret.numero ?? "1")),
        dhEmi,
        tpAmb: ret.ambiente === "producao" ? "1" : "2",
        emitente: {
          cnpj: emit?.cnpj ?? "13229243000148",
          xNome: emit?.razaoSocial ?? "TEF LOG SOLUCOES LOGISTICAS LTDA ME",
          xFant: emit?.nomeFantasia ?? emit?.razaoSocial ?? "",
          xLgr: emit?.endereco ?? "RUA CARMEM MIRANDA",
          nro: emit?.numero ?? "30",
          xBairro: emit?.bairro ?? "JD REPRESA",
          cMun: "3548708",
          xMun: emit?.municipio ?? "SAO BERNARDO DO CAMPO",
          uf: emit?.uf ?? "SP",
          cep: (emit?.cep ?? "09843170").replace(/\D/g, ""),
          fone: emit?.fone ?? "",
          ie: (emit?.ie ?? "635387732119").replace(/\D/g, ""),
          crt: "3",
        },
        destinatario: {
          cnpj: (dest?.cnpj ?? ret.destinatarioCnpj ?? "").replace(/\D/g, ""),
          xNome: dest?.razaoSocial ?? ret.destinatarioRazao ?? "DESTINATARIO",
          xLgr: dest?.endereco ?? "ENDERECO",
          nro: dest?.numero ?? "S/N",
          xCpl: dest?.xCpl ?? undefined,
          xBairro: dest?.bairro ?? "",
          cMun: "3550308",
          xMun: dest?.municipio ?? "",
          uf: dest?.uf ?? ret.destinatarioUf ?? "SP",
          cep: (dest?.cep ?? "").replace(/\D/g, ""),
          fone: dest?.fone ?? "",
          ie: dest?.ie ?? undefined,
          email: dest?.email ?? undefined,
        },
        itens: (itens ?? []).map((it: any) => ({
          codigo: it.codigo,
          ean: "SEM GTIN",
          descricao: it.descricao,
          ncm: it.ncm ?? "21011200",
          cfop: cfopLimpo,
          unidade: it.unidade ?? "NF",
          quantidade: it.quantidade ?? 1,
          valorUnitario: it.valorUnitario ?? 0,
          valorTotal: it.valorTotal ?? 0,
          pedido: "0",
        })),
        vProd: ret.valorTotalMercadorias ?? 0,
        vNF: ret.valorTotalMercadorias ?? 0,
        infAdFisco: "Nao-incidencia do ICMS, conforme artigo 7 , inciso III do RICMS/2000-SP",
        infCpl: ret.observacoes ?? "",
        // Referência NF-e de remessa (SEFAZ 4.00 — obrigatório para CFOP 5.906/5.907)
        refNFeChave: ret.nfEntradaChave ?? (data.nfEntrada?.chaveAcesso ?? undefined),
      };

      downloadXML(params, `NRS-${ret.numero}-S${ret.serie}.xml`);
      showToast("XML gerado com sucesso!", "ok");
    } catch (err: any) {
      showToast(err.message ?? "Erro ao gerar XML", "erro");
    } finally {
      setDanfeLoading(null);
    }
  }

  async function salvarSequencia() {
    if (!editSeq) return;
    const res = await authFetch(`/api/retorno-simbolico/sequencia/${editSeq.id}`, {
      method: "PUT",
      body: JSON.stringify({ ultimoNumero: editSeq.ultimoNumero, prefixo: editSeq.prefixo }),
    });
    if (res.ok) {
      showToast("Sequência atualizada!", "ok");
      setEditSeq(null);
      fetchSequencias();
    } else {
      showToast("Erro ao salvar sequência", "erro");
    }
  }

  const toastColor = toast?.tipo === "ok" ? "#2D5016" : toast?.tipo === "info" ? "#1565C0" : "#c0392b";

  return (
    <div>
      {toast && (
        <div style={{
          position: "fixed", top: 24, right: 24, zIndex: 9999,
          background: toastColor, color: "#fff", padding: "12px 20px",
          borderRadius: 8, boxShadow: "0 4px 16px rgba(0,0,0,0.3)", maxWidth: 500,
        }}>{toast.msg}</div>
      )}

      {/* Header */}
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", marginBottom: 16, flexWrap: "wrap", gap: 12 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 20, fontWeight: 700, color: "#3D1F00", display: "flex", alignItems: "center", gap: 8 }}>
            <ArrowUUpLeft size={24} color="#E87722" />
            Retorno Simbólico 3PL
            {regimeNaoFiscal && (
              <span style={{ background: "#ff6b35", color: "#fff", fontSize: 11, fontWeight: 700, padding: "2px 10px", borderRadius: 12, letterSpacing: 0.5 }}>
                ⚠ MODO NÃO FISCAL
              </span>
            )}
          </h2>
          <p style={{ margin: "4px 0 0", color: "#888", fontSize: 13 }}>
            Emita NF-es de retorno simbólico — o sistema identifica automaticamente as NF-es de remessa com saldo
          </p>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button
            onClick={() => { setShowModalManual(true); setManualResultado(null); setManualErro(null); }}
            style={{ background: "#fff8e1", border: "1px solid #ffe082", borderRadius: 8, padding: "8px 14px", cursor: "pointer", display: "flex", alignItems: "center", gap: 6, fontSize: 13, color: "#856404", fontWeight: 600 }}
            title="Para casos de migração: NF de remessa existe no mundo real mas não foi importada no sistema"
          >
            🔗 Vincular NF Remessa Manual
          </button>
          <button onClick={() => setShowModalRegime(true)}
            style={{
              background: regimeNaoFiscal ? "#fff0e6" : "#f0f7ff",
              border: `1px solid ${regimeNaoFiscal ? "#ff6b35" : "#b8d8e8"}`,
              borderRadius: 8, padding: "8px 14px", cursor: "pointer",
              display: "flex", alignItems: "center", gap: 6, fontSize: 13,
              color: regimeNaoFiscal ? "#c0392b" : "#1565C0", fontWeight: 600,
            }}
            title="Configurar regime fiscal/não fiscal por depositante"
          >
            <Gear size={15} /> Regime Fiscal
          </button>
          <button onClick={() => { fetchElegiveis(); fetchHistorico(); }}
            style={{ background: "#f5f5f5", border: "1px solid #ddd", borderRadius: 8, padding: "8px 14px", cursor: "pointer", display: "flex", alignItems: "center", gap: 6, fontSize: 13 }}>
            <ArrowsCounterClockwise size={16} /> Atualizar
          </button>
        </div>
      </div>

      {/* Banner regime não fiscal */}
      {regimeNaoFiscal && (
        <div style={{ background: "#fff3e0", border: "2px solid #ff6b35", borderRadius: 8, padding: "10px 16px", marginBottom: 16, fontSize: 13, color: "#bf360c" }}>
          <strong>⚠ Modo Não Fiscal ativo</strong> para o depositante selecionado. Emissões serão registros internos apenas — sem CFOP, sem vínculo com NF de remessa, sem transmissão para SEFAZ.
          Demais módulos (NF-e/Movimentação, importações XML etc.) <strong>não são afetados</strong>.
        </div>
      )}

      {/* Info banner */}
      <div style={{ background: "#e8f5e9", border: "1px solid #a5d6a7", borderRadius: 8, padding: "10px 16px", marginBottom: 20, fontSize: 13, color: "#2D5016" }}>
        {regimeNaoFiscal
          ? <><strong>Modo Não Fiscal:</strong> Selecione as NF-es a retornar → clique em <strong>Emitir</strong> → o sistema registra internamente sem vínculos fiscais.</>
          : <><strong>Fluxo correto:</strong> Selecione as NF-es a retornar → clique em <strong>Emitir</strong> → o sistema identifica automaticamente as NF-es de remessa com saldo para aqueles produtos → confirme e emita.
            Para NF-es de remessa que existem fisicamente mas não foram importadas (migração), use o botão <strong>Vincular NF Remessa Manual</strong>.</>
        }
      </div>

      {/* Modal: Configurar Regime Fiscal */}
      {showModalRegime && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)", zIndex: 9998, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <div style={{ background: "#fff", borderRadius: 12, padding: 28, maxWidth: 520, width: "90%", boxShadow: "0 8px 32px rgba(0,0,0,0.2)" }}>
            <h3 style={{ margin: "0 0 6px", color: "#3D1F00", fontSize: 17 }}>
              <Gear size={18} style={{ verticalAlign: "middle", marginRight: 6 }} />
              Regime Fiscal — Retorno Simbólico
            </h3>
            <p style={{ margin: "0 0 16px", fontSize: 13, color: "#666" }}>
              Configure por depositante. Esta configuração afeta <strong>exclusivamente</strong> o Retorno Simbólico 3PL —
              não altera o funcionamento de NF-e/Movimentação, importações XML, estoque ou financeiro.
            </p>

            <div style={{ marginBottom: 16 }}>
              <label style={{ fontSize: 12, color: "#666", display: "block", marginBottom: 6 }}>Selecionar Depositante</label>
              <select
                value={depositanteId ?? ""}
                onChange={e => setDepositanteId(e.target.value ? Number(e.target.value) : null)}
                style={{ width: "100%", padding: "9px 12px", borderRadius: 6, border: "1px solid #ddd", fontSize: 13 }}
              >
                <option value="">— Selecione um depositante —</option>
                {depositantes.map(d => (
                  <option key={d.id} value={d.id}>{d.razaoSocial} ({d.cnpj})</option>
                ))}
              </select>
            </div>

            {depositanteId && (
              <div style={{ background: "#f9f9f9", border: "1px solid #eee", borderRadius: 8, padding: 16, marginBottom: 16 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 14, color: "#3D1F00" }}>Regime atual:</div>
                    <div style={{ fontSize: 13, marginTop: 4 }}>
                      {regimeNaoFiscal
                        ? <span style={{ color: "#c0392b", fontWeight: 700 }}>⚠ Não Fiscal — Registros internos apenas</span>
                        : <span style={{ color: "#2D5016", fontWeight: 700 }}>✔ Fiscal — Fluxo completo com referências SEFAZ</span>
                      }
                    </div>
                  </div>
                </div>
                <div style={{ marginTop: 14, display: "flex", gap: 10 }}>
                  <button
                    onClick={() => salvarRegime(false)}
                    disabled={!regimeNaoFiscal || loadingRegime}
                    style={{
                      flex: 1, padding: "9px 0", borderRadius: 7, border: "2px solid #2D5016",
                      background: !regimeNaoFiscal ? "#2D5016" : "#fff",
                      color: !regimeNaoFiscal ? "#fff" : "#2D5016",
                      fontWeight: 700, cursor: regimeNaoFiscal ? "pointer" : "default", fontSize: 13,
                    }}
                  >
                    ✔ Fiscal (padrão)
                  </button>
                  <button
                    onClick={() => salvarRegime(true)}
                    disabled={regimeNaoFiscal || loadingRegime}
                    style={{
                      flex: 1, padding: "9px 0", borderRadius: 7, border: "2px solid #ff6b35",
                      background: regimeNaoFiscal ? "#ff6b35" : "#fff",
                      color: regimeNaoFiscal ? "#fff" : "#ff6b35",
                      fontWeight: 700, cursor: !regimeNaoFiscal ? "pointer" : "default", fontSize: 13,
                    }}
                  >
                    ⚠ Não Fiscal
                  </button>
                </div>
                {!regimeNaoFiscal && (
                  <div style={{ marginTop: 10, fontSize: 12, color: "#666" }}>
                    Ao ativar <strong>Não Fiscal</strong>: CFOP, natureza de operação e vínculo com NF de remessa não serão exigidos.
                    O registro será interno (sem transmissão SEFAZ). Estoque, financeiro e outros módulos continuam normais.
                  </div>
                )}
              </div>
            )}

            <div style={{ display: "flex", justifyContent: "flex-end" }}>
              <button onClick={() => setShowModalRegime(false)}
                style={{ background: "#f5f5f5", border: "1px solid #ddd", borderRadius: 7, padding: "8px 20px", cursor: "pointer", fontSize: 13 }}>
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Subtabs */}
      <div style={{ display: "flex", gap: 4, marginBottom: 20, borderBottom: "2px solid #eee" }}>
        {([
          { key: "emitir", label: "Emitir Retorno", icon: <ArrowUUpLeft size={14} /> },
          { key: "historico", label: "Histórico Emitidos", icon: <ListChecks size={14} /> },
          { key: "sequencia", label: "Sequência / Numeração", icon: <Scroll size={14} /> },
        ] as const).map(st => (
          <button key={st.key} onClick={() => setSubtab(st.key)} style={{
            background: "none", border: "none", padding: "7px 16px", cursor: "pointer",
            fontWeight: subtab === st.key ? 700 : 400,
            color: subtab === st.key ? "#E87722" : "#666",
            borderBottom: subtab === st.key ? "2px solid #E87722" : "2px solid transparent",
            marginBottom: -2, fontSize: 13, display: "flex", alignItems: "center", gap: 6,
          }}>
            {st.icon} {st.label}
            {st.key === "historico" && retornosEmitidos.length > 0 && (
              <span style={{ background: "#2D5016", color: "#fff", borderRadius: 10, padding: "1px 7px", fontSize: 11, fontWeight: 700 }}>
                {retornosEmitidos.length}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* ── SUBTAB: EMITIR ── */}
      {subtab === "emitir" && (
        <div>
          {/* Configurações */}
          <div style={{ background: "#fafafa", border: "1px solid #eee", borderRadius: 10, padding: 16, marginBottom: 20 }}>
            <h4 style={{ margin: "0 0 14px", color: "#3D1F00", fontSize: 14 }}>Configurações da Emissão</h4>
            {/* Referência NF de Remessa — obrigatório para CFOP 5.907 */}
            {!regimeNaoFiscal && (
              <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 12, background: nfRemessaConfirmada ? "#f0fdf4" : "#fff8e1", border: `1px solid ${nfRemessaConfirmada ? "#bbf7d0" : "#ffe082"}`, borderRadius: 8, padding: "10px 14px" }}>
                <span style={{ fontSize: 13, color: nfRemessaConfirmada ? "#166534" : "#856404", flex: 1 }}>
                  {nfRemessaConfirmada
                    ? <>✅ <strong>NF Remessa vinculada:</strong> Nº {nfRemessaConfirmada.numero ?? "s/n"} / Série {nfRemessaConfirmada.serie ?? "-"} — {nfRemessaConfirmada.emitenteNome ?? nfRemessaConfirmada.emitenteCnpj}</>
                    : <>⚠️ <strong>Nenhuma NF de Remessa referenciada</strong> — obrigatório para emissão CFOP 5.907 (simbólico)</>
                  }
                </span>
                <button onClick={() => setShowModalResolver(true)}
                  style={{ background: "#E87722", color: "#fff", border: "none", borderRadius: 7, padding: "7px 14px", cursor: "pointer", fontWeight: 600, fontSize: 12, whiteSpace: "nowrap" }}>
                  🔗 Referenciar NF de Remessa
                </button>
                {nfRemessaConfirmada && (
                  <button onClick={() => setNfRemessaConfirmada(null)}
                    style={{ background: "#f5f5f5", color: "#c0392b", border: "1px solid #ddd", borderRadius: 7, padding: "7px 10px", cursor: "pointer", fontSize: 12 }}>
                    ✕
                  </button>
                )}
              </div>
            )}
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr", gap: 12, marginBottom: 12 }}>
              <div>
                <label style={{ fontSize: 12, color: "#666", display: "block", marginBottom: 4 }}>Modalidade</label>
                <select value={modalidade} onChange={e => setModalidade(e.target.value as any)}
                  style={{ width: "100%", padding: "8px 10px", borderRadius: 6, border: "1px solid #ddd", fontSize: 13 }}>
                  <option value="individual">Individual (1 NRS por NF-e)</option>
                  <option value="lote">Lote (1 NRS para N NF-es)</option>
                </select>
              </div>
              <div>
                <label style={{ fontSize: 12, color: "#666", display: "block", marginBottom: 4 }}>Ambiente</label>
                <select value={ambiente} onChange={e => setAmbiente(e.target.value)}
                  style={{ width: "100%", padding: "8px 10px", borderRadius: 6, border: "1px solid #ddd", fontSize: 13 }}>
                  <option value="homologacao">Homologação</option>
                  <option value="producao">Produção</option>
                </select>
              </div>
              <div>
                <label style={{ fontSize: 12, color: "#666", display: "block", marginBottom: 4 }}>Série</label>
                <input value={serie} onChange={e => setSerie(e.target.value)} placeholder="1"
                  style={{ width: "100%", padding: "8px 10px", borderRadius: 6, border: "1px solid #ddd", fontSize: 13, boxSizing: "border-box" }} />
              </div>
              <div>
                <label style={{ fontSize: 12, color: "#666", display: "block", marginBottom: 4 }}>Prefixo</label>
                <input value={prefixo} onChange={e => setPrefixo(e.target.value)} placeholder="NRS"
                  style={{ width: "100%", padding: "8px 10px", borderRadius: 6, border: "1px solid #ddd", fontSize: 13, boxSizing: "border-box" }} />
              </div>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr", gap: 12, marginBottom: 12 }}>
              <div>
                <label style={{ fontSize: 12, color: "#666", display: "block", marginBottom: 4 }}>CNPJ Emitente (opcional)</label>
                <input value={emitenteCnpj} onChange={e => setEmitenteCnpj(e.target.value)} placeholder="Preenchido pela NF-e"
                  style={{ width: "100%", padding: "8px 10px", borderRadius: 6, border: "1px solid #ddd", fontSize: 12, boxSizing: "border-box" }} />
              </div>
              <div>
                <label style={{ fontSize: 12, color: "#666", display: "block", marginBottom: 4 }}>Razão Emitente (opcional)</label>
                <input value={emitenteRazao} onChange={e => setEmitenteRazao(e.target.value)} placeholder="Preenchido pela NF-e"
                  style={{ width: "100%", padding: "8px 10px", borderRadius: 6, border: "1px solid #ddd", fontSize: 12, boxSizing: "border-box" }} />
              </div>
              <div>
                <label style={{ fontSize: 12, color: "#666", display: "block", marginBottom: 4 }}>CNPJ Destinatário (opcional)</label>
                <input value={destinatarioCnpj} onChange={e => setDestinatarioCnpj(e.target.value)} placeholder="Preenchido pela NF-e"
                  style={{ width: "100%", padding: "8px 10px", borderRadius: 6, border: "1px solid #ddd", fontSize: 12, boxSizing: "border-box" }} />
              </div>
              <div>
                <label style={{ fontSize: 12, color: "#666", display: "block", marginBottom: 4 }}>Razão Destinatário (opcional)</label>
                <input value={destinatarioRazao} onChange={e => setDestinatarioRazao(e.target.value)} placeholder="Preenchido pela NF-e"
                  style={{ width: "100%", padding: "8px 10px", borderRadius: 6, border: "1px solid #ddd", fontSize: 12, boxSizing: "border-box" }} />
              </div>
            </div>
            <div>
              <label style={{ fontSize: 12, color: "#666", display: "block", marginBottom: 4 }}>Observação adicional (opcional)</label>
              <textarea value={observacaoExtra} onChange={e => setObservacaoExtra(e.target.value)} rows={2}
                placeholder="Ex: Retorno conforme contrato 3PL vigente…"
                style={{ width: "100%", padding: "8px 10px", borderRadius: 6, border: "1px solid #ddd", fontSize: 13, boxSizing: "border-box", resize: "vertical" }} />
            </div>
          </div>

          {/* Seleção rápida */}
          {modalidade === "lote" && (
            <div style={{ display: "flex", gap: 8, marginBottom: 16, alignItems: "center", flexWrap: "wrap" }}>
              <span style={{ fontSize: 13, color: "#666", fontWeight: 600 }}>Seleção rápida:</span>
              {[10, 20, 50].map(tam => (
                <button key={tam} onClick={() => { setTamLote(tam); selecionarLote(tam); }}
                  style={{
                    background: tamLote === tam && selecionadas.size === Math.min(tam, nfesElegiveis.length) ? "#E87722" : "#f5f5f5",
                    color: tamLote === tam && selecionadas.size === Math.min(tam, nfesElegiveis.length) ? "#fff" : "#333",
                    border: "1px solid #ddd", borderRadius: 6, padding: "6px 14px", cursor: "pointer", fontSize: 13,
                  }}>
                  {tam} NF-es
                </button>
              ))}
              <button onClick={selecionarTodas}
                style={{ background: "#f0f7ff", color: "#1565C0", border: "1px solid #b8d8e8", borderRadius: 6, padding: "6px 14px", cursor: "pointer", fontSize: 13 }}>
                Todas ({nfesElegiveis.length})
              </button>
            </div>
          )}

          {/* Barra de ação */}
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12, flexWrap: "wrap", gap: 10 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <input type="checkbox"
                checked={selecionadas.size === nfesElegiveis.length && nfesElegiveis.length > 0}
                onChange={selecionarTodas}
                style={{ width: 16, height: 16, cursor: "pointer" }}
              />
              <span style={{ fontSize: 13, color: "#666" }}>
                <strong style={{ color: "#3D1F00" }}>{nfesElegiveis.length}</strong> NF-e(s) pendentes
                {selecionadas.size > 0 && <span style={{ color: "#E87722" }}> — {selecionadas.size} selecionada(s)</span>}
              </span>
            </div>
            <button
              onClick={abrirModalResolver}
              disabled={selecionadas.size === 0 || loadingEmitir}
              style={{
                background: selecionadas.size === 0 ? "#ddd" : "#E87722",
                color: "#fff", border: "none", borderRadius: 8,
                padding: "10px 22px", cursor: selecionadas.size === 0 ? "not-allowed" : "pointer",
                fontWeight: 700, fontSize: 14, display: "flex", alignItems: "center", gap: 8,
              }}>
              <ArrowUUpLeft size={18} />
              {loadingEmitir ? "Emitindo…" : `Emitir ${modalidade === "lote" ? "em Lote" : "Individual"} (${selecionadas.size})`}
            </button>
          </div>

          {/* Lista */}
          {loading ? (
            <div style={{ textAlign: "center", padding: 48, color: "#888" }}>Carregando NF-es…</div>
          ) : nfesElegiveis.length === 0 ? (
            <div style={{ textAlign: "center", padding: 64, background: "#fafafa", borderRadius: 10, border: "1px solid #eee" }}>
              <CheckCircle size={48} color="#2D5016" />
              <p style={{ color: "#2D5016", fontWeight: 600, marginTop: 12 }}>Nenhuma NF-e pendente de retorno simbólico.</p>
              <p style={{ color: "#aaa", fontSize: 13 }}>Todas as NF-es importadas e finalizadas já tiveram retorno emitido.</p>
            </div>
          ) : (
            <div style={{ background: "#fff", borderRadius: 10, border: "1px solid #eee", overflow: "hidden" }}>
              <table style={{ width: "100%", borderCollapse: "collapse" }}>
                <thead>
                  <tr style={{ background: "#fafafa" }}>
                    <th style={{ padding: "10px 14px", width: 40 }}></th>
                    {["NF-e / Chave", "Emitente", "Destinatário", "Valor", "Data Emissão", "Separação"].map(h => (
                      <th key={h} style={{ padding: "10px 14px", textAlign: "left", fontSize: 12, color: "#888", fontWeight: 600, borderBottom: "1px solid #eee" }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {nfesElegiveis.map(nfe => (
                    <tr key={nfe.id}
                      onClick={() => toggleSelecao(nfe.id)}
                      style={{
                        borderBottom: "1px solid #f5f5f5",
                        background: selecionadas.has(nfe.id) ? "#fff8f0" : undefined,
                        cursor: "pointer",
                        transition: "background 0.15s",
                      }}>
                      <td style={{ padding: "12px 14px" }}>
                        <input type="checkbox" checked={selecionadas.has(nfe.id)} onChange={() => toggleSelecao(nfe.id)}
                          onClick={e => e.stopPropagation()}
                          style={{ width: 16, height: 16, cursor: "pointer", accentColor: "#E87722" }} />
                      </td>
                      <td style={{ padding: "12px 14px" }}>
                        <div style={{ fontWeight: 600, color: "#3D1F00", fontSize: 13 }}>
                          Nº {nfe.numero ?? "s/n"} / {nfe.serie ?? "-"}
                        </div>
                        <div style={{ fontSize: 10, color: "#aaa", fontFamily: "monospace", marginTop: 2 }}>
                          {nfe.chaveAcesso?.slice(0, 22)}…
                        </div>
                      </td>
                      <td style={{ padding: "12px 14px" }}>
                        <div style={{ fontSize: 13 }}>{nfe.emitenteNome ?? "-"}</div>
                        <div style={{ fontSize: 11, color: "#aaa" }}>{nfe.emitenteCnpj ?? "-"} • {nfe.emitenteUf ?? "-"}</div>
                      </td>
                      <td style={{ padding: "12px 14px" }}>
                        <div style={{ fontSize: 13 }}>{nfe.destinatarioNome ?? "-"}</div>
                        <div style={{ fontSize: 11, color: "#aaa" }}>{nfe.destinatarioCnpj ?? "-"} • {nfe.destinatarioUf ?? "-"}</div>
                      </td>
                      <td style={{ padding: "12px 14px", fontWeight: 600, color: "#2D5016" }}>
                        R$ {(nfe.valorTotal ?? 0).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
                      </td>
                      <td style={{ padding: "12px 14px", fontSize: 12, color: "#888" }}>
                        {nfe.dataEmissao ? new Date(nfe.dataEmissao).toLocaleDateString("pt-BR") : "-"}
                      </td>
                      <td style={{ padding: "12px 14px" }}>
                        {nfe.separacao ? (
                          <span style={{ background: "#e8f5e9", color: "#2D5016", borderRadius: 4, padding: "3px 8px", fontSize: 11, fontWeight: 600 }}>
                            ✔ Sep #{nfe.separacao.id} Checkout OK
                          </span>
                        ) : (
                          <span style={{ color: "#888", fontSize: 11 }}>—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ── SUBTAB: HISTÓRICO ── */}
      {subtab === "historico" && (
        <div>
          {retornosEmitidos.length === 0 ? (
            <div style={{ textAlign: "center", padding: 64, background: "#fafafa", borderRadius: 10, border: "1px solid #eee" }}>
              <Scroll size={48} color="#ddd" />
              <p style={{ color: "#aaa", marginTop: 12 }}>Nenhum retorno simbólico emitido ainda.</p>
            </div>
          ) : (
            <div style={{ background: "#fff", borderRadius: 10, border: "1px solid #eee", overflow: "hidden" }}>
              <table style={{ width: "100%", borderCollapse: "collapse" }}>
                <thead>
                  <tr style={{ background: "#fafafa" }}>
                    {["Nº / Série", "Modalidade", "NF-es vinculadas", "Destinatário", "Valor Total", "Ambiente", "Status", "Data", "Ações"].map(h => (
                      <th key={h} style={{ padding: "10px 14px", textAlign: "left", fontSize: 12, color: "#888", fontWeight: 600, borderBottom: "1px solid #eee" }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {retornosEmitidos.map(ret => (
                    <tr key={ret.id} style={{ borderBottom: "1px solid #f5f5f5" }}>
                      <td style={{ padding: "12px 14px" }}>
                        <div style={{ fontWeight: 700, color: "#3D1F00" }}>{ret.numero}/{ret.serie}</div>
                      </td>
                      <td style={{ padding: "12px 14px" }}>
                        <span style={{
                          background: ret.modalidade === "lote" ? "#e8f4f8" : "#f0f0f0",
                          color: ret.modalidade === "lote" ? "#0c5460" : "#333",
                          borderRadius: 4, padding: "2px 8px", fontSize: 12, fontWeight: 600,
                        }}>
                          {ret.modalidade === "lote" ? "Lote" : "Individual"}
                        </span>
                      </td>
                      <td style={{ padding: "12px 14px", textAlign: "center", fontWeight: 700, color: "#3D1F00" }}>{ret.quantidadeNfsVinculadas}</td>
                      <td style={{ padding: "12px 14px", fontSize: 13 }}>{ret.destinatarioRazao ?? "—"}</td>
                      <td style={{ padding: "12px 14px", fontWeight: 600, color: "#2D5016" }}>
                        R$ {(ret.valorTotalMercadorias ?? 0).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
                      </td>
                      <td style={{ padding: "12px 14px" }}>
                        <span style={{
                          background: ret.ambiente === "producao" ? "#fff3cd" : "#e8f4f8",
                          color: ret.ambiente === "producao" ? "#856404" : "#0c5460",
                          borderRadius: 4, padding: "2px 8px", fontSize: 11, fontWeight: 600,
                        }}>{ret.ambiente === "producao" ? "PRODUÇÃO" : "HOMOLOGAÇÃO"}</span>
                      </td>
                      <td style={{ padding: "12px 14px" }}>
                        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                          <span style={{
                            background: ret.status === "emitido" ? "#e8f5e9" : "#fce4e4",
                            color: ret.status === "emitido" ? "#2D5016" : "#c0392b",
                            borderRadius: 4, padding: "3px 10px", fontSize: 12, fontWeight: 600,
                          }}>{ret.status === "emitido" ? "Emitido" : "Cancelado"}</span>
                          {(ret as any).regimeNaoFiscal && (
                            <span style={{ background: "#fff0e6", color: "#c0392b", borderRadius: 4, padding: "2px 8px", fontSize: 10, fontWeight: 700 }}>
                              NÃO FISCAL
                            </span>
                          )}
                        </div>
                      </td>
                      <td style={{ padding: "12px 14px", fontSize: 12, color: "#888" }}>
                        {ret.createdAt ? new Date(ret.createdAt).toLocaleDateString("pt-BR") : "—"}
                      </td>
                      <td style={{ padding: "12px 14px" }}>
                        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                          <button onClick={() => abrirPdf(ret)}
                            style={{ background: "#e8f4f8", color: "#0c5460", border: "none", borderRadius: 6, padding: "5px 10px", cursor: "pointer", fontSize: 12, display: "flex", alignItems: "center", gap: 4 }}>
                            <FileText size={13} /> Ver
                          </button>
                          <button
                            onClick={() => baixarDANFE(ret)}
                            disabled={danfeLoading === ret.id}
                            style={{ background: "#fff3e0", color: "#E65100", border: "1px solid #ffb74d", borderRadius: 6, padding: "5px 10px", cursor: "pointer", fontSize: 12, display: "flex", alignItems: "center", gap: 4, opacity: danfeLoading === ret.id ? 0.6 : 1 }}
                            title="Baixar DANFE (PDF padrão SEFAZ)"
                          >
                            <FilePdf size={13} /> DANFE
                          </button>
                          <button
                            onClick={() => baixarXML(ret)}
                            disabled={danfeLoading === ret.id}
                            style={{ background: "#f3e5f5", color: "#7B1FA2", border: "1px solid #ce93d8", borderRadius: 6, padding: "5px 10px", cursor: "pointer", fontSize: 12, display: "flex", alignItems: "center", gap: 4, opacity: danfeLoading === ret.id ? 0.6 : 1 }}
                            title="Baixar XML NF-e 4.00"
                          >
                            <FileCode size={13} /> XML
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ── SUBTAB: SEQUÊNCIA ── */}
      {subtab === "sequencia" && (
        <div style={{ maxWidth: 700 }}>
          <div style={{ background: "#fff8e1", border: "1px solid #ffe082", borderRadius: 8, padding: 16, marginBottom: 24, fontSize: 13, color: "#856404" }}>
            <strong>Virada de Chave para Produção:</strong> Em homologação, a numeração começa em 000001 automaticamente.
            Ao migrar para produção, edite o número inicial abaixo para seguir a sequência SEFAZ correta.
          </div>
          {sequencias.length === 0 ? (
            <div style={{ textAlign: "center", padding: 48, color: "#888" }}>
              Nenhuma série configurada. Será criada automaticamente na primeira emissão.
            </div>
          ) : (
            <div style={{ background: "#fff", borderRadius: 10, border: "1px solid #eee", overflow: "hidden", marginBottom: 24 }}>
              <table style={{ width: "100%", borderCollapse: "collapse" }}>
                <thead>
                  <tr style={{ background: "#fafafa" }}>
                    {["ID", "Prefixo", "Série", "Ambiente", "Último Nº Emitido", "Próximo Nº", "Ações"].map(h => (
                      <th key={h} style={{ padding: "10px 14px", textAlign: "left", fontSize: 12, color: "#888", fontWeight: 600, borderBottom: "1px solid #eee" }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {sequencias.map(seq => (
                    <tr key={seq.id} style={{ borderBottom: "1px solid #f5f5f5" }}>
                      <td style={{ padding: "10px 14px", color: "#888" }}>#{seq.id}</td>
                      <td style={{ padding: "10px 14px", fontWeight: 700, color: "#3D1F00" }}>{seq.prefixo}</td>
                      <td style={{ padding: "10px 14px" }}>{seq.serie}</td>
                      <td style={{ padding: "10px 14px" }}>
                        <span style={{
                          background: seq.ambiente === "producao" ? "#fff3cd" : "#e8f4f8",
                          color: seq.ambiente === "producao" ? "#856404" : "#0c5460",
                          borderRadius: 4, padding: "2px 8px", fontSize: 11, fontWeight: 600,
                        }}>{seq.ambiente === "producao" ? "PRODUÇÃO" : "HOMOLOGAÇÃO"}</span>
                      </td>
                      <td style={{ padding: "10px 14px", fontFamily: "monospace", fontWeight: 600 }}>{String(seq.ultimoNumero).padStart(6, "0")}</td>
                      <td style={{ padding: "10px 14px", fontFamily: "monospace", color: "#E87722", fontWeight: 700 }}>{String(seq.ultimoNumero + 1).padStart(6, "0")}</td>
                      <td style={{ padding: "10px 14px" }}>
                        <button onClick={() => setEditSeq({ id: seq.id, ultimoNumero: seq.ultimoNumero, prefixo: seq.prefixo })}
                          style={{ background: "#fff8e1", color: "#856404", border: "1px solid #ffe082", borderRadius: 6, padding: "5px 10px", cursor: "pointer", fontSize: 12 }}>
                          Editar
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {editSeq && (
            <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)", zIndex: 9999, display: "flex", alignItems: "center", justifyContent: "center" }}>
              <div style={{ background: "#fff", borderRadius: 12, padding: 28, width: 440, boxShadow: "0 8px 32px rgba(0,0,0,0.2)" }}>
                <h3 style={{ margin: "0 0 8px", color: "#3D1F00" }}>Editar Sequência</h3>
                <p style={{ fontSize: 13, color: "#888", margin: "0 0 20px" }}>Use ao migrar para produção para ajustar o número inicial conforme SEFAZ.</p>
                <div style={{ marginBottom: 14 }}>
                  <label style={{ fontSize: 12, color: "#666", display: "block", marginBottom: 4 }}>Prefixo</label>
                  <input value={editSeq.prefixo} onChange={e => setEditSeq({ ...editSeq, prefixo: e.target.value })}
                    style={{ width: "100%", padding: "9px 12px", borderRadius: 6, border: "1px solid #ddd", fontSize: 13, boxSizing: "border-box" }} />
                </div>
                <div style={{ marginBottom: 20 }}>
                  <label style={{ fontSize: 12, color: "#666", display: "block", marginBottom: 4 }}>Último número emitido (o próximo será este + 1)</label>
                  <input type="number" value={editSeq.ultimoNumero}
                    onChange={e => setEditSeq({ ...editSeq, ultimoNumero: Number(e.target.value) })}
                    style={{ width: "100%", padding: "9px 12px", borderRadius: 6, border: "1px solid #ddd", fontSize: 13, boxSizing: "border-box" }} />
                  <div style={{ fontSize: 12, color: "#E87722", marginTop: 4 }}>
                    Próximo: <strong>{String(editSeq.ultimoNumero + 1).padStart(6, "0")}</strong>
                  </div>
                </div>
                <div style={{ display: "flex", gap: 10 }}>
                  <button onClick={salvarSequencia}
                    style={{ background: "#E87722", color: "#fff", border: "none", borderRadius: 8, padding: "10px 20px", cursor: "pointer", fontWeight: 600 }}>
                    Salvar
                  </button>
                  <button onClick={() => setEditSeq(null)}
                    style={{ background: "#f5f5f5", color: "#333", border: "none", borderRadius: 8, padding: "10px 20px", cursor: "pointer" }}>
                    Cancelar
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════
          MODAL: RESOLVER NF DE REMESSA (abre ao clicar em Emitir)
          ══════════════════════════════════════════════════════════ */}
      {showModalResolver && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.65)", zIndex: 10000, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <div style={{ background: "#fff", borderRadius: 12, width: "96%", maxWidth: 900, maxHeight: "90vh", overflow: "hidden", boxShadow: "0 8px 40px rgba(0,0,0,0.35)", display: "flex", flexDirection: "column" }}>

            {/* Header */}
            <div style={{ background: "#3D1F00", color: "#fff", padding: "16px 24px", display: "flex", alignItems: "center", justifyContent: "space-between", flexShrink: 0 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <span style={{ fontSize: 22 }}>🔍</span>
                <div>
                  <div style={{ fontWeight: 700, fontSize: 16 }}>NF-es de Remessa Identificadas Automaticamente</div>
                  <div style={{ fontSize: 12, opacity: 0.8 }}>
                    {selecionadas.size} NF-e(s) selecionada(s) para retorno • Sistema buscou por produtos em comum (FIFO sugerido)
                  </div>
                </div>
              </div>
              <button onClick={() => setShowModalResolver(false)}
                style={{ background: "rgba(255,255,255,0.15)", color: "#fff", border: "none", borderRadius: 6, padding: "6px 14px", cursor: "pointer", fontSize: 18, fontWeight: 700 }}>
                ✕
              </button>
            </div>

            {/* Body */}
            <div style={{ overflowY: "auto", flex: 1, padding: 24 }}>
              {loadingResolver ? (
                <div style={{ textAlign: "center", padding: 60, color: "#888" }}>
                  <div style={{ fontSize: 36, marginBottom: 12 }}>🔍</div>
                  <p style={{ fontWeight: 600 }}>Identificando NF-es de remessa com saldo…</p>
                  <p style={{ fontSize: 13, color: "#aaa" }}>Cruzando produtos das NF-es selecionadas com NF-es de entrada</p>
                </div>
              ) : resolverErro ? (
                <div style={{ textAlign: "center", padding: 48, color: "#c0392b" }}>
                  <div style={{ fontSize: 36, marginBottom: 12 }}>⚠</div>
                  <p style={{ fontWeight: 600 }}>Erro ao resolver NF-es de remessa</p>
                  <p style={{ fontSize: 13 }}>{resolverErro}</p>
                </div>
              ) : nfesRemessaResolvidas.length === 0 ? (
                <div style={{ textAlign: "center", padding: 48 }}>
                  <div style={{ fontSize: 40, marginBottom: 12 }}>📭</div>
                  <p style={{ fontWeight: 600, color: "#856404" }}>Nenhuma NF de remessa encontrada automaticamente</p>
                  <p style={{ fontSize: 13, color: "#888", marginBottom: 20 }}>
                    O sistema não encontrou NF-es de entrada com saldo para os produtos das NF-es selecionadas.<br />
                    Isso pode acontecer em migrações ou quando a NF de remessa não foi importada.
                  </p>
                  <button
                    onClick={() => { setShowModalResolver(false); setShowModalManual(true); setManualResultado(null); setManualErro(null); }}
                    style={{ background: "#E87722", color: "#fff", border: "none", borderRadius: 8, padding: "10px 22px", cursor: "pointer", fontWeight: 700, fontSize: 14 }}>
                    🔗 Vincular NF de Remessa Manualmente
                  </button>
                  <div style={{ marginTop: 16 }}>
                    <button
                      onClick={() => confirmarEEmitir(true)}
                      style={{ background: "#f5f5f5", color: "#666", border: "1px solid #ddd", borderRadius: 8, padding: "8px 18px", cursor: "pointer", fontSize: 13 }}>
                      Emitir mesmo sem referência de remessa
                    </button>
                  </div>
                </div>
              ) : (
                <div>
                  <div style={{ background: "#e8f5e9", border: "1px solid #a5d6a7", borderRadius: 8, padding: "10px 16px", marginBottom: 20, fontSize: 13, color: "#2D5016" }}>
                    <strong>✔ {nfesRemessaResolvidas.length} NF(s) de remessa encontrada(s)</strong> com saldo para os produtos das NF-es selecionadas.
                    A primeira (mais antiga — FIFO) foi pré-selecionada. Você pode trocar se necessário.
                  </div>

                  {/* NF confirmada preview */}
                  {nfRemessaConfirmada && (
                    <div style={{ background: "#fff8e1", border: "1px solid #ffe082", borderRadius: 8, padding: "12px 16px", marginBottom: 16, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
                      <div>
                        <div style={{ fontSize: 12, color: "#856404", fontWeight: 600, marginBottom: 4 }}>NF de Remessa Selecionada:</div>
                        <div style={{ fontWeight: 700, color: "#3D1F00" }}>
                          Nº {nfRemessaConfirmada.numero ?? "s/n"} / Série {nfRemessaConfirmada.serie ?? "-"}
                          {nfRemessaConfirmada.origemManual && <span style={{ marginLeft: 8, background: "#e0e0e0", borderRadius: 4, padding: "2px 6px", fontSize: 11, color: "#555" }}>Manual</span>}
                        </div>
                        <div style={{ fontSize: 12, color: "#555" }}>{nfRemessaConfirmada.emitenteNome ?? nfRemessaConfirmada.emitenteCnpj}</div>
                        {nfRemessaConfirmada.chaveAcesso && (
                          <div style={{ fontSize: 11, color: "#aaa", fontFamily: "monospace" }}>
                            {nfRemessaConfirmada.chaveAcesso.slice(0, 22)}…{nfRemessaConfirmada.chaveAcesso.slice(-4)}
                          </div>
                        )}
                      </div>
                      <button onClick={() => setNfRemessaConfirmada(null)}
                        style={{ background: "#fee2e2", color: "#c0392b", border: "none", borderRadius: 6, padding: "6px 12px", cursor: "pointer", fontWeight: 700, fontSize: 13 }}>
                        ✕ Trocar
                      </button>
                    </div>
                  )}

                  {/* Tabela de NF-es de remessa resolvidas */}
                  <table style={{ width: "100%", borderCollapse: "collapse" }}>
                    <thead>
                      <tr style={{ background: "#fafafa" }}>
                        {["", "Nº NF / Série", "Emitente", "Data Emissão", "Saldo Remanescente", "Produtos em comum", ""].map((h, i) => (
                          <th key={i} style={{ padding: "10px 12px", textAlign: "left", fontSize: 12, color: "#888", fontWeight: 600, borderBottom: "2px solid #eee" }}>{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {nfesRemessaResolvidas.map((nf: any, idx: number) => (
                        <tr key={nf.id ?? idx}
                          style={{
                            borderBottom: "1px solid #f5f5f5",
                            background: nfRemessaConfirmada?.id === nf.id ? "#e8f5e9" : undefined,
                            transition: "background 0.15s",
                          }}>
                          <td style={{ padding: "12px 12px", width: 36 }}>
                            {nf.sugeridaFifo && (
                              <span style={{ background: "#E87722", color: "#fff", borderRadius: 4, padding: "2px 6px", fontSize: 10, fontWeight: 700, whiteSpace: "nowrap" }}>
                                FIFO
                              </span>
                            )}
                          </td>
                          <td style={{ padding: "12px 12px" }}>
                            <div style={{ fontWeight: 700, color: "#3D1F00", fontSize: 13 }}>Nº {nf.numero ?? "s/n"} / {nf.serie ?? "-"}</div>
                            <div style={{ fontSize: 10, color: "#aaa", fontFamily: "monospace", marginTop: 2 }}>{nf.chaveAcesso?.slice(0, 22)}…</div>
                          </td>
                          <td style={{ padding: "12px 12px" }}>
                            <div style={{ fontSize: 13 }}>{nf.emitenteNome ?? "-"}</div>
                            <div style={{ fontSize: 11, color: "#aaa" }}>{nf.emitenteCnpj ?? "-"}</div>
                          </td>
                          <td style={{ padding: "12px 12px", fontSize: 12, color: "#888" }}>
                            {nf.dataEmissao ? new Date(nf.dataEmissao).toLocaleDateString("pt-BR") : "-"}
                          </td>
                          <td style={{ padding: "12px 12px" }}>
                            <span style={{
                              background: (nf.saldoRemanescente ?? 0) > 0 ? "#e8f5e9" : "#fff3e0",
                              color: (nf.saldoRemanescente ?? 0) > 0 ? "#2D5016" : "#e65100",
                              borderRadius: 6, padding: "3px 10px", fontSize: 13, fontWeight: 700,
                            }}>
                              {nf.saldoRemanescente ?? 0} un.
                            </span>
                          </td>
                          <td style={{ padding: "12px 12px" }}>
                            <div style={{ fontSize: 12, color: "#555" }}>
                              {nf.qtdProdutosEmComum ?? 0} produto(s) em comum
                            </div>
                            {(nf.produtosEmComum ?? []).slice(0, 2).map((p: any, pi: number) => (
                              <div key={pi} style={{ fontSize: 11, color: "#aaa" }}>• {p.descricao} ({p.quantidade} {p.unidade ?? "un"})</div>
                            ))}
                            {(nf.produtosEmComum ?? []).length > 2 && (
                              <div style={{ fontSize: 11, color: "#aaa" }}>+{nf.produtosEmComum.length - 2} mais…</div>
                            )}
                          </td>
                          <td style={{ padding: "12px 12px" }}>
                            <button
                              onClick={() => setNfRemessaConfirmada(nf)}
                              style={{
                                background: nfRemessaConfirmada?.id === nf.id ? "#2D5016" : "#E87722",
                                color: "#fff", border: "none", borderRadius: 6,
                                padding: "7px 14px", cursor: "pointer", fontWeight: 700, fontSize: 13,
                                whiteSpace: "nowrap",
                              }}>
                              {nfRemessaConfirmada?.id === nf.id ? "✔ Selecionada" : "Selecionar"}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>

                  {/* Opção de vincular manual mesmo com resultados */}
                  <div style={{ marginTop: 16, padding: "10px 14px", background: "#fafafa", borderRadius: 8, border: "1px solid #eee", fontSize: 13, color: "#888" }}>
                    A NF de remessa correta não está na lista?{" "}
                    <button
                      onClick={() => { setShowModalResolver(false); setShowModalManual(true); setManualResultado(null); setManualErro(null); }}
                      style={{ background: "none", border: "none", color: "#E87722", fontWeight: 700, cursor: "pointer", fontSize: 13, padding: 0 }}>
                      Vincular manualmente →
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Footer */}
            <div style={{ borderTop: "1px solid #eee", padding: "14px 24px", display: "flex", justifyContent: "space-between", alignItems: "center", flexShrink: 0, gap: 10, flexWrap: "wrap" }}>
              <button onClick={() => setShowModalResolver(false)}
                style={{ background: "#f5f5f5", color: "#333", border: "1px solid #ddd", borderRadius: 7, padding: "9px 20px", cursor: "pointer", fontSize: 13 }}>
                Cancelar
              </button>
              <button
                onClick={() => confirmarEEmitir()}
                disabled={!nfRemessaConfirmada || loadingEmitir}
                style={{
                  background: !nfRemessaConfirmada ? "#ddd" : "#2D5016",
                  color: "#fff", border: "none", borderRadius: 8,
                  padding: "10px 28px", cursor: !nfRemessaConfirmada ? "not-allowed" : "pointer",
                  fontWeight: 700, fontSize: 14, display: "flex", alignItems: "center", gap: 8,
                }}>
                <ArrowUUpLeft size={18} />
                {loadingEmitir ? "Emitindo…" : `Confirmar e Emitir ${modalidade === "lote" ? "em Lote" : "Individual"}`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════
          MODAL: VINCULAÇÃO MANUAL (casos de migração)
          ══════════════════════════════════════════════════════════ */}
      {showModalManual && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.65)", zIndex: 10001, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <div style={{ background: "#fff", borderRadius: 12, width: "94%", maxWidth: 640, maxHeight: "90vh", overflow: "hidden", boxShadow: "0 8px 40px rgba(0,0,0,0.35)", display: "flex", flexDirection: "column" }}>

            {/* Header */}
            <div style={{ background: "#856404", color: "#fff", padding: "16px 24px", display: "flex", alignItems: "center", justifyContent: "space-between", flexShrink: 0 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <span style={{ fontSize: 22 }}>🔗</span>
                <div>
                  <div style={{ fontWeight: 700, fontSize: 16 }}>Vincular NF de Remessa Manualmente</div>
                  <div style={{ fontSize: 12, opacity: 0.85 }}>Para NF-es que existem fisicamente mas não foram importadas no sistema (migração)</div>
                </div>
              </div>
              <button onClick={() => setShowModalManual(false)}
                style={{ background: "rgba(255,255,255,0.15)", color: "#fff", border: "none", borderRadius: 6, padding: "6px 14px", cursor: "pointer", fontSize: 18, fontWeight: 700 }}>
                ✕
              </button>
            </div>

            {/* Body */}
            <div style={{ overflowY: "auto", flex: 1, padding: 24 }}>
              <div style={{ background: "#fff8e1", border: "1px solid #ffe082", borderRadius: 8, padding: "10px 14px", marginBottom: 20, fontSize: 13, color: "#856404" }}>
                ⚠ Use esta opção somente quando a NF de remessa original existe mas <strong>não foi importada</strong> neste sistema.
                O vínculo será registrado nas observações do retorno simbólico para fins de rastreabilidade.
              </div>

              {manualResultado ? (
                // Resultado da validação
                <div>
                  <div style={{ background: "#e8f5e9", border: "1px solid #a5d6a7", borderRadius: 8, padding: 16, marginBottom: 20 }}>
                    <div style={{ fontWeight: 700, color: "#2D5016", marginBottom: 8, fontSize: 15 }}>✔ NF validada com sucesso</div>
                    <div style={{ fontSize: 13, color: "#333" }}>
                      <div><strong>Chave:</strong> <span style={{ fontFamily: "monospace", fontSize: 11 }}>{manualResultado.chaveAcesso}</span></div>
                      <div><strong>Número:</strong> {manualResultado.numero} / Série {manualResultado.serie}</div>
                      <div><strong>Emitente:</strong> {manualResultado.emitenteNome} ({manualResultado.emitenteCnpj})</div>
                      {manualResultado.nfeEncontradaNoSistema && (
                        <div style={{ marginTop: 8, color: "#E87722", fontWeight: 600 }}>
                          ℹ Esta NF já existe importada no sistema. Considere usar a seleção automática.
                        </div>
                      )}
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: 10 }}>
                    <button onClick={confirmarManualNoResolver}
                      style={{ background: "#E87722", color: "#fff", border: "none", borderRadius: 8, padding: "10px 22px", cursor: "pointer", fontWeight: 700, fontSize: 14, flex: 1 }}>
                      Usar esta NF no Retorno Simbólico →
                    </button>
                    <button onClick={() => setManualResultado(null)}
                      style={{ background: "#f5f5f5", color: "#333", border: "1px solid #ddd", borderRadius: 8, padding: "10px 16px", cursor: "pointer" }}>
                      Corrigir
                    </button>
                  </div>
                </div>
              ) : (
                // Formulário
                <div>
                  <div style={{ marginBottom: 14 }}>
                    <label style={{ fontSize: 12, color: "#666", display: "block", marginBottom: 4, fontWeight: 600 }}>
                      Chave NF-e (44 dígitos) *
                    </label>
                    <input
                      value={manualChave}
                      onChange={e => setManualChave(e.target.value.replace(/\D/g, "").slice(0, 44))}
                      placeholder="Ex: 35230112345678000195550010000001231234567890"
                      maxLength={44}
                      style={{ width: "100%", padding: "9px 12px", borderRadius: 6, border: `1px solid ${manualChave.length > 0 && manualChave.length !== 44 ? "#c0392b" : "#ddd"}`, fontSize: 12, boxSizing: "border-box", fontFamily: "monospace" }}
                    />
                    <div style={{ fontSize: 11, color: manualChave.length === 44 ? "#2D5016" : "#aaa", marginTop: 3 }}>
                      {manualChave.length}/44 dígitos {manualChave.length === 44 ? "✔" : ""}
                    </div>
                  </div>

                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 14 }}>
                    <div>
                      <label style={{ fontSize: 12, color: "#666", display: "block", marginBottom: 4, fontWeight: 600 }}>Número NF *</label>
                      <input value={manualNumero} onChange={e => setManualNumero(e.target.value)}
                        placeholder="Ex: 000001234"
                        style={{ width: "100%", padding: "9px 12px", borderRadius: 6, border: "1px solid #ddd", fontSize: 13, boxSizing: "border-box" }} />
                    </div>
                    <div>
                      <label style={{ fontSize: 12, color: "#666", display: "block", marginBottom: 4, fontWeight: 600 }}>Série</label>
                      <input value={manualSerie} onChange={e => setManualSerie(e.target.value)}
                        placeholder="Ex: 001"
                        style={{ width: "100%", padding: "9px 12px", borderRadius: 6, border: "1px solid #ddd", fontSize: 13, boxSizing: "border-box" }} />
                    </div>
                  </div>

                  <div style={{ marginBottom: 14 }}>
                    <label style={{ fontSize: 12, color: "#666", display: "block", marginBottom: 4, fontWeight: 600 }}>Razão Social Emitente *</label>
                    <input value={manualRazao} onChange={e => setManualRazao(e.target.value)}
                      placeholder="Ex: EMPRESA DEPOSITANTE LTDA"
                      style={{ width: "100%", padding: "9px 12px", borderRadius: 6, border: "1px solid #ddd", fontSize: 13, boxSizing: "border-box" }} />
                  </div>

                  <div style={{ marginBottom: 14 }}>
                    <label style={{ fontSize: 12, color: "#666", display: "block", marginBottom: 4, fontWeight: 600 }}>CNPJ Emitente *</label>
                    <input value={manualCnpj} onChange={e => setManualCnpj(e.target.value)}
                      placeholder="Ex: 12.345.678/0001-90"
                      style={{ width: "100%", padding: "9px 12px", borderRadius: 6, border: "1px solid #ddd", fontSize: 13, boxSizing: "border-box" }} />
                  </div>

                  <div style={{ marginBottom: 20 }}>
                    <label style={{ fontSize: 12, color: "#666", display: "block", marginBottom: 4 }}>Observação (opcional)</label>
                    <textarea value={manualObs} onChange={e => setManualObs(e.target.value)} rows={2}
                      placeholder="Ex: NF emitida antes da migração do sistema"
                      style={{ width: "100%", padding: "9px 12px", borderRadius: 6, border: "1px solid #ddd", fontSize: 13, boxSizing: "border-box", resize: "vertical" }} />
                  </div>

                  {manualErro && (
                    <div style={{ background: "#fce4e4", border: "1px solid #f5c6c6", borderRadius: 6, padding: "10px 14px", marginBottom: 16, color: "#c0392b", fontSize: 13 }}>
                      ⚠ {manualErro}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Footer */}
            {!manualResultado && (
              <div style={{ borderTop: "1px solid #eee", padding: "12px 24px", display: "flex", justifyContent: "space-between", gap: 10, flexShrink: 0 }}>
                <button onClick={() => setShowModalManual(false)}
                  style={{ background: "#f5f5f5", color: "#333", border: "1px solid #ddd", borderRadius: 7, padding: "9px 20px", cursor: "pointer", fontSize: 13 }}>
                  Cancelar
                </button>
                <button onClick={submeterManual} disabled={loadingManual}
                  style={{ background: "#856404", color: "#fff", border: "none", borderRadius: 8, padding: "10px 24px", cursor: loadingManual ? "not-allowed" : "pointer", fontWeight: 700, fontSize: 14 }}>
                  {loadingManual ? "Validando…" : "Validar e Vincular"}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── MODAL PDF ── */}
      {pdfModal && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", zIndex: 9999, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <div style={{ background: "#fff", borderRadius: 12, padding: 0, width: "90%", maxWidth: 760, maxHeight: "90vh", overflow: "hidden", boxShadow: "0 8px 40px rgba(0,0,0,0.3)" }}>
            <div style={{ background: "#3D1F00", color: "#fff", padding: "16px 24px", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <Scroll size={22} />
                <span style={{ fontWeight: 700, fontSize: 16 }}>NRS-{pdfModal.retorno.numero} — Retorno Simbólico</span>
              </div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button
                  onClick={() => baixarDANFE(pdfModal.retorno)}
                  disabled={danfeLoading === pdfModal.retorno.id}
                  style={{ background: "#E87722", color: "#fff", border: "none", borderRadius: 6, padding: "7px 14px", cursor: "pointer", fontWeight: 600, display: "flex", alignItems: "center", gap: 6, fontSize: 13, opacity: danfeLoading === pdfModal.retorno.id ? 0.6 : 1 }}
                  title="Baixar DANFE no formato padrão SEFAZ"
                >
                  <FilePdf size={16} /> DANFE PDF
                </button>
                <button
                  onClick={() => baixarXML(pdfModal.retorno)}
                  disabled={danfeLoading === pdfModal.retorno.id}
                  style={{ background: "#7B1FA2", color: "#fff", border: "none", borderRadius: 6, padding: "7px 14px", cursor: "pointer", fontWeight: 600, display: "flex", alignItems: "center", gap: 6, fontSize: 13, opacity: danfeLoading === pdfModal.retorno.id ? 0.6 : 1 }}
                  title="Baixar XML NF-e 4.00"
                >
                  <FileCode size={16} /> XML NF-e
                </button>
                <button onClick={() => window.print()}
                  style={{ background: "rgba(255,255,255,0.2)", color: "#fff", border: "1px solid rgba(255,255,255,0.3)", borderRadius: 6, padding: "7px 14px", cursor: "pointer", display: "flex", alignItems: "center", gap: 6, fontSize: 13 }}>
                  <Printer size={16} /> Imprimir
                </button>
                <button onClick={() => setPdfModal(null)}
                  style={{ background: "rgba(255,255,255,0.15)", color: "#fff", border: "none", borderRadius: 6, padding: "7px 14px", cursor: "pointer", fontSize: 13 }}>
                  Fechar
                </button>
              </div>
            </div>
            <div id="retorno-simbolico-pdf" style={{ padding: 32, overflowY: "auto", maxHeight: "calc(90vh - 70px)" }}>
              <div style={{ textAlign: "center", marginBottom: 24, borderBottom: "2px solid #3D1F00", paddingBottom: 16 }}>
                <div style={{ fontSize: 11, color: "#888", marginBottom: 4 }}>DOCUMENTO FISCAL AUXILIAR — RETORNO SIMBÓLICO 3PL</div>
                <div style={{ fontSize: 22, fontWeight: 800, color: "#3D1F00" }}>NRS-{pdfModal.retorno.numero}</div>
                <div style={{ fontSize: 13, color: "#666" }}>Série {pdfModal.retorno.serie} | {pdfModal.retorno.ambiente === "producao" ? "PRODUÇÃO" : "HOMOLOGAÇÃO"}</div>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 20, marginBottom: 20 }}>
                <div style={{ background: "#fafafa", borderRadius: 8, padding: 16 }}>
                  <div style={{ fontSize: 11, color: "#888", fontWeight: 600, marginBottom: 8, textTransform: "uppercase" }}>Emitente</div>
                  <div style={{ fontSize: 14, fontWeight: 700 }}>{pdfModal.retorno.destinatarioRazao ?? "—"}</div>
                  <div style={{ fontSize: 12, color: "#666" }}>CFOP: {pdfModal.retorno.cfop}</div>
                  <div style={{ fontSize: 12, color: "#666" }}>Nat. Op.: {(pdfModal.retorno as any).naturezaOperacao ?? "Retorno Simbólico 3PL"}</div>
                </div>
                <div style={{ background: "#fafafa", borderRadius: 8, padding: 16 }}>
                  <div style={{ fontSize: 11, color: "#888", fontWeight: 600, marginBottom: 8, textTransform: "uppercase" }}>Informações</div>
                  <div style={{ fontSize: 13 }}><strong>Modalidade:</strong> {pdfModal.retorno.modalidade === "lote" ? "Lote" : "Individual"}</div>
                  <div style={{ fontSize: 13 }}><strong>NF-es vinculadas:</strong> {pdfModal.retorno.quantidadeNfsVinculadas}</div>
                  <div style={{ fontSize: 13 }}><strong>Valor total:</strong> R$ {(pdfModal.retorno.valorTotalMercadorias ?? 0).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}</div>
                  <div style={{ fontSize: 13 }}><strong>Data emissão:</strong> {pdfModal.retorno.createdAt ? new Date(pdfModal.retorno.createdAt).toLocaleDateString("pt-BR") : "—"}</div>
                </div>
              </div>
              {/* NF de Remessa referenciada */}
              {(pdfModal.retorno as any).nfEntradaChave && (
                <div style={{ background: "#e8f5e9", border: "1px solid #a5d6a7", borderRadius: 8, padding: 14, marginBottom: 20 }}>
                  <div style={{ fontSize: 11, color: "#2D5016", fontWeight: 700, marginBottom: 6 }}>NF-e DE REMESSA REFERENCIADA</div>
                  <div style={{ fontSize: 13 }}>
                    Nº {(pdfModal.retorno as any).nfEntradaNumero ?? "-"} / Série {(pdfModal.retorno as any).nfEntradaSerie ?? "-"}
                    {" | "}{(pdfModal.retorno as any).nfEntradaRazao ?? "-"}
                  </div>
                  <div style={{ fontSize: 11, color: "#555", fontFamily: "monospace", marginTop: 4 }}>
                    &lt;refNFe&gt;{(pdfModal.retorno as any).nfEntradaChave}&lt;/refNFe&gt;
                  </div>
                </div>
              )}
              {/* Observações */}
              {pdfModal.retorno.observacoes && (
                <div style={{ background: "#fafafa", borderRadius: 8, padding: 16, marginBottom: 20 }}>
                  <div style={{ fontSize: 11, color: "#888", fontWeight: 600, marginBottom: 8, textTransform: "uppercase" }}>Observações</div>
                  <pre style={{ fontSize: 12, whiteSpace: "pre-wrap", color: "#555", margin: 0, fontFamily: "inherit" }}>
                    {pdfModal.retorno.observacoes}
                  </pre>
                </div>
              )}
              {/* NF-es vinculadas */}
              {pdfModal.refs.length > 0 && (
                <div>
                  <div style={{ fontSize: 13, fontWeight: 700, color: "#3D1F00", marginBottom: 12 }}>NF-es Vinculadas ({pdfModal.refs.length})</div>
                  <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
                    <thead>
                      <tr style={{ background: "#fafafa" }}>
                        {["Nº / Série", "Chave de Acesso", "Emitente", "Valor", "Data Emissão"].map(h => (
                          <th key={h} style={{ padding: "8px 12px", textAlign: "left", color: "#888", fontWeight: 600, borderBottom: "1px solid #eee" }}>{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {pdfModal.refs.map((ref: any) => (
                        <tr key={ref.id} style={{ borderBottom: "1px solid #f5f5f5" }}>
                          <td style={{ padding: "8px 12px", fontWeight: 600 }}>{ref.nfeNumero ?? "—"} / {ref.nfeSerie ?? "-"}</td>
                          <td style={{ padding: "8px 12px", fontFamily: "monospace", fontSize: 10, color: "#888" }}>{ref.nfeChave ?? "—"}</td>
                          <td style={{ padding: "8px 12px" }}>{ref.emitenteNome ?? "—"}</td>
                          <td style={{ padding: "8px 12px", fontWeight: 600, color: "#2D5016" }}>
                            R$ {(ref.valorTotal ?? 0).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
                          </td>
                          <td style={{ padding: "8px 12px", color: "#888" }}>
                            {ref.dataEmissao ? new Date(ref.dataEmissao).toLocaleDateString("pt-BR") : "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <div style={{ marginTop: 32, paddingTop: 16, borderTop: "1px solid #eee", textAlign: "center", fontSize: 11, color: "#aaa" }}>
                Documento gerado pelo sistema NT-TEF — Operação sem circulação física de mercadoria — Retorno Simbólico 3PL
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function VinculosRetorno() {
  const [vinculos, setVinculos] = useState<any[]>([]);

  useEffect(() => {
    fetch("/api/fiscal/vinculos").then(r => r.json()).then(d => setVinculos(Array.isArray(d) ? d : []));
  }, []);

  const STATUS_COR: Record<string, string> = {
    pendente: "#E87722",
    retorno_emitido: "#2D5016",
    encerrado: "#888",
  };

  if (vinculos.length === 0) return (
    <div style={{ textAlign: "center", padding: 64 }}>
      <Link size={48} color="#ddd" />
      <p style={{ color: "#aaa", marginTop: 12 }}>Nenhum vínculo registrado ainda.</p>
    </div>
  );

  return (
    <div style={{ background: "#fff", borderRadius: 10, border: "1px solid #eee", overflow: "hidden" }}>
      <table style={{ width: "100%", borderCollapse: "collapse" }}>
        <thead>
          <tr style={{ background: "#fafafa" }}>
            {["#", "Depositante", "NF Remessa", "NF Retorno Simbólico", "Status Ciclo", "Data"].map(h => (
              <th key={h} style={{ padding: "10px 14px", textAlign: "left", fontSize: 12, color: "#888", fontWeight: 600, borderBottom: "1px solid #eee" }}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {vinculos.map((v: any) => (
            <tr key={v.id} style={{ borderBottom: "1px solid #f5f5f5" }}>
              <td style={{ padding: "10px 14px", color: "#888" }}>#{v.id}</td>
              <td style={{ padding: "10px 14px" }}>{v.depositanteId}</td>
              <td style={{ padding: "10px 14px", fontFamily: "monospace", fontSize: 12 }}>#{v.nfeRemessaId ?? v.nfeRemessaEmitidaId ?? "—"}</td>
              <td style={{ padding: "10px 14px", fontFamily: "monospace", fontSize: 12 }}>
                {v.nfeRetornoId ? `#${v.nfeRetornoId}` : <span style={{ color: "#E87722" }}>Pendente</span>}
              </td>
              <td style={{ padding: "10px 14px" }}>
                <span style={{ background: STATUS_COR[v.statusCiclo] + "20", color: STATUS_COR[v.statusCiclo], borderRadius: 4, padding: "3px 10px", fontSize: 12, fontWeight: 600 }}>
                  {v.statusCiclo}
                </span>
              </td>
              <td style={{ padding: "10px 14px", fontSize: 12, color: "#888" }}>
                {v.createdAt ? new Date(v.createdAt).toLocaleDateString("pt-BR") : "—"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

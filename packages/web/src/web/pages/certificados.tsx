import { useState, useEffect, useRef } from "react";
import { Certificate, Upload, Trash, CheckCircle, Warning, ShieldCheck } from "@phosphor-icons/react";

type Cert = {
  id: number;
  depositanteId: number | null;
  cnpjTitular: string;
  razaoSocial: string;
  validade: string | null;
  serialNumber: string | null;
  ativo: boolean;
  createdAt: string;
};

export default function CertificadosPage() {
  const [certs, setCerts] = useState<Cert[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [senha, setSenha] = useState("");
  const [pfxB64, setPfxB64] = useState("");
  const [nomeArquivo, setNomeArquivo] = useState("");
  const [validadeInfo, setValidadeInfo] = useState<{ valido: boolean; diasRestantes: number; validade: string } | null>(null);
  const [toast, setToast] = useState<{ msg: string; tipo: "ok" | "erro" } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const showToast = (msg: string, tipo: "ok" | "erro") => {
    setToast({ msg, tipo });
    setTimeout(() => setToast(null), 4000);
  };

  useEffect(() => { fetchCerts(); }, []);

  async function fetchCerts() {
    setLoading(true);
    const res = await fetch("/api/certificados");
    const data = await res.json();
    setCerts(Array.isArray(data) ? data : []);
    setLoading(false);
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setNomeArquivo(file.name);
    const reader = new FileReader();
    reader.onload = (ev) => {
      const base64 = btoa(String.fromCharCode(...new Uint8Array(ev.target!.result as ArrayBuffer)));
      setPfxB64(base64);
    };
    reader.readAsArrayBuffer(file);
  }

  async function uploadCert() {
    if (!pfxB64) return showToast("Selecione um arquivo .pfx", "erro");
    if (!senha) return showToast("Informe a senha do certificado", "erro");
    setUploading(true);
    const res = await fetch("/api/certificados", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pfxBase64: pfxB64, senha }),
    });
    const data = await res.json();
    setUploading(false);
    if (res.ok) {
      showToast(`Certificado ${data.cnpjTitular} cadastrado com sucesso!`, "ok");
      setPfxB64(""); setSenha(""); setNomeArquivo("");
      fetchCerts();
    } else {
      showToast(data.error ?? "Erro ao cadastrar certificado", "erro");
    }
  }

  async function verificarValidade(id: number) {
    const res = await fetch(`/api/certificados/${id}/validade`);
    const data = await res.json();
    if (res.ok) setValidadeInfo(data);
    else showToast(data.error ?? "Erro ao verificar", "erro");
  }

  async function deletarCert(id: number) {
    if (!confirm("Remover certificado?")) return;
    await fetch(`/api/certificados/${id}`, { method: "DELETE" });
    fetchCerts();
    showToast("Certificado removido", "ok");
  }

  function diasClass(dias: number) {
    if (dias <= 0) return "#c0392b";
    if (dias <= 30) return "#E87722";
    return "#2D5016";
  }

  function diasLabel(validade: string | null) {
    if (!validade) return null;
    const d = Math.floor((new Date(validade).getTime() - Date.now()) / 86400000);
    const cor = diasClass(d);
    return (
      <span style={{ color: cor, fontWeight: 600, fontSize: 12 }}>
        {d <= 0 ? "VENCIDO" : `${d} dias`}
      </span>
    );
  }

  return (
    <div style={{ padding: 24 }}>
      {toast && (
        <div style={{
          position: "fixed", top: 24, right: 24, zIndex: 9999,
          background: toast.tipo === "ok" ? "#2D5016" : "#c0392b",
          color: "#fff", padding: "12px 20px", borderRadius: 8, boxShadow: "0 4px 16px rgba(0,0,0,0.3)",
        }}>{toast.msg}</div>
      )}

      <div style={{ marginBottom: 28 }}>
        <h1 style={{ margin: 0, fontSize: 24, fontWeight: 700, color: "#3D1F00", display: "flex", alignItems: "center", gap: 10 }}>
          <ShieldCheck size={28} /> Certificados Digitais A1
        </h1>
        <p style={{ margin: "4px 0 0", color: "#888", fontSize: 13 }}>
          Gerencie os certificados .pfx para assinatura e transmissão de NF-e ao SEFAZ
        </p>
      </div>

      {/* Upload */}
      <div style={{ background: "#fff", border: "1px solid #eee", borderRadius: 12, padding: 24, marginBottom: 28, maxWidth: 600 }}>
        <h3 style={{ margin: "0 0 16px", fontSize: 15, color: "#3D1F00" }}>Cadastrar novo certificado</h3>

        <div style={{ marginBottom: 14 }}>
          <label style={{ fontSize: 12, color: "#666", display: "block", marginBottom: 6 }}>Arquivo .pfx *</label>
          <div
            onClick={() => fileRef.current?.click()}
            style={{
              border: "2px dashed #ddd", borderRadius: 8, padding: "20px 16px",
              textAlign: "center", cursor: "pointer",
              background: pfxB64 ? "#f0fdf4" : "#fafafa",
              transition: "border 0.2s",
            }}
          >
            {pfxB64 ? (
              <div style={{ color: "#2D5016", fontWeight: 600 }}>
                <CheckCircle size={24} style={{ verticalAlign: "middle", marginRight: 6 }} />
                {nomeArquivo}
              </div>
            ) : (
              <div style={{ color: "#aaa" }}>
                <Upload size={28} style={{ display: "block", margin: "0 auto 8px" }} />
                Clique para selecionar arquivo .pfx
              </div>
            )}
          </div>
          <input ref={fileRef} type="file" accept=".pfx,.p12" onChange={handleFileChange} style={{ display: "none" }} />
        </div>

        <div style={{ marginBottom: 16 }}>
          <label style={{ fontSize: 12, color: "#666", display: "block", marginBottom: 6 }}>Senha do certificado *</label>
          <input
            type="password" value={senha} onChange={e => setSenha(e.target.value)}
            placeholder="Senha do .pfx"
            style={{ width: "100%", padding: "9px 12px", borderRadius: 6, border: "1px solid #ddd", fontSize: 13, boxSizing: "border-box" }}
          />
        </div>

        <button onClick={uploadCert} disabled={uploading}
          style={{ background: "#E87722", color: "#fff", border: "none", borderRadius: 8, padding: "10px 22px", cursor: "pointer", fontWeight: 600, display: "flex", alignItems: "center", gap: 8 }}>
          <Upload size={16} /> {uploading ? "Enviando…" : "Cadastrar Certificado"}
        </button>

        <p style={{ fontSize: 12, color: "#aaa", marginTop: 10 }}>
          O arquivo .pfx é armazenado de forma segura. A senha é utilizada apenas para leitura e assinatura.
        </p>
      </div>

      {/* Lista */}
      {loading ? (
        <div style={{ textAlign: "center", padding: 40, color: "#888" }}>Carregando…</div>
      ) : certs.length === 0 ? (
        <div style={{ textAlign: "center", padding: 48 }}>
          <Certificate size={48} color="#ddd" />
          <p style={{ color: "#aaa", marginTop: 10 }}>Nenhum certificado cadastrado.</p>
        </div>
      ) : (
        <div style={{ background: "#fff", border: "1px solid #eee", borderRadius: 10, overflow: "hidden" }}>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead>
              <tr style={{ background: "#fafafa" }}>
                {["CNPJ Titular", "Razão Social", "Validade", "Dias Restantes", "Status", "Ações"].map(h => (
                  <th key={h} style={{ padding: "10px 16px", textAlign: "left", fontSize: 12, color: "#888", fontWeight: 600, borderBottom: "1px solid #eee" }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {certs.map(cert => (
                <tr key={cert.id} style={{ borderBottom: "1px solid #f5f5f5" }}>
                  <td style={{ padding: "12px 16px", fontFamily: "monospace", fontSize: 13 }}>{cert.cnpjTitular}</td>
                  <td style={{ padding: "12px 16px", fontSize: 13, fontWeight: 600 }}>{cert.razaoSocial}</td>
                  <td style={{ padding: "12px 16px", fontSize: 13 }}>
                    {cert.validade ? new Date(cert.validade).toLocaleDateString("pt-BR") : "—"}
                  </td>
                  <td style={{ padding: "12px 16px" }}>{diasLabel(cert.validade)}</td>
                  <td style={{ padding: "12px 16px" }}>
                    <span style={{
                      background: cert.ativo ? "#e8f5e9" : "#f5f5f5",
                      color: cert.ativo ? "#2D5016" : "#888",
                      borderRadius: 4, padding: "3px 10px", fontSize: 12, fontWeight: 600,
                    }}>{cert.ativo ? "Ativo" : "Inativo"}</span>
                  </td>
                  <td style={{ padding: "12px 16px" }}>
                    <div style={{ display: "flex", gap: 8 }}>
                      <button onClick={() => verificarValidade(cert.id)}
                        style={{ background: "#e8f4f8", color: "#0c5460", border: "none", borderRadius: 6, padding: "5px 10px", cursor: "pointer", fontSize: 12 }}>
                        Verificar
                      </button>
                      <button onClick={() => deletarCert(cert.id)}
                        style={{ background: "#fce4e4", color: "#c0392b", border: "none", borderRadius: 6, padding: "5px 10px", cursor: "pointer", fontSize: 12, display: "flex", alignItems: "center", gap: 4 }}>
                        <Trash size={13} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Modal validade */}
      {validadeInfo && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.4)", zIndex: 9999, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <div style={{ background: "#fff", borderRadius: 12, padding: 28, width: 380, boxShadow: "0 8px 32px rgba(0,0,0,0.2)" }}>
            <h3 style={{ margin: "0 0 16px", color: "#3D1F00" }}>Status do Certificado</h3>
            <div style={{ textAlign: "center", padding: "20px 0" }}>
              {validadeInfo.valido ? (
                <CheckCircle size={56} color="#2D5016" />
              ) : (
                <Warning size={56} color="#c0392b" />
              )}
              <div style={{ fontSize: 28, fontWeight: 700, marginTop: 12, color: validadeInfo.valido ? "#2D5016" : "#c0392b" }}>
                {validadeInfo.valido ? `${validadeInfo.diasRestantes} dias restantes` : "CERTIFICADO VENCIDO"}
              </div>
              <div style={{ color: "#888", marginTop: 6, fontSize: 14 }}>
                Validade: {new Date(validadeInfo.validade).toLocaleDateString("pt-BR")}
              </div>
            </div>
            <button onClick={() => setValidadeInfo(null)}
              style={{ width: "100%", background: "#E87722", color: "#fff", border: "none", borderRadius: 8, padding: 11, cursor: "pointer", fontWeight: 600, marginTop: 8 }}>
              Fechar
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

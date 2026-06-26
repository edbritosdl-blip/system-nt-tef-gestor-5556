import { useState, useRef, useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../lib/api";
import { useDepositante } from "../hooks/use-depositante";
import { Tag, Printer, MagnifyingGlass, UploadSimple, X, CheckCircle, Images } from "@phosphor-icons/react";
import Barcode from "react-barcode";
import QRCode from "qrcode";

type TipoEtiqueta = "barcode" | "qrcode" | "produto";
type TamanhoEtiqueta = "pequena" | "media" | "grande";

const TAMANHO_CFG: Record<TamanhoEtiqueta, { w: number; h: number; label: string }> = {
  pequena: { w: 100, h: 40, label: "50x25mm" },
  media: { w: 160, h: 60, label: "80x40mm" },
  grande: { w: 220, h: 90, label: "100x50mm" },
};

function QRPreview({ value, size }: { value: string; size: number }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (canvasRef.current && value)
      QRCode.toCanvas(canvasRef.current, value, { width: size, margin: 1, color: { dark: "#000", light: "#fff" } }).catch(() => {});
  }, [value, size]);
  return <canvas ref={canvasRef} />;
}

function EtiquetaPreview({
  produto,
  tipo,
  tamanho,
  templateImagem,
}: {
  produto: any;
  tipo: TipoEtiqueta;
  tamanho: TamanhoEtiqueta;
  templateImagem?: string | null;
}) {
  const cfg = TAMANHO_CFG[tamanho];
  const code = produto?.barcode || produto?.ean || produto?.codigo || "0000000000000";

  if (templateImagem) {
    return (
      <div
        className="relative border-2 border-dashed border-gray-300 rounded overflow-hidden flex items-center justify-center"
        style={{ width: cfg.w, minHeight: cfg.h }}>
        <img
          src={templateImagem}
          alt="template"
          className="absolute inset-0 w-full h-full object-cover opacity-30"
        />
        <div className="relative z-10 flex flex-col items-center gap-0.5 p-1 w-full">
          {tipo === "qrcode" ? (
            <QRPreview value={code} size={tamanho === "pequena" ? 30 : tamanho === "media" ? 44 : 60} />
          ) : (
            <Barcode value={code}
              width={tamanho === "pequena" ? 0.7 : tamanho === "media" ? 0.9 : 1.2}
              height={tamanho === "pequena" ? 18 : tamanho === "media" ? 26 : 38}
              fontSize={tamanho === "pequena" ? 6 : 8}
              margin={0} />
          )}
          <div className="text-center font-medium truncate w-full" style={{ fontSize: tamanho === "pequena" ? 6 : 7 }}>
            {produto?.descricao ?? produto?.nome ?? ""}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className="bg-white border-2 border-dashed border-gray-300 rounded flex flex-col items-center justify-center gap-1 p-2"
      style={{ width: cfg.w, minHeight: cfg.h }}>
      {tipo === "produto" && (
        <div className="text-center w-full" style={{ fontSize: tamanho === "pequena" ? 7 : tamanho === "media" ? 8 : 10 }}>
          <div className="font-bold truncate w-full text-center" style={{ maxWidth: cfg.w - 8 }}>{produto?.descricao ?? produto?.nome ?? "Produto"}</div>
          {tamanho !== "pequena" && produto?.precoVenda && (
            <div className="text-green-700 font-semibold">R$ {Number(produto.precoVenda).toFixed(2)}</div>
          )}
        </div>
      )}
      {tipo === "qrcode" ? (
        <QRPreview value={code} size={tamanho === "pequena" ? 36 : tamanho === "media" ? 50 : 70} />
      ) : (
        <Barcode value={code}
          width={tamanho === "pequena" ? 0.8 : tamanho === "media" ? 1 : 1.4}
          height={tamanho === "pequena" ? 20 : tamanho === "media" ? 30 : 45}
          fontSize={tamanho === "pequena" ? 7 : 9}
          margin={0} />
      )}
      {tipo === "produto" && tamanho !== "pequena" && (
        <div className="font-mono text-center" style={{ fontSize: 7 }}>{produto?.codigo ?? ""}</div>
      )}
    </div>
  );
}

// ─── Modal: Importar Modelo de Etiqueta ───────────────────────────────────────
function ModeloImportModal({ depositanteId, onClose }: { depositanteId: number; onClose: () => void }) {
  const qc = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [nome, setNome] = useState("");
  const [larguraMm, setLarguraMm] = useState(80);
  const [alturaMm, setAlturaMm] = useState(40);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!nome) setNome(file.name.replace(/\.[^.]+$/, ""));
    const reader = new FileReader();
    reader.onload = (ev) => {
      const dataUrl = ev.target?.result as string;
      setPreview(dataUrl);
      setSaved(false);
      // Detect dimensions from image
      const img = new Image();
      img.onload = () => {
        // Assume 96 DPI → 1px = 0.264583mm
        const mmW = Math.round(img.width * 0.264583);
        const mmH = Math.round(img.height * 0.264583);
        setLarguraMm(Math.max(20, Math.min(300, mmW)));
        setAlturaMm(Math.max(10, Math.min(200, mmH)));
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  }

  async function salvar() {
    if (!preview || !nome.trim()) return;
    setSaving(true);
    try {
      await fetch("/api/etiquetas/importar-modelo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ nome: nome.trim(), imagemBase64: preview, larguraMm, alturaMm, depositanteId }),
      });
      qc.invalidateQueries({ queryKey: ["etiqueta-templates"] });
      setSaved(true);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-white dark:bg-gray-900 rounded-2xl shadow-2xl w-full max-w-lg">
        <div className="flex items-center justify-between p-5 border-b border-gray-100 dark:border-gray-800">
          <h2 className="font-bold text-gray-900 dark:text-white flex items-center gap-2">
            <Images size={18} className="text-orange-500" /> Importar Modelo de Etiqueta
          </h2>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600"><X size={20} /></button>
        </div>
        <div className="p-5 space-y-4">
          <div>
            <label className="text-xs font-medium text-gray-600 dark:text-gray-400 mb-1 block">Nome do Modelo *</label>
            <input
              value={nome}
              onChange={e => setNome(e.target.value)}
              placeholder="Ex: Etiqueta Padrão 80x40"
              className="w-full border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-sm bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-400"
            />
          </div>
          <div className="flex gap-3">
            <div className="flex-1">
              <label className="text-xs font-medium text-gray-600 dark:text-gray-400 mb-1 block">Largura (mm)</label>
              <input type="number" min={10} max={300} value={larguraMm} onChange={e => setLarguraMm(Number(e.target.value))}
                className="w-full border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-sm bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-400" />
            </div>
            <div className="flex-1">
              <label className="text-xs font-medium text-gray-600 dark:text-gray-400 mb-1 block">Altura (mm)</label>
              <input type="number" min={10} max={200} value={alturaMm} onChange={e => setAlturaMm(Number(e.target.value))}
                className="w-full border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-sm bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-400" />
            </div>
          </div>
          <div>
            <button
              onClick={() => inputRef.current?.click()}
              className="flex items-center gap-2 px-4 py-2 text-sm rounded-lg bg-orange-500 hover:bg-orange-600 text-white font-medium">
              <UploadSimple size={15} /> {preview ? "Trocar Imagem" : "Selecionar Imagem"}
            </button>
            <input ref={inputRef} type="file" accept="image/*" className="hidden" onChange={handleFile} />
            <p className="text-xs text-gray-400 mt-1">Formatos: PNG, JPG, GIF, WebP</p>
          </div>
          {preview && (
            <div className="border border-gray-200 dark:border-gray-700 rounded-lg p-3 flex items-center justify-center bg-gray-50 dark:bg-gray-800">
              <img src={preview} alt="preview" className="max-h-32 max-w-full object-contain rounded" />
            </div>
          )}
          {saved && (
            <div className="flex items-center gap-2 text-green-600 dark:text-green-400 text-sm font-medium">
              <CheckCircle size={18} /> Modelo salvo com sucesso!
            </div>
          )}
        </div>
        <div className="flex justify-end gap-3 p-5 border-t border-gray-100 dark:border-gray-800">
          <button onClick={onClose} className="px-4 py-2 text-sm rounded-lg border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-400">Fechar</button>
          {preview && !saved && (
            <button onClick={salvar} disabled={saving || !nome.trim()}
              className="px-4 py-2 text-sm rounded-lg bg-orange-500 hover:bg-orange-600 text-white font-medium disabled:opacity-60">
              {saving ? "Salvando..." : "Salvar Modelo"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────
export function EtiquetasPage() {
  const { depositanteId } = useDepositante();
  const [busca, setBusca] = useState("");
  const [selecionados, setSelecionados] = useState<number[]>([]);
  const [tipo, setTipo] = useState<TipoEtiqueta>("produto");
  const [tamanho, setTamanho] = useState<TamanhoEtiqueta>("media");
  const [copias, setCopias] = useState(1);
  const [importModeloModal, setImportModeloModal] = useState(false);
  const [templateSelecionadoId, setTemplateSelecionadoId] = useState<number | null>(null);
  const printRef = useRef<HTMLDivElement>(null);

  const produtosQ = useQuery({
    queryKey: ["produtos", depositanteId],
    queryFn: async () => (await api.produtos.$get({ query: { depositanteId: String(depositanteId) } })).json(),
    enabled: !!depositanteId,
  });

  const templatesQ = useQuery({
    queryKey: ["etiqueta-templates", depositanteId],
    queryFn: async () => {
      const res = await fetch(`/api/etiquetas/templates?depositanteId=${depositanteId}`, { credentials: "include" });
      return res.json();
    },
    enabled: !!depositanteId,
  });

  const templates: any[] = (templatesQ.data as any)?.templates ?? [];
  const templateAtivo = templates.find(t => t.id === templateSelecionadoId) ?? null;

  const produtos: any[] = (produtosQ.data as any)?.produtos ?? [];
  const filtrados = busca
    ? produtos.filter(p =>
        p.descricao?.toLowerCase().includes(busca.toLowerCase()) ||
        p.nome?.toLowerCase().includes(busca.toLowerCase()) ||
        p.codigo?.includes(busca) ||
        p.ean?.includes(busca)
      )
    : produtos;

  const selecionadosList = produtos.filter(p => selecionados.includes(p.id));

  const toggle = (id: number) => setSelecionados(v => v.includes(id) ? v.filter(x => x !== id) : [...v, id]);
  const toggleAll = () => setSelecionados(v => v.length === filtrados.length ? [] : filtrados.map(p => p.id));

  const handlePrint = () => {
    if (!printRef.current) return;
    const win = window.open("", "_blank");
    if (!win) return;
    win.document.write(`
      <html><head><title>Etiquetas NT-TEF</title>
      <style>
        body { margin: 0; padding: 8px; }
        .grid { display: flex; flex-wrap: wrap; gap: 4px; }
        .etiqueta { page-break-inside: avoid; border: 1px solid #ccc; border-radius: 4px; padding: 4px; display: flex; flex-direction: column; align-items: center; justify-content: center; }
        @media print { body { margin: 0; } }
      </style></head><body>
      <div class="grid">${printRef.current.innerHTML}</div>
      </body></html>
    `);
    win.document.close();
    win.print();
  };

  return (
    <div className="p-6 flex gap-6 h-full">
      {/* Left: product list */}
      <div className="w-80 flex flex-col gap-3">
        <div>
          <h1 className="text-xl font-bold text-gray-900 dark:text-white">Etiquetas</h1>
          <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">Barcode · QR Code · Produto</p>
        </div>
        <div className="relative">
          <MagnifyingGlass size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input value={busca} onChange={e => setBusca(e.target.value)} placeholder="Buscar produto..."
            className="w-full pl-9 pr-4 py-2 border border-gray-200 dark:border-gray-700 rounded-lg text-sm bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-400" />
        </div>

        <div className="bg-white dark:bg-gray-900 rounded-xl shadow-sm border border-gray-100 dark:border-gray-800 overflow-hidden flex-1 flex flex-col">
          <div className="px-3 py-2 border-b border-gray-100 dark:border-gray-800 flex items-center justify-between">
            <label className="flex items-center gap-2 text-xs font-semibold text-gray-600 dark:text-gray-400 cursor-pointer">
              <input type="checkbox" checked={selecionados.length === filtrados.length && filtrados.length > 0} onChange={toggleAll} className="accent-orange-500" />
              Selecionar todos ({filtrados.length})
            </label>
            {selecionados.length > 0 && (
              <span className="text-xs bg-orange-100 text-orange-700 dark:bg-orange-900/20 dark:text-orange-400 px-2 py-0.5 rounded-full font-medium">
                {selecionados.length} sel.
              </span>
            )}
          </div>
          <div className="overflow-y-auto flex-1">
            {filtrados.map((p: any) => (
              <label key={p.id} className="flex items-center gap-3 px-3 py-2.5 hover:bg-gray-50 dark:hover:bg-gray-800/50 cursor-pointer border-b last:border-b-0 border-gray-50 dark:border-gray-800">
                <input type="checkbox" checked={selecionados.includes(p.id)} onChange={() => toggle(p.id)} className="accent-orange-500" />
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium text-gray-900 dark:text-white truncate">{p.descricao ?? p.nome}</div>
                  <div className="text-xs font-mono text-gray-400">{p.codigo || p.ean || "—"}</div>
                </div>
              </label>
            ))}
          </div>
        </div>
      </div>

      {/* Right: config + preview */}
      <div className="flex-1 flex flex-col gap-4">
        {/* Config bar */}
        <div className="bg-white dark:bg-gray-900 rounded-xl shadow-sm border border-gray-100 dark:border-gray-800 p-4 flex flex-wrap items-center gap-5">
          <div>
            <label className="text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1 block">Tipo</label>
            <div className="flex rounded-lg bg-gray-100 dark:bg-gray-800 p-1 gap-1">
              {(["barcode", "qrcode", "produto"] as TipoEtiqueta[]).map(t => (
                <button key={t} onClick={() => setTipo(t)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-all capitalize ${tipo === t ? "bg-white dark:bg-gray-700 shadow-sm text-gray-900 dark:text-white" : "text-gray-500 dark:text-gray-400"}`}>
                  {t === "barcode" ? "Barcode" : t === "qrcode" ? "QR Code" : "Completa"}
                </button>
              ))}
            </div>
          </div>
          <div>
            <label className="text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1 block">Tamanho</label>
            <div className="flex rounded-lg bg-gray-100 dark:bg-gray-800 p-1 gap-1">
              {(Object.entries(TAMANHO_CFG) as [TamanhoEtiqueta, any][]).map(([k, v]) => (
                <button key={k} onClick={() => setTamanho(k)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-all ${tamanho === k ? "bg-white dark:bg-gray-700 shadow-sm text-gray-900 dark:text-white" : "text-gray-500 dark:text-gray-400"}`}>
                  {v.label}
                </button>
              ))}
            </div>
          </div>
          <div>
            <label className="text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1 block">Cópias</label>
            <input type="number" min={1} max={10} value={copias} onChange={e => setCopias(Math.max(1, Math.min(10, Number(e.target.value))))}
              className="w-16 border border-gray-200 dark:border-gray-700 rounded-lg px-2 py-1.5 text-sm text-center bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-400" />
          </div>

          {/* Template selector */}
          <div>
            <label className="text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1 block">Modelo</label>
            <div className="flex items-center gap-2">
              <select
                value={templateSelecionadoId ?? ""}
                onChange={e => setTemplateSelecionadoId(e.target.value ? Number(e.target.value) : null)}
                className="border border-gray-200 dark:border-gray-700 rounded-lg px-2 py-1.5 text-xs bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-400">
                <option value="">Padrão</option>
                {templates.map(t => (
                  <option key={t.id} value={t.id}>{t.nome}</option>
                ))}
              </select>
              <button
                onClick={() => setImportModeloModal(true)}
                title="Importar novo modelo"
                className="p-1.5 rounded-lg border border-orange-300 text-orange-500 hover:bg-orange-50 dark:border-orange-700 dark:hover:bg-orange-900/20 transition-colors">
                <Images size={15} />
              </button>
            </div>
          </div>

          <div className="ml-auto">
            <button onClick={handlePrint} disabled={selecionadosList.length === 0}
              className="flex items-center gap-2 px-5 py-2.5 bg-orange-500 hover:bg-orange-600 disabled:opacity-40 text-white rounded-xl font-medium text-sm shadow-sm transition-colors">
              <Printer size={16} /> Imprimir Etiquetas
            </button>
          </div>
        </div>

        {/* Preview */}
        <div className="flex-1 bg-white dark:bg-gray-900 rounded-xl shadow-sm border border-gray-100 dark:border-gray-800 overflow-hidden flex flex-col">
          <div className="px-4 py-3 border-b border-gray-100 dark:border-gray-800 flex items-center justify-between">
            <span className="text-sm font-semibold text-gray-900 dark:text-white">
              Pré-visualização {selecionadosList.length > 0 ? `(${selecionadosList.length * copias} etiqueta${selecionadosList.length * copias > 1 ? "s" : ""})` : ""}
            </span>
            {templateAtivo && (
              <span className="text-xs bg-orange-100 text-orange-700 dark:bg-orange-900/20 dark:text-orange-400 px-2 py-0.5 rounded-full font-medium">
                Modelo: {templateAtivo.nome}
              </span>
            )}
          </div>
          {selecionadosList.length === 0 ? (
            <div className="flex-1 flex items-center justify-center flex-col gap-2 text-center px-8">
              <Tag size={40} className="text-gray-200 dark:text-gray-700" />
              <p className="text-sm text-gray-400 dark:text-gray-600">Selecione produtos para pré-visualizar as etiquetas</p>
            </div>
          ) : (
            <div className="flex-1 overflow-y-auto p-4">
              <div ref={printRef} className="flex flex-wrap gap-3">
                {selecionadosList.flatMap(p =>
                  Array.from({ length: copias }, (_, i) => (
                    <EtiquetaPreview
                      key={`${p.id}-${i}`}
                      produto={p}
                      tipo={tipo}
                      tamanho={tamanho}
                      templateImagem={templateAtivo?.imagemBase64 ?? null}
                    />
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {importModeloModal && (
        <ModeloImportModal depositanteId={depositanteId} onClose={() => setImportModeloModal(false)} />
      )}
    </div>
  );
}

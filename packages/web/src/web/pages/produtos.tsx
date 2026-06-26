import { useState, useRef } from "react";
import * as XLSX from "xlsx";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "../lib/api";
import { useDepositante } from "../hooks/use-depositante";
import {
  Package, Plus, MagnifyingGlass, PencilSimple, Trash, Warning,
  UploadSimple, DownloadSimple, X, CheckCircle, WarningCircle,
  Camera, BookOpen, Buildings, ShieldWarning, Eye, EyeSlash,
} from "@phosphor-icons/react";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";

// ─── Import Excel Modal ───────────────────────────────────────────────────────
function ProdutoImportModal({ depositanteId, depositanteNome, onClose }: { depositanteId: number; depositanteNome: string; onClose: () => void }) {
  const qc = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);
  const [rows, setRows] = useState<any[]>([]);
  const [fileName, setFileName] = useState("");
  const [resultado, setResultado] = useState<{ criados: number; erros: string[]; duplicatas: string[] } | null>(null);
  const [loading, setLoading] = useState(false);

  const COLUNAS = ["codigo", "descricao", "ean", "dun", "ncm", "unidade", "precoCompra", "precoVenda", "estoqueMinimo", "estoqueMaximo", "categoria", "fornecedor", "posicao", "depositante"];

  function baixarModelo() {
    const ws = XLSX.utils.aoa_to_sheet([
      ["Código", "Descrição", "EAN", "DUN", "NCM", "Unidade", "Preço Compra", "Preço Venda", "Estoque Mínimo", "Estoque Máximo", "Categoria", "Fornecedor", "Posição", "Depositante"],
      ["PROD001", "Produto Exemplo", "7891234567890", "", "2106.90.10", "UN", "10.00", "15.00", "5", "100", "Alimentos", "Fornecedor ABC", "A-01-01", depositanteNome || ""],
    ]);
    ws["!cols"] = Array(14).fill({ wch: 16 });
    // Aba de referência com instruções
    const wsInfo = XLSX.utils.aoa_to_sheet([
      ["Campo", "Descrição", "Obrigatório"],
      ["Código", "Código interno do produto", "SIM"],
      ["Descrição", "Nome/descrição do produto", "SIM"],
      ["EAN", "Código de barras EAN-13", "NÃO"],
      ["DUN", "Código DUN-14 (caixa)", "NÃO"],
      ["NCM", "Código NCM fiscal", "NÃO"],
      ["Unidade", "UN, KG, CX, etc.", "NÃO"],
      ["Preço Compra", "Valor de compra em R$", "NÃO"],
      ["Preço Venda", "Valor de venda em R$", "NÃO"],
      ["Estoque Mínimo", "Quantidade mínima de alerta", "NÃO"],
      ["Estoque Máximo", "Capacidade máxima", "NÃO"],
      ["Categoria", "Categoria do produto", "NÃO"],
      ["Fornecedor", "Nome do fornecedor", "NÃO"],
      ["Posição", "Endereço no estoque (ex: A-01-01)", "NÃO"],
      ["Depositante", "Nome do depositante — se não existir, será criado automaticamente", "NÃO"],
    ]);
    wsInfo["!cols"] = [{ wch: 18 }, { wch: 55 }, { wch: 12 }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Produtos");
    XLSX.utils.book_append_sheet(wb, wsInfo, "Instruções");
    XLSX.writeFile(wb, `modelo_produtos_${(depositanteNome || String(depositanteId)).replace(/\s+/g, "-")}.xlsx`);
  }

  // Mapeamento de cabeçalhos do Excel (português/maiúsculas) → campos internos
  const HEADER_MAP: Record<string, string> = {
    "código": "codigo", "codigo": "codigo",
    "descrição": "descricao", "descricao": "descricao",
    "ean": "ean",
    "dun": "dun",
    "ncm": "ncm",
    "unidade": "unidade",
    "categoria": "categoria",
    "fornecedor": "fornecedor",
    "preço compra": "precoCompra", "preco compra": "precoCompra", "precocompra": "precoCompra",
    "preço venda": "precoVenda", "preco venda": "precoVenda", "precovenda": "precoVenda",
    "estoque atual": "estoqueAtual", "estoqueAtual": "estoqueAtual",
    "estoque mínimo": "estoqueMinimo", "estoque minimo": "estoqueMinimo", "estoqueminimo": "estoqueMinimo",
    "estoque máximo": "estoqueMaximo", "estoque maximo": "estoqueMaximo", "estoquemaximo": "estoqueMaximo",
    // Novos campos — posição e depositante agora são importados
    "posição": "colunaEstoque", "posicao": "colunaEstoque", "posicaoestoque": "colunaEstoque", "coluna": "colunaEstoque",
    "depositante": "depositante",
  };

  function normalizeHeader(h: string): string {
    return h.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  }

  function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = (ev) => {
      const data = new Uint8Array(ev.target?.result as ArrayBuffer);
      const wb = XLSX.read(data, { type: "array" });
      const ws = wb.Sheets[wb.SheetNames[0]];
      const json: any[] = XLSX.utils.sheet_to_json(ws, { defval: "" });

      // Normaliza as chaves de cada linha
      const normalized = json.map((row) => {
        const out: any = {};
        for (const [key, val] of Object.entries(row)) {
          const normKey = normalizeHeader(key);
          // Tenta mapeamento direto pelo header normalizado
          const mapped = HEADER_MAP[normKey] ?? HEADER_MAP[key.trim().toLowerCase()] ?? normKey;
          if (mapped === "__ignore__") continue;
          // Converte tipos
          if (["ean", "dun", "ncm", "codigo"].includes(mapped)) {
            out[mapped] = val !== "" && val !== null && val !== undefined ? String(val).trim() : "";
          } else if (["precoCompra", "precoVenda", "estoqueMinimo", "estoqueMaximo", "estoqueAtual"].includes(mapped)) {
            out[mapped] = val !== "" && val !== null && val !== undefined ? Number(val) : 0;
          } else {
            out[mapped] = val !== "" && val !== null && val !== undefined ? String(val).trim() : "";
          }
        }
        return out;
      });

      setRows(normalized.slice(0, 1000));
      setResultado(null);
    };
    reader.readAsArrayBuffer(file);
  }

  async function confirmar() {
    if (!rows.length) return;
    if (!depositanteId) {
      alert("Selecione um Depositante antes de importar.");
      return;
    }
    setLoading(true);
    try {
      const res = await fetch("/api/produtos/importar-excel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ depositanteId, produtos: rows }),
        credentials: "include",
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        setResultado({ criados: 0, erros: [err?.message ?? `Erro HTTP ${res.status}`], duplicatas: [] });
        return;
      }
      const data = await res.json();
      setResultado(data);
      qc.invalidateQueries({ queryKey: ["produtos"] });
    } catch (e: any) {
      setResultado({ criados: 0, erros: [String(e?.message ?? e)], duplicatas: [] });
    } finally {
      setLoading(false);
    }
  }

  const PREVIEW_COLS = ["codigo", "descricao", "ean", "unidade", "precoCompra", "precoVenda"];

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-white dark:bg-gray-900 rounded-2xl shadow-2xl w-full max-w-4xl">
        <div className="flex items-center justify-between p-5 border-b border-gray-100 dark:border-gray-800">
          <h2 className="font-bold text-gray-900 dark:text-white flex items-center gap-2">
            <UploadSimple size={18} className="text-orange-500" /> Importar Produtos via Excel
          </h2>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600"><X size={20} /></button>
        </div>
        <div className="p-5 space-y-4">
          {/* Depositante badge */}
          <div className="flex items-center gap-2 px-3 py-2 bg-orange-50 dark:bg-orange-900/20 border border-orange-200 dark:border-orange-800 rounded-lg w-fit">
            <Buildings size={15} className="text-orange-500" />
            <span className="text-xs font-medium text-orange-700 dark:text-orange-400">
              Importando para: <strong>{depositanteNome || `Depositante #${depositanteId}`}</strong>
            </span>
          </div>

          <div className="flex gap-3 flex-wrap">
            <button onClick={baixarModelo}
              className="flex items-center gap-2 px-4 py-2 text-sm rounded-lg border border-orange-300 text-orange-600 hover:bg-orange-50 dark:border-orange-700 dark:text-orange-400 dark:hover:bg-orange-900/20">
              <DownloadSimple size={15} /> Baixar Modelo .xlsx
            </button>
            <button onClick={() => inputRef.current?.click()}
              className="flex items-center gap-2 px-4 py-2 text-sm rounded-lg bg-orange-500 hover:bg-orange-600 text-white font-medium">
              <UploadSimple size={15} /> {fileName || "Selecionar Arquivo"}
            </button>
            <input ref={inputRef} type="file" accept=".xlsx,.xls" className="hidden" onChange={handleFile} />
          </div>

          {rows.length > 0 && !resultado && (
            <>
              <p className="text-xs text-gray-500 dark:text-gray-400">{rows.length} produto(s) detectado(s) — preview das primeiras 10 linhas:</p>
              <div className="overflow-x-auto rounded-lg border border-gray-100 dark:border-gray-800">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-gray-50 dark:bg-gray-800 text-gray-500 dark:text-gray-400">
                      {PREVIEW_COLS.map(c => <th key={c} className="px-3 py-2 text-left font-medium">{c}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.slice(0, 10).map((row, i) => (
                      <tr key={i} className="border-t border-gray-50 dark:border-gray-800">
                        {PREVIEW_COLS.map(c => <td key={c} className="px-3 py-2 text-gray-700 dark:text-gray-300 max-w-[120px] truncate">{String(row[c] ?? "")}</td>)}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {resultado && (
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-green-600 dark:text-green-400 text-sm font-medium">
                <CheckCircle size={18} /> {resultado.criados} produto(s) criado(s)
              </div>
              {resultado.duplicatas.length > 0 && (
                <p className="text-xs text-yellow-600 dark:text-yellow-400">
                  {resultado.duplicatas.length} duplicata(s) ignorada(s): {resultado.duplicatas.slice(0, 5).join(", ")}{resultado.duplicatas.length > 5 ? "..." : ""}
                </p>
              )}
              {resultado.erros.length > 0 && (
                <div className="text-xs text-red-500">
                  <WarningCircle size={14} className="inline mr-1" />{resultado.erros.length} erro(s): {resultado.erros.slice(0, 3).join(" | ")}
                </div>
              )}
            </div>
          )}
        </div>
        <div className="flex justify-end gap-3 p-5 border-t border-gray-100 dark:border-gray-800">
          <button onClick={onClose} className="px-4 py-2 text-sm rounded-lg border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-400">Fechar</button>
          {rows.length > 0 && !resultado && (
            <button onClick={confirmar} disabled={loading}
              className="px-4 py-2 text-sm rounded-lg bg-orange-500 hover:bg-orange-600 text-white font-medium disabled:opacity-60">
              {loading ? "Importando..." : `Confirmar Importação (${rows.length} produtos)`}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Product Modal ────────────────────────────────────────────────────────────
function ProductModal({ produto, depositanteId, depositanteNome, onClose }: { produto?: any; depositanteId: number; depositanteNome: string; onClose: () => void }) {
  const qc = useQueryClient();

  // Busca lista de depositantes para o select
  const { data: depData } = useQuery({
    queryKey: ["depositantes"],
    queryFn: async () => {
      const res = await fetch("/api/depositantes", { credentials: "include" });
      return res.json();
    },
  });
  const todosDepositantes: any[] = (depData as any)?.depositantes ?? [];

  // Busca posições disponíveis do depositante selecionado
  const [depIdSelecionado, setDepIdSelecionado] = useState<number>(produto?.depositanteId ?? depositanteId);
  const { data: posData } = useQuery({
    queryKey: ["posicoes-list", depIdSelecionado],
    queryFn: async () => {
      const res = await fetch(`/api/posicoes?depositanteId=${depIdSelecionado}`, { credentials: "include" });
      return res.json();
    },
    enabled: !!depIdSelecionado,
  });
  const todasPosicoes: any[] = (posData as any)?.posicoes ?? [];

  const [form, setForm] = useState({
    codigo: produto?.codigo ?? "",
    descricao: produto?.descricao ?? "",
    ean: produto?.ean ?? "",
    dun: produto?.dun ?? "",
    ncm: produto?.ncm ?? "",
    unidade: produto?.unidade ?? "UN",
    precoCompra: produto?.precoCompra ?? 0,
    precoVenda: produto?.precoVenda ?? 0,
    estoqueMinimo: produto?.estoqueMinimo ?? 0,
    estoqueMaximo: produto?.estoqueMaximo ?? 0,
    categoria: produto?.categoria ?? "",
    fornecedor: produto?.fornecedor ?? "",
    colunaEstoque: produto?.colunaEstoque ?? "",
  });

  const save = useMutation({
    mutationFn: async () => {
      const payload = { ...form, depositanteId: depIdSelecionado };
      if (produto?.id) {
        return (await api.produtos[":id"].$put({ param: { id: String(produto.id) }, json: payload })).json();
      }
      return (await api.produtos.$post({ json: payload })).json();
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["produtos"] }); onClose(); },
  });

  const f = (k: string) => (e: any) => setForm(v => ({ ...v, [k]: e.target.value }));

  const depSelecionadoObj = todosDepositantes.find(d => d.id === depIdSelecionado);

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-white dark:bg-gray-900 rounded-2xl shadow-2xl w-full max-w-2xl">
        <div className="flex items-center justify-between p-5 border-b border-gray-100 dark:border-gray-800">
          <div>
            <h2 className="font-bold text-gray-900 dark:text-white">{produto ? "Editar Produto" : "Novo Produto"}</h2>
            {depositanteNome && (
              <div className="flex items-center gap-1.5 mt-0.5">
                <Buildings size={13} className="text-orange-400" />
                <span className="text-xs text-orange-600 dark:text-orange-400 font-medium">{depositanteNome}</span>
              </div>
            )}
          </div>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 text-xl">&times;</button>
        </div>
        <div className="p-5 grid grid-cols-2 gap-4 max-h-[70vh] overflow-y-auto">
          {[
            { label: "Código *", key: "codigo", span: false },
            { label: "Unidade", key: "unidade", span: false },
            { label: "Descrição *", key: "descricao", span: true },
            { label: "EAN-13", key: "ean", span: false },
            { label: "DUN-14", key: "dun", span: false },
            { label: "NCM", key: "ncm", span: false },
            { label: "Categoria", key: "categoria", span: false },
            { label: "Fornecedor", key: "fornecedor", span: true },
          ].map(({ label, key, span }) => (
            <div key={key} className={span ? "col-span-2" : ""}>
              <label className="text-xs font-medium text-gray-600 dark:text-gray-400 mb-1 block">{label}</label>
              <input value={(form as any)[key]} onChange={f(key)}
                className="w-full border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-sm bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-400" />
            </div>
          ))}

          {/* ─── Depositante (select) ─────────────────────────────────────── */}
          <div className="col-span-2">
            <label className="text-xs font-medium text-gray-600 dark:text-gray-400 mb-1 block flex items-center gap-1">
              <Buildings size={12} className="text-orange-400" /> Estoque Depositante
            </label>
            <select
              value={depIdSelecionado}
              onChange={e => setDepIdSelecionado(Number(e.target.value))}
              className="w-full border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-sm bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-400"
            >
              {todosDepositantes.map(d => (
                <option key={d.id} value={d.id}>
                  {d.nomeFantasia || d.razaoSocial}{d.incompleto ? " ⚠ (dados incompletos)" : ""}
                </option>
              ))}
            </select>
            {depSelecionadoObj?.incompleto && (
              <p className="text-xs text-yellow-600 dark:text-yellow-400 mt-1">
                ⚠ Depositante criado automaticamente — complete os dados no cadastro de depositantes.
              </p>
            )}
          </div>

          {/* ─── Posição no Estoque (select) ──────────────────────────────── */}
          <div className="col-span-2">
            <label className="text-xs font-medium text-gray-600 dark:text-gray-400 mb-1 block">
              Posição no Estoque
            </label>
            <select
              value={form.colunaEstoque}
              onChange={e => setForm(v => ({ ...v, colunaEstoque: e.target.value }))}
              className="w-full border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-sm bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-400"
            >
              <option value="">— Sem posição definida —</option>
              {todasPosicoes.map((pos: any) => (
                <option key={pos.id} value={pos.endereco}>
                  {pos.endereco}{pos.produtoId && pos.produtoId !== produto?.id ? " (ocupada)" : ""}
                </option>
              ))}
            </select>
            {todasPosicoes.length === 0 && (
              <p className="text-xs text-gray-400 mt-1">Nenhuma posição cadastrada para este depositante.</p>
            )}
          </div>

          <div className="col-span-2 grid grid-cols-4 gap-3">
            {[
              { label: "Preço Compra (R$)", key: "precoCompra" },
              { label: "Preço Venda (R$)", key: "precoVenda" },
              { label: "Estq. Mínimo", key: "estoqueMinimo" },
              { label: "Estq. Máximo", key: "estoqueMaximo" },
            ].map(({ label, key }) => (
              <div key={key}>
                <label className="text-xs font-medium text-gray-600 dark:text-gray-400 mb-1 block">{label}</label>
                <input type="number" step="0.01" value={(form as any)[key]} onChange={f(key)}
                  className="w-full border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-sm bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-400" />
              </div>
            ))}
          </div>
        </div>
        <div className="flex justify-end gap-3 p-5 border-t border-gray-100 dark:border-gray-800">
          <button onClick={onClose} className="px-4 py-2 text-sm rounded-lg border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-800">Cancelar</button>
          <button onClick={() => save.mutate()} disabled={save.isPending}
            className="px-4 py-2 text-sm rounded-lg bg-orange-500 hover:bg-orange-600 text-white font-medium disabled:opacity-60">
            {save.isPending ? "Salvando..." : "Salvar"}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Foto Modal ───────────────────────────────────────────────────────────────
function FotoModal({ produto, onClose }: { produto: any; onClose: () => void }) {
  const qc = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(produto?.fotoUrl ?? null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      setPreview(ev.target?.result as string);
      setSaved(false);
    };
    reader.readAsDataURL(file);
  }

  async function salvar() {
    if (!preview) return;
    setSaving(true);
    try {
      await fetch(`/api/produtos/${produto.id}/foto`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ fotoUrl: preview }),
      });
      qc.invalidateQueries({ queryKey: ["produtos"] });
      setSaved(true);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-white dark:bg-gray-900 rounded-2xl shadow-2xl w-full max-w-md">
        <div className="flex items-center justify-between p-5 border-b border-gray-100 dark:border-gray-800">
          <h2 className="font-bold text-gray-900 dark:text-white flex items-center gap-2">
            <Camera size={18} className="text-orange-500" /> Foto do Produto
          </h2>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600"><X size={20} /></button>
        </div>
        <div className="p-5 space-y-4">
          <p className="text-sm text-gray-600 dark:text-gray-400 font-medium">{produto.descricao}</p>

          <div className="border-2 border-dashed border-gray-200 dark:border-gray-700 rounded-xl flex items-center justify-center bg-gray-50 dark:bg-gray-800"
            style={{ minHeight: 160 }}>
            {preview ? (
              <img src={preview} alt="foto" className="max-h-40 max-w-full object-contain rounded-lg" />
            ) : (
              <div className="flex flex-col items-center gap-2 text-gray-400 py-8">
                <Camera size={36} />
                <span className="text-sm">Nenhuma foto</span>
              </div>
            )}
          </div>

          <div className="flex gap-2 flex-wrap">
            <button onClick={() => { if (inputRef.current) { inputRef.current.capture = "environment"; inputRef.current.click(); } }}
              className="flex items-center gap-2 px-3 py-2 text-sm rounded-lg bg-orange-500 hover:bg-orange-600 text-white font-medium">
              <Camera size={15} /> Tirar Foto
            </button>
            <button onClick={() => { if (inputRef.current) { inputRef.current.removeAttribute("capture"); inputRef.current.click(); } }}
              className="flex items-center gap-2 px-3 py-2 text-sm rounded-lg border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800">
              <UploadSimple size={15} /> Selecionar Arquivo
            </button>
            {preview && (
              <button onClick={() => { setPreview(null); setSaved(false); }}
                className="px-3 py-2 text-sm rounded-lg border border-red-200 text-red-500 hover:bg-red-50 dark:border-red-800 dark:hover:bg-red-900/20">
                Remover
              </button>
            )}
          </div>
          <input ref={inputRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={handleFile} />

          {saved && (
            <div className="flex items-center gap-2 text-green-600 dark:text-green-400 text-sm font-medium">
              <CheckCircle size={18} /> Foto salva!
            </div>
          )}
        </div>
        <div className="flex justify-end gap-3 p-5 border-t border-gray-100 dark:border-gray-800">
          <button onClick={onClose} className="px-4 py-2 text-sm rounded-lg border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-400">Fechar</button>
          {preview && !saved && (
            <button onClick={salvar} disabled={saving}
              className="px-4 py-2 text-sm rounded-lg bg-orange-500 hover:bg-orange-600 text-white font-medium disabled:opacity-60">
              {saving ? "Salvando..." : "Salvar Foto"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Catálogo Modal ───────────────────────────────────────────────────────────
function CatalogoModal({ produtos, depositanteNome, onClose }: { produtos: any[]; depositanteNome: string; onClose: () => void }) {
  const [selecionados, setSelecionados] = useState<Set<number>>(new Set(produtos.map(p => p.id)));
  const [gerando, setGerando] = useState(false);

  const toggleAll = () => {
    if (selecionados.size === produtos.length) setSelecionados(new Set());
    else setSelecionados(new Set(produtos.map(p => p.id)));
  };

  const toggle = (id: number) => {
    const s = new Set(selecionados);
    if (s.has(id)) s.delete(id); else s.add(id);
    setSelecionados(s);
  };

  async function gerarPDF() {
    const lista = produtos.filter(p => selecionados.has(p.id));
    if (!lista.length) return;
    setGerando(true);

    try {
      const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
      const pageW = doc.internal.pageSize.getWidth();

      // Header
      doc.setFontSize(16);
      doc.setFont("helvetica", "bold");
      doc.text("Catálogo de Produtos", pageW / 2, 15, { align: "center" });
      doc.setFontSize(9);
      doc.setFont("helvetica", "normal");
      doc.setTextColor(120, 120, 120);
      if (depositanteNome) {
        doc.text(`Depositante: ${depositanteNome}`, pageW / 2, 21, { align: "center" });
        doc.text(`Gerado em ${new Date().toLocaleDateString("pt-BR")} — ${lista.length} produto(s)`, pageW / 2, 26, { align: "center" });
      } else {
        doc.text(`Gerado em ${new Date().toLocaleDateString("pt-BR")} — ${lista.length} produto(s)`, pageW / 2, 21, { align: "center" });
      }
      doc.setTextColor(0, 0, 0);

      const startY = depositanteNome ? 32 : 27;

      // Table
      const rows = lista.map(p => [
        p.codigo ?? "—",
        p.descricao ?? "—",
        p.ean ?? "—",
        p.categoria ?? "—",
        p.unidade ?? "UN",
        p.colunaEstoque ?? "—",
        `R$ ${(p.precoCompra ?? 0).toFixed(2)}`,
        `R$ ${(p.precoVenda ?? 0).toFixed(2)}`,
        String((p.estoqueAtual ?? 0).toLocaleString("pt-BR")),
      ]);

      autoTable(doc, {
        startY,
        head: [["Código", "Descrição", "EAN", "Categoria", "Un.", "Posição", "Compra", "Venda", "Estoque"]],
        body: rows,
        styles: { fontSize: 7.5, cellPadding: 2 },
        headStyles: { fillColor: [234, 88, 12], textColor: 255, fontStyle: "bold" },
        alternateRowStyles: { fillColor: [255, 247, 237] },
        columnStyles: {
          0: { cellWidth: 20 },
          1: { cellWidth: 48 },
          2: { cellWidth: 26 },
          3: { cellWidth: 24 },
          4: { cellWidth: 9 },
          5: { cellWidth: 18 },
          6: { cellWidth: 16 },
          7: { cellWidth: 16 },
          8: { cellWidth: 14 },
        },
        didParseCell: (data) => {
          const p = lista[data.row.index];
          if (data.column.index === 8 && p && (p.estoqueAtual ?? 0) <= (p.estoqueMinimo ?? 0)) {
            data.cell.styles.textColor = [220, 38, 38];
            data.cell.styles.fontStyle = "bold";
          }
        },
        // Footer com depositante
        didDrawPage: (data) => {
          const pageH = doc.internal.pageSize.getHeight();
          doc.setFontSize(7);
          doc.setTextColor(160, 160, 160);
          if (depositanteNome) {
            doc.text(`Depositante: ${depositanteNome}`, 14, pageH - 8);
          }
          doc.text(`NT-TEF — ${new Date().toLocaleDateString("pt-BR")}`, pageW - 14, pageH - 8, { align: "right" });
          doc.setTextColor(0, 0, 0);
        },
      });

      doc.save(`catalogo-produtos-${new Date().toISOString().slice(0, 10)}.pdf`);
    } finally {
      setGerando(false);
    }
  }

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-white dark:bg-gray-900 rounded-2xl shadow-2xl w-full max-w-2xl flex flex-col max-h-[85vh]">
        <div className="flex items-center justify-between p-5 border-b border-gray-100 dark:border-gray-800">
          <div>
            <h2 className="font-bold text-gray-900 dark:text-white flex items-center gap-2">
              <BookOpen size={18} className="text-orange-500" /> Gerar Catálogo PDF
            </h2>
            {depositanteNome && (
              <div className="flex items-center gap-1.5 mt-0.5">
                <Buildings size={13} className="text-orange-400" />
                <span className="text-xs text-orange-600 dark:text-orange-400 font-medium">{depositanteNome}</span>
              </div>
            )}
          </div>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600"><X size={20} /></button>
        </div>
        <div className="p-4 border-b border-gray-100 dark:border-gray-800 flex items-center justify-between">
          <label className="flex items-center gap-2 text-sm font-medium text-gray-700 dark:text-gray-300 cursor-pointer">
            <input type="checkbox" checked={selecionados.size === produtos.length} onChange={toggleAll} className="accent-orange-500" />
            Selecionar todos ({produtos.length})
          </label>
          <span className="text-xs text-gray-500 dark:text-gray-400">{selecionados.size} selecionado(s)</span>
        </div>
        <div className="overflow-y-auto flex-1">
          {produtos.map(p => (
            <label key={p.id} className="flex items-center gap-3 px-4 py-2.5 hover:bg-gray-50 dark:hover:bg-gray-800/50 cursor-pointer border-b last:border-b-0 border-gray-50 dark:border-gray-800">
              <input type="checkbox" checked={selecionados.has(p.id)} onChange={() => toggle(p.id)} className="accent-orange-500" />
              {p.fotoUrl ? (
                <img src={p.fotoUrl} alt="" className="w-8 h-8 object-cover rounded border border-gray-200 dark:border-gray-700" />
              ) : (
                <div className="w-8 h-8 rounded border border-gray-200 dark:border-gray-700 bg-gray-100 dark:bg-gray-800 flex items-center justify-center">
                  <Package size={14} className="text-gray-400" />
                </div>
              )}
              <div className="flex-1 min-w-0">
                <div className="text-sm font-medium text-gray-900 dark:text-white truncate">{p.descricao}</div>
                <div className="text-xs text-gray-400 font-mono">{p.codigo} {p.ean ? `· ${p.ean}` : ""}</div>
              </div>
              <div className="text-right text-xs text-gray-500 dark:text-gray-400">
                <div>R$ {(p.precoVenda ?? 0).toFixed(2)}</div>
                <div className={`font-mono ${(p.estoqueAtual ?? 0) <= (p.estoqueMinimo ?? 0) ? "text-red-500" : ""}`}>
                  Estq: {p.estoqueAtual ?? 0}
                </div>
              </div>
            </label>
          ))}
        </div>
        <div className="flex justify-end gap-3 p-5 border-t border-gray-100 dark:border-gray-800">
          <button onClick={onClose} className="px-4 py-2 text-sm rounded-lg border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-400">Cancelar</button>
          <button onClick={gerarPDF} disabled={gerando || selecionados.size === 0}
            className="flex items-center gap-2 px-4 py-2 text-sm rounded-lg bg-orange-500 hover:bg-orange-600 text-white font-medium disabled:opacity-60">
            <BookOpen size={15} /> {gerando ? "Gerando PDF..." : `Gerar Catálogo (${selecionados.size})`}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Limpar Estoque Modal ─────────────────────────────────────────────────────
function LimparEstoqueModal({ depositanteId, depositanteNome, onClose }: { depositanteId: number; depositanteNome: string; onClose: () => void }) {
  const qc = useQueryClient();
  const [selecionados, setSelecionados] = useState<Set<number>>(new Set());
  const [senha, setSenha] = useState("");
  const [mostrarSenha, setMostrarSenha] = useState(false);
  const [loading, setLoading] = useState(false);
  const [erro, setErro] = useState("");
  const [sucesso, setSucesso] = useState(false);

  const q = useQuery({
    queryKey: ["produtos-limpar", depositanteId],
    queryFn: async () => (await api.produtos.$get({ query: { depositanteId: String(depositanteId), search: "" } })).json(),
    enabled: !!depositanteId,
  });
  const produtos = (q.data as any)?.produtos ?? [];

  function toggleTudo() {
    if (selecionados.size === produtos.length) setSelecionados(new Set());
    else setSelecionados(new Set(produtos.map((p: any) => p.id)));
  }

  function toggleItem(id: number) {
    const novo = new Set(selecionados);
    if (novo.has(id)) novo.delete(id);
    else novo.add(id);
    setSelecionados(novo);
  }

  async function confirmarExclusao() {
    setErro("");
    if (selecionados.size === 0) { setErro("Selecione ao menos um produto."); return; }
    if (!senha) { setErro("Informe a senha gerencial."); return; }
    setLoading(true);
    try {
      const res = await fetch("/api/produtos/bulk-delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: Array.from(selecionados), depositanteId, senha }),
      });
      const data = await res.json();
      if (!res.ok) { setErro(data.error || "Erro ao excluir produtos."); setLoading(false); return; }
      setSucesso(true);
      qc.invalidateQueries({ queryKey: ["produtos"] });
      setTimeout(() => onClose(), 1800);
    } catch {
      setErro("Falha na conexão. Tente novamente.");
    }
    setLoading(false);
  }

  const todosSelecionados = produtos.length > 0 && selecionados.size === produtos.length;
  const parcialSelecionado = selecionados.size > 0 && selecionados.size < produtos.length;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="bg-white dark:bg-gray-900 rounded-2xl shadow-2xl w-full max-w-2xl flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="flex items-center gap-3 p-5 border-b border-gray-100 dark:border-gray-800">
          <div className="w-10 h-10 rounded-xl bg-red-100 dark:bg-red-900/30 flex items-center justify-center">
            <ShieldWarning size={20} className="text-red-600 dark:text-red-400" weight="bold" />
          </div>
          <div className="flex-1">
            <h2 className="text-base font-bold text-gray-900 dark:text-white">Limpar Estoque</h2>
            <p className="text-xs text-gray-500 dark:text-gray-400">{depositanteNome} — selecione os produtos para inativar</p>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-400">
            <X size={18} />
          </button>
        </div>

        {sucesso ? (
          <div className="flex flex-col items-center justify-center py-16 gap-3">
            <CheckCircle size={52} className="text-green-500" weight="fill" />
            <p className="text-green-700 dark:text-green-400 font-semibold text-lg">
              {selecionados.size} produto{selecionados.size !== 1 ? "s" : ""} inativado{selecionados.size !== 1 ? "s" : ""}!
            </p>
          </div>
        ) : (
          <>
            {/* Toolbar selecionar tudo */}
            <div className="flex items-center gap-3 px-5 py-3 border-b border-gray-100 dark:border-gray-800 bg-gray-50 dark:bg-gray-800/50">
              <button onClick={toggleTudo} className="flex items-center gap-2 text-sm font-medium text-gray-700 dark:text-gray-300 hover:text-orange-600 dark:hover:text-orange-400 transition-colors">
                <div className={`w-4 h-4 rounded border-2 flex items-center justify-center transition-colors ${
                  todosSelecionados ? "bg-red-500 border-red-500" : parcialSelecionado ? "bg-red-200 border-red-400 dark:bg-red-900/40" : "border-gray-300 dark:border-gray-600"
                }`}>
                  {todosSelecionados && <X size={10} weight="bold" className="text-white" />}
                  {parcialSelecionado && <div className="w-2 h-0.5 bg-red-600 dark:bg-red-400 rounded" />}
                </div>
                {todosSelecionados ? "Desmarcar Tudo" : "Selecionar Tudo"}
              </button>
              <span className="ml-auto text-xs text-gray-400">{selecionados.size} de {produtos.length} selecionados</span>
            </div>

            {/* Lista de produtos */}
            <div className="overflow-y-auto flex-1 divide-y divide-gray-50 dark:divide-gray-800">
              {q.isLoading ? (
                <div className="flex items-center justify-center py-12 text-gray-400 text-sm">Carregando produtos…</div>
              ) : produtos.length === 0 ? (
                <div className="flex items-center justify-center py-12 text-gray-400 text-sm">Nenhum produto encontrado para este depositante.</div>
              ) : produtos.map((p: any) => (
                <label key={p.id} className={`flex items-center gap-3 px-5 py-3 cursor-pointer hover:bg-red-50/50 dark:hover:bg-red-900/10 transition-colors ${selecionados.has(p.id) ? "bg-red-50 dark:bg-red-900/10" : ""}`}>
                  <div className={`w-4 h-4 rounded border-2 flex items-center justify-center flex-shrink-0 transition-colors ${selecionados.has(p.id) ? "bg-red-500 border-red-500" : "border-gray-300 dark:border-gray-600"}`}>
                    {selecionados.has(p.id) && <X size={10} weight="bold" className="text-white" />}
                  </div>
                  <input type="checkbox" className="sr-only" checked={selecionados.has(p.id)} onChange={() => toggleItem(p.id)} />
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-medium text-gray-900 dark:text-white truncate">{p.descricao}</div>
                    <div className="text-xs text-gray-400 font-mono">{p.codigo}{p.ean ? ` · ${p.ean}` : ""}</div>
                  </div>
                  <div className="text-right text-xs text-gray-500 dark:text-gray-400 flex-shrink-0">
                    <div className={`font-mono font-semibold ${(p.estoqueAtual ?? 0) <= (p.estoqueMinimo ?? 0) ? "text-red-500" : "text-gray-700 dark:text-gray-300"}`}>
                      Estq: {p.estoqueAtual ?? 0}
                    </div>
                    <div>R$ {(p.precoVenda ?? 0).toFixed(2)}</div>
                  </div>
                </label>
              ))}
            </div>

            {/* Senha + aviso + ações */}
            <div className="p-5 border-t border-gray-100 dark:border-gray-800 space-y-3">
              {/* Aviso */}
              <div className="flex items-start gap-2 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-xl p-3">
                <Warning size={16} className="text-red-500 mt-0.5 flex-shrink-0" weight="fill" />
                <p className="text-xs text-red-700 dark:text-red-400">
                  Os produtos selecionados serão <strong>inativados</strong> (soft-delete). O histórico de movimentações e NF-es é preservado. Esta ação requer senha gerencial.
                </p>
              </div>

              {/* Campo senha */}
              <div className="relative">
                <input
                  type={mostrarSenha ? "text" : "password"}
                  value={senha}
                  onChange={e => { setSenha(e.target.value); setErro(""); }}
                  placeholder="Senha gerencial"
                  className="w-full pr-10 pl-4 py-2.5 text-sm border border-gray-200 dark:border-gray-700 rounded-xl bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-red-400"
                />
                <button type="button" onClick={() => setMostrarSenha(v => !v)} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600">
                  {mostrarSenha ? <EyeSlash size={16} /> : <Eye size={16} />}
                </button>
              </div>

              {erro && (
                <div className="flex items-center gap-2 text-xs text-red-600 dark:text-red-400">
                  <WarningCircle size={14} />
                  {erro}
                </div>
              )}

              <div className="flex gap-3">
                <button onClick={onClose} className="flex-1 px-4 py-2.5 text-sm rounded-xl border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors">
                  Cancelar
                </button>
                <button
                  onClick={confirmarExclusao}
                  disabled={loading || selecionados.size === 0}
                  className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 text-sm rounded-xl bg-red-500 hover:bg-red-600 text-white font-semibold transition-colors disabled:opacity-50">
                  <ShieldWarning size={16} weight="bold" />
                  {loading ? "Inativando…" : `Inativar ${selecionados.size > 0 ? `(${selecionados.size})` : ""}`}
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────
export function ProdutosPage() {
  const { depositanteId, depositanteNome } = useDepositante();
  const [search, setSearch] = useState("");
  const [modal, setModal] = useState<null | { produto?: any }>(null);
  const [importModal, setImportModal] = useState(false);
  const [fotoModal, setFotoModal] = useState<any | null>(null);
  const [catalogoModal, setCatalogoModal] = useState(false);
  const [limparModal, setLimparModal] = useState(false);
  const qc = useQueryClient();

  const q = useQuery({
    queryKey: ["produtos", depositanteId, search],
    queryFn: async () => (await api.produtos.$get({ query: { depositanteId: String(depositanteId), search } })).json(),
    enabled: !!depositanteId,
  });

  const del = useMutation({
    mutationFn: async (id: number) => (await api.produtos[":id"].$delete({ param: { id: String(id) } })).json(),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["produtos"] }),
  });

  const produtos = (q.data as any)?.produtos ?? [];

  // ─── Exportar Excel com Depositante ────────────────────────────────────────
  function exportarExcel() {
    if (!produtos.length) return;
    const rows = produtos.map((p: any) => ({
      "Depositante": depositanteNome || `ID ${depositanteId}`,
      "Código": p.codigo ?? "",
      "Descrição": p.descricao ?? "",
      "EAN": p.ean ?? "",
      "DUN": p.dun ?? "",
      "NCM": p.ncm ?? "",
      "Unidade": p.unidade ?? "",
      "Categoria": p.categoria ?? "",
      "Fornecedor": p.fornecedor ?? "",
      "Preço Compra": p.precoCompra ?? 0,
      "Preço Venda": p.precoVenda ?? 0,
      "Estoque Atual": p.estoqueAtual ?? 0,
      "Estoque Mínimo": p.estoqueMinimo ?? 0,
      "Estoque Máximo": p.estoqueMaximo ?? 0,
      "Posição": p.colunaEstoque ?? "",
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    ws["!cols"] = Object.keys(rows[0]).map((k) => ({ wch: Math.max(k.length + 2, 14) }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Produtos");
    XLSX.writeFile(wb, `produtos-${depositanteNome.replace(/\s+/g, "-") || depositanteId}-${new Date().toISOString().slice(0, 10)}.xlsx`);
  }

  return (
    <div className="p-6">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-xl font-bold text-gray-900 dark:text-white">Produtos</h1>
          <div className="flex items-center gap-2 mt-0.5">
            <p className="text-gray-500 dark:text-gray-400 text-sm">{produtos.length} produto{produtos.length !== 1 ? "s" : ""}</p>
            {depositanteNome && (
              <>
                <span className="text-gray-300 dark:text-gray-700">·</span>
                <div className="flex items-center gap-1 text-xs text-orange-600 dark:text-orange-400 font-medium">
                  <Buildings size={12} />
                  {depositanteNome}
                </div>
              </>
            )}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={exportarExcel} disabled={produtos.length === 0}
            className="flex items-center gap-2 border border-green-300 dark:border-green-700 text-green-700 dark:text-green-400 hover:bg-green-50 dark:hover:bg-green-900/20 text-sm font-medium px-4 py-2.5 rounded-xl transition-colors disabled:opacity-40">
            <DownloadSimple size={16} weight="bold" />
            Exportar Excel
          </button>
          <button onClick={() => setCatalogoModal(true)} disabled={produtos.length === 0}
            className="flex items-center gap-2 border border-gray-300 dark:border-gray-700 text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-800 text-sm font-medium px-4 py-2.5 rounded-xl transition-colors disabled:opacity-40">
            <BookOpen size={16} weight="bold" />
            Gerar Catálogo
          </button>
          <button onClick={() => setImportModal(true)} className="flex items-center gap-2 border border-orange-400 text-orange-600 dark:text-orange-400 hover:bg-orange-50 dark:hover:bg-orange-900/20 text-sm font-medium px-4 py-2.5 rounded-xl transition-colors">
            <UploadSimple size={16} weight="bold" />
            Importar Excel
          </button>
          <button onClick={() => setLimparModal(true)} disabled={produtos.length === 0}
            className="flex items-center gap-2 border border-red-300 dark:border-red-700 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20 text-sm font-medium px-4 py-2.5 rounded-xl transition-colors disabled:opacity-40">
            <ShieldWarning size={16} weight="bold" />
            Limpar Estoque
          </button>
          <button onClick={() => setModal({})} className="flex items-center gap-2 bg-orange-500 hover:bg-orange-600 text-white text-sm font-medium px-4 py-2.5 rounded-xl transition-colors">
            <Plus size={16} weight="bold" />
            Novo Produto
          </button>
        </div>
      </div>

      <div className="bg-white dark:bg-gray-900 rounded-xl shadow-sm border border-gray-100 dark:border-gray-800">
        <div className="p-4 border-b border-gray-100 dark:border-gray-800">
          <div className="relative w-80">
            <MagnifyingGlass size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input value={search} onChange={e => setSearch(e.target.value)}
              placeholder="Buscar por código, descrição, EAN..."
              className="w-full pl-9 pr-4 py-2 text-sm border border-gray-200 dark:border-gray-700 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-400" />
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-gray-500 dark:text-gray-400 bg-gray-50 dark:bg-gray-800/50">
                {["Foto", "Código", "Descrição", "EAN", "Unidade", "Depositante", "Posição", "Estoque", "Mín.", "Máx.", "Preço Compra", "Preço Venda", "Ações"].map(h => (
                  <th key={h} className="px-4 py-3 font-medium">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {q.isLoading ? (
                [...Array(5)].map((_, i) => (
                  <tr key={i} className="border-t border-gray-50 dark:border-gray-800">
                    {[...Array(12)].map((_, j) => (
                      <td key={j} className="px-4 py-3"><div className="h-4 bg-gray-100 dark:bg-gray-800 rounded animate-pulse" /></td>
                    ))}
                  </tr>
                ))
              ) : produtos.length === 0 ? (
                <tr>
                  <td colSpan={13} className="text-center py-12 text-gray-400 dark:text-gray-600">
                    <Package size={40} className="mx-auto mb-2 opacity-30" />
                    <p>Nenhum produto cadastrado</p>
                  </td>
                </tr>
              ) : produtos.map((p: any, i: number) => {
                const abaixoMin = (p.estoqueAtual ?? 0) <= (p.estoqueMinimo ?? 0);
                return (
                  <tr key={p.id} className={`border-t border-gray-50 dark:border-gray-800 hover:bg-gray-50/50 dark:hover:bg-gray-800/30 ${i % 2 === 1 ? "bg-gray-50/30 dark:bg-gray-800/10" : ""}`}>
                    {/* Foto thumbnail */}
                    <td className="px-4 py-3">
                      <button
                        onClick={() => setFotoModal(p)}
                        className="relative group w-8 h-8 rounded border border-gray-200 dark:border-gray-700 overflow-hidden flex items-center justify-center bg-gray-100 dark:bg-gray-800 hover:border-orange-400 transition-colors">
                        {p.fotoUrl ? (
                          <img src={p.fotoUrl} alt="" className="w-full h-full object-cover" />
                        ) : (
                          <Camera size={14} className="text-gray-400 group-hover:text-orange-500 transition-colors" />
                        )}
                      </button>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs">{p.codigo}</td>
                    <td className="px-4 py-3 max-w-xs truncate">{p.descricao}</td>
                    <td className="px-4 py-3 font-mono text-xs text-gray-500">{p.ean || "—"}</td>
                    <td className="px-4 py-3">{p.unidade}</td>
                    {/* Depositante */}
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1.5 text-xs text-orange-600 dark:text-orange-400 font-medium whitespace-nowrap">
                        <Buildings size={12} />
                        {depositanteNome || `#${depositanteId}`}
                      </div>
                    </td>
                    {/* Posição */}
                    <td className="px-4 py-3 font-mono text-xs text-gray-500">{p.colunaEstoque || "—"}</td>
                    <td className="px-4 py-3">
                      <span className={`font-semibold ${abaixoMin ? "text-red-500" : "text-gray-900 dark:text-white"}`}>
                        {(p.estoqueAtual ?? 0).toLocaleString("pt-BR")}
                        {abaixoMin && <Warning size={14} className="inline ml-1" />}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-gray-500">{p.estoqueMinimo ?? 0}</td>
                    <td className="px-4 py-3 text-gray-500">{p.estoqueMaximo ?? 0}</td>
                    <td className="px-4 py-3 font-mono text-xs">R$ {(p.precoCompra ?? 0).toFixed(2)}</td>
                    <td className="px-4 py-3 font-mono text-xs">R$ {(p.precoVenda ?? 0).toFixed(2)}</td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <button onClick={() => setModal({ produto: p })} className="p-1.5 rounded-lg text-gray-400 hover:text-orange-500 hover:bg-orange-50 dark:hover:bg-orange-900/20">
                          <PencilSimple size={15} />
                        </button>
                        <button onClick={() => { if (confirm("Excluir produto?")) del.mutate(p.id); }} className="p-1.5 rounded-lg text-gray-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20">
                          <Trash size={15} />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {modal && (
        <ProductModal
          produto={modal.produto}
          depositanteId={depositanteId}
          depositanteNome={depositanteNome}
          onClose={() => setModal(null)}
        />
      )}
      {importModal && (
        <ProdutoImportModal depositanteId={depositanteId} depositanteNome={depositanteNome} onClose={() => setImportModal(false)} />
      )}
      {fotoModal && (
        <FotoModal produto={fotoModal} onClose={() => setFotoModal(null)} />
      )}
      {catalogoModal && (
        <CatalogoModal produtos={produtos} depositanteNome={depositanteNome} onClose={() => setCatalogoModal(false)} />
      )}
      {limparModal && (
        <LimparEstoqueModal depositanteId={depositanteId} depositanteNome={depositanteNome} onClose={() => setLimparModal(false)} />
      )}
    </div>
  );
}

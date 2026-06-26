import { useState, useRef, useEffect } from "react";
import * as XLSX from "xlsx";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "../lib/api";
import { useDepositante } from "../hooks/use-depositante";
import { ArrowsLeftRight, MagnifyingGlass, Barcode, UploadSimple, DownloadSimple, X, CheckCircle, WarningCircle } from "@phosphor-icons/react";
import { authClient } from "../lib/auth";

const TIPOS = [
  { value: "entrada_manual", label: "Entrada Manual", color: "text-green-600 bg-green-50 dark:bg-green-900/20 dark:text-green-400" },
  { value: "saida_manual", label: "Saída Manual", color: "text-red-600 bg-red-50 dark:bg-red-900/20 dark:text-red-400" },
  { value: "ajuste_positivo", label: "Ajuste Positivo", color: "text-blue-600 bg-blue-50 dark:bg-blue-900/20 dark:text-blue-400" },
  { value: "ajuste_negativo", label: "Ajuste Negativo", color: "text-orange-600 bg-orange-50 dark:bg-orange-900/20 dark:text-orange-400" },
];

function AjusteImportModal({ depositanteId, userId, onClose }: { depositanteId: number; userId: string; onClose: () => void }) {
  const qc = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);
  const [rows, setRows] = useState<any[]>([]);
  const [fileName, setFileName] = useState("");
  const [resultado, setResultado] = useState<{ processados: number; erros: string[]; naoEncontrados: string[] } | null>(null);
  const [loading, setLoading] = useState(false);

  const COLUNAS = ["codigo", "tipo", "quantidade", "motivo"];
  const TIPOS_ACEITOS = "entrada_manual | saida_manual | ajuste_positivo | ajuste_negativo";

  function baixarModelo() {
    const ws = XLSX.utils.aoa_to_sheet([
      COLUNAS,
      ["PROD001",  "entrada_manual",   10, "Reposição de estoque"],
      ["PROD002",  "saida_manual",      5, "Baixa por avaria"],
      ["PROD003",  "ajuste_positivo",   3, "Acerto inventário"],
      ["PROD004",  "ajuste_negativo",   2, "Quebra"],
    ]);
    ws["!cols"] = [{ wch: 18 }, { wch: 20 }, { wch: 12 }, { wch: 30 }];

    // Instrução na linha 7
    ws["A6"] = { v: "Tipos aceitos:" };
    ws["B6"] = { v: TIPOS_ACEITOS };
    ws["A7"] = { v: "codigo = código ou EAN do produto cadastrado no sistema" };

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Ajustes");
    XLSX.writeFile(wb, "modelo_ajustes_estoque.xlsx");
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
      // filtra linhas válidas (ignora linhas de instrução sem codigo real)
      const validas = json.filter((r: any) => r.codigo && r.tipo && Number(r.quantidade) > 0);
      setRows(validas.slice(0, 2000));
      setResultado(null);
    };
    reader.readAsArrayBuffer(file);
  }

  async function confirmar() {
    if (!rows.length) return;
    setLoading(true);
    try {
      const res = await fetch("/api/movimentacoes/importar-ajustes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ depositanteId, ajustes: rows, userId }),
        credentials: "include",
      });
      const data = await res.json();
      setResultado(data);
      qc.invalidateQueries({ queryKey: ["movimentacoes"] });
      qc.invalidateQueries({ queryKey: ["produtos"] });
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-white dark:bg-gray-900 rounded-2xl shadow-2xl w-full max-w-3xl">
        {/* Header */}
        <div className="flex items-center justify-between p-5 border-b border-gray-100 dark:border-gray-800">
          <h2 className="font-bold text-gray-900 dark:text-white flex items-center gap-2">
            <UploadSimple size={18} className="text-orange-500" /> Importar Ajustes em Lote via Excel
          </h2>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600"><X size={20} /></button>
        </div>

        <div className="p-5 space-y-4">
          {/* Instruções */}
          <div className="bg-blue-50 dark:bg-blue-900/20 rounded-lg px-4 py-3 text-xs text-blue-700 dark:text-blue-300 space-y-1">
            <p className="font-semibold">Formato da planilha (colunas obrigatórias):</p>
            <p><span className="font-mono bg-blue-100 dark:bg-blue-900/40 px-1 rounded">codigo</span> — código ou EAN do produto &nbsp;|&nbsp;
              <span className="font-mono bg-blue-100 dark:bg-blue-900/40 px-1 rounded">tipo</span> — entrada_manual / saida_manual / ajuste_positivo / ajuste_negativo &nbsp;|&nbsp;
              <span className="font-mono bg-blue-100 dark:bg-blue-900/40 px-1 rounded">quantidade</span> — número inteiro positivo &nbsp;|&nbsp;
              <span className="font-mono bg-blue-100 dark:bg-blue-900/40 px-1 rounded">motivo</span> — texto livre (opcional)
            </p>
          </div>

          {/* Botões */}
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

          {/* Preview */}
          {rows.length > 0 && !resultado && (
            <>
              <p className="text-xs text-gray-500 dark:text-gray-400">{rows.length} ajuste(s) detectado(s) — preview das primeiras 10 linhas:</p>
              <div className="overflow-x-auto rounded-lg border border-gray-100 dark:border-gray-800">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-gray-50 dark:bg-gray-800 text-gray-500 dark:text-gray-400">
                      {COLUNAS.map(c => <th key={c} className="px-3 py-2 text-left font-medium">{c}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.slice(0, 10).map((row, i) => (
                      <tr key={i} className="border-t border-gray-50 dark:border-gray-800">
                        {COLUNAS.map(c => (
                          <td key={c} className="px-3 py-2 text-gray-700 dark:text-gray-300">
                            {c === "tipo" ? (
                              <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-medium ${
                                String(row[c]).includes("entrada") || String(row[c]).includes("positivo")
                                  ? "bg-green-100 text-green-700 dark:bg-green-900/20 dark:text-green-400"
                                  : "bg-red-100 text-red-700 dark:bg-red-900/20 dark:text-red-400"
                              }`}>{String(row[c] ?? "")}</span>
                            ) : String(row[c] ?? "")}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {/* Resultado */}
          {resultado && (
            <div className="space-y-2 bg-gray-50 dark:bg-gray-800/50 rounded-lg p-4">
              <div className="flex items-center gap-2 text-green-600 dark:text-green-400 text-sm font-semibold">
                <CheckCircle size={18} /> {resultado.processados} ajuste(s) aplicado(s) com sucesso
              </div>
              {resultado.naoEncontrados.length > 0 && (
                <p className="text-xs text-yellow-600 dark:text-yellow-400">
                  <WarningCircle size={13} className="inline mr-1" />
                  {resultado.naoEncontrados.length} produto(s) não encontrado(s): {resultado.naoEncontrados.slice(0, 5).join(", ")}{resultado.naoEncontrados.length > 5 ? "..." : ""}
                </p>
              )}
              {resultado.erros.length > 0 && (
                <p className="text-xs text-red-500">
                  <WarningCircle size={13} className="inline mr-1" />
                  {resultado.erros.length} erro(s): {resultado.erros.slice(0, 3).join(" | ")}
                </p>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex justify-end gap-3 p-5 border-t border-gray-100 dark:border-gray-800">
          <button onClick={onClose} className="px-4 py-2 text-sm rounded-lg border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-400">
            {resultado ? "Fechar" : "Cancelar"}
          </button>
          {rows.length > 0 && !resultado && (
            <button onClick={confirmar} disabled={loading}
              className="px-4 py-2 text-sm rounded-lg bg-orange-500 hover:bg-orange-600 text-white font-medium disabled:opacity-60">
              {loading ? "Processando..." : `Confirmar ${rows.length} Ajuste(s)`}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export function AjustesPage() {
  const { depositanteId } = useDepositante();
  const { data: session } = authClient.useSession();
  const userId = (session?.user as any)?.id ?? "";
  const qc = useQueryClient();
  const [scan, setScan] = useState("");
  const [produtoSelecionado, setProdutoSelecionado] = useState<any>(null);
  const [busca, setBusca] = useState("");
  const [form, setForm] = useState({ tipo: "entrada_manual", quantidade: "", motivo: "", posicaoId: "" });
  const [importModal, setImportModal] = useState(false);
  const scanRef = useRef<HTMLInputElement>(null);

  const produtosQ = useQuery({
    queryKey: ["produtos", depositanteId],
    queryFn: async () => (await api.produtos.$get({ query: { depositanteId: String(depositanteId) } })).json(),
    enabled: !!depositanteId,
  });

  const movsQ = useQuery({
    queryKey: ["movimentacoes", depositanteId],
    queryFn: async () => (await api.movimentacoes.$get({ query: { depositanteId: String(depositanteId), limit: "50" } })).json(),
    enabled: !!depositanteId,
    refetchInterval: 10000,
  });

  const ajustar = useMutation({
    mutationFn: async () =>
      (await api.movimentacoes.$post({ json: {
        depositanteId,
        produtoId: produtoSelecionado.id,
        tipo: form.tipo,
        quantidade: Number(form.quantidade),
        motivo: form.motivo,
        posicaoId: form.posicaoId ? Number(form.posicaoId) : null,
        userId,
      } })).json(),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["movimentacoes"] });
      qc.invalidateQueries({ queryKey: ["produtos"] });
      setForm({ tipo: "entrada_manual", quantidade: "", motivo: "", posicaoId: "" });
      setProdutoSelecionado(null);
      scanRef.current?.focus();
    },
  });

  const produtos: any[] = (produtosQ.data as any)?.produtos ?? [];
  const movs: any[] = (movsQ.data as any)?.movimentacoes ?? [];

  const filtrados = busca
    ? produtos.filter(p =>
        p.nome?.toLowerCase().includes(busca.toLowerCase()) ||
        p.barcode?.includes(busca) ||
        p.codigo?.includes(busca) ||
        p.ean?.includes(busca))
    : [];

  const handleScan = (value: string) => {
    const p = produtos.find(p => p.barcode === value || p.ean === value || p.codigo === value);
    if (p) { setProdutoSelecionado(p); setScan(""); setBusca(""); }
  };

  // Detect fast HID barcode reader input
  useEffect(() => {
    let buffer = "";
    let timeout: ReturnType<typeof setTimeout>;
    const handler = (e: KeyboardEvent) => {
      if (e.target !== scanRef.current) return;
      clearTimeout(timeout);
      buffer += e.key === "Enter" ? "" : e.key;
      if (e.key === "Enter") { handleScan(buffer.trim()); buffer = ""; }
      else timeout = setTimeout(() => { buffer = ""; }, 500);
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [produtos]);

  const f = (k: string) => (e: any) => setForm(v => ({ ...v, [k]: e.target.value }));

  const tipoInfo = (t: string) => TIPOS.find(x => x.value === t);

  return (
    <div className="p-6 flex gap-6 h-full">
      {/* Left: Form */}
      <div className="w-96 flex flex-col gap-4">
        <div className="flex items-start justify-between">
          <div>
            <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Ajustes de Estoque</h1>
            <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">Entradas e saídas manuais</p>
          </div>
          <div className="flex items-center gap-2 mt-1">
            <button onClick={() => setImportModal(true)}
              className="flex items-center gap-2 border border-orange-400 text-orange-600 dark:text-orange-400 hover:bg-orange-50 dark:hover:bg-orange-900/20 text-xs font-medium px-3 py-2 rounded-xl transition-colors">
              <UploadSimple size={14} weight="bold" /> Importar Excel
            </button>
          </div>
        </div>

        {/* Scanner */}
        <div className="bg-white dark:bg-gray-900 rounded-xl shadow-sm border border-gray-100 dark:border-gray-800 p-4">
          <label className="text-xs font-semibold text-gray-600 dark:text-gray-400 mb-2 block flex items-center gap-1">
            <Barcode size={14} /> Buscar Produto
          </label>
          <input ref={scanRef}
            value={scan}
            onChange={e => { setScan(e.target.value); setBusca(e.target.value); }}
            onKeyDown={e => e.key === "Enter" && handleScan(scan.trim())}
            placeholder="Código, barcode ou nome..."
            className="w-full border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2.5 text-sm font-mono bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-400 mb-2" />
          {filtrados.length > 0 && (
            <div className="border border-gray-200 dark:border-gray-700 rounded-lg overflow-hidden">
              {filtrados.slice(0, 5).map((p: any) => (
                <button key={p.id} onClick={() => { setProdutoSelecionado(p); setScan(""); setBusca(""); }}
                  className="w-full px-3 py-2 text-left text-sm hover:bg-orange-50 dark:hover:bg-orange-900/10 border-b last:border-b-0 border-gray-100 dark:border-gray-800">
                  <div className="font-medium text-gray-900 dark:text-white">{p.nome}</div>
                  <div className="text-xs text-gray-400 font-mono">{p.codigo} · Estoque: {p.estoqueAtual ?? 0}</div>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Produto selecionado */}
        {produtoSelecionado ? (
          <div className="bg-white dark:bg-gray-900 rounded-xl shadow-sm border border-gray-100 dark:border-gray-800 p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <div>
                <div className="font-semibold text-gray-900 dark:text-white">{produtoSelecionado.nome}</div>
                <div className="text-xs text-gray-400 font-mono">{produtoSelecionado.codigo}</div>
              </div>
              <div className="text-right">
                <div className="text-2xl font-bold text-gray-900 dark:text-white">{produtoSelecionado.estoqueAtual ?? 0}</div>
                <div className="text-xs text-gray-400">Estoque atual</div>
              </div>
            </div>

            <div>
              <label className="text-xs font-medium text-gray-600 dark:text-gray-400 mb-1 block">Tipo de Movimentação</label>
              <select value={form.tipo} onChange={f("tipo")}
                className="w-full border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-sm bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-400">
                {TIPOS.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs font-medium text-gray-600 dark:text-gray-400 mb-1 block">Quantidade</label>
              <input type="number" min={1} value={form.quantidade} onChange={f("quantidade")} placeholder="0"
                className="w-full border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-sm bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-400" />
            </div>
            <div>
              <label className="text-xs font-medium text-gray-600 dark:text-gray-400 mb-1 block">Motivo / Observação</label>
              <input value={form.motivo} onChange={f("motivo")} placeholder="Ex: Ajuste de diferença"
                className="w-full border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-sm bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-400" />
            </div>
            <div className="flex gap-2">
              <button onClick={() => setProdutoSelecionado(null)}
                className="flex-1 px-4 py-2 text-sm rounded-lg border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-400">Cancelar</button>
              <button onClick={() => ajustar.mutate()} disabled={ajustar.isPending || !form.quantidade}
                className="flex-1 px-4 py-2 text-sm rounded-lg bg-orange-500 hover:bg-orange-600 text-white font-medium disabled:opacity-60">
                {ajustar.isPending ? "Salvando..." : "Confirmar Ajuste"}
              </button>
            </div>
          </div>
        ) : (
          <div className="bg-gray-50 dark:bg-gray-800/50 rounded-xl border-2 border-dashed border-gray-200 dark:border-gray-700 p-8 text-center">
            <ArrowsLeftRight size={32} className="mx-auto text-gray-300 dark:text-gray-600 mb-2" />
            <p className="text-sm text-gray-400 dark:text-gray-600">Busque ou escaneie um produto para ajustar o estoque</p>
          </div>
        )}
      </div>

      {importModal && (
        <AjusteImportModal depositanteId={depositanteId} userId={userId} onClose={() => setImportModal(false)} />
      )}

      {/* Right: History */}
      <div className="flex-1 bg-white dark:bg-gray-900 rounded-xl shadow-sm border border-gray-100 dark:border-gray-800 overflow-hidden flex flex-col">
        <div className="px-4 py-3 border-b border-gray-100 dark:border-gray-800">
          <span className="text-sm font-semibold text-gray-900 dark:text-white">Histórico de Movimentações</span>
          <span className="ml-2 text-xs text-gray-400">(últimas 50)</span>
        </div>
        <div className="overflow-y-auto flex-1">
          {movsQ.isLoading ? (
            <div className="text-center py-10 text-gray-400">Carregando...</div>
          ) : movs.length === 0 ? (
            <div className="text-center py-10 text-gray-400">Nenhuma movimentação registrada</div>
          ) : (
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-gray-50 dark:bg-gray-800">
                <tr>
                  {["Data/Hora", "Produto", "Tipo", "Qtd", "Antes", "Depois", "Motivo", "Usuário"].map(h => (
                    <th key={h} className="px-4 py-2 text-left text-xs font-semibold text-gray-500 dark:text-gray-400">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {movs.map((m: any) => {
                  const ti = tipoInfo(m.tipo);
                  return (
                    <tr key={m.id} className="border-t border-gray-50 dark:border-gray-800 hover:bg-gray-50/50 dark:hover:bg-gray-800/50">
                      <td className="px-4 py-2.5 text-xs text-gray-500 dark:text-gray-400 font-mono whitespace-nowrap">
                        {m.createdAt ? new Date(m.createdAt).toLocaleString("pt-BR") : "—"}
                      </td>
                      <td className="px-4 py-2.5 font-medium text-gray-900 dark:text-white">{m.produtoId}</td>
                      <td className="px-4 py-2.5">
                        <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${ti?.color ?? "bg-gray-100 text-gray-600"}`}>
                          {ti?.label ?? m.tipo}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 font-semibold text-gray-900 dark:text-white">{m.quantidade}</td>
                      <td className="px-4 py-2.5 text-gray-500 dark:text-gray-400">{m.quantidadeAnterior ?? "—"}</td>
                      <td className="px-4 py-2.5 text-gray-500 dark:text-gray-400">{m.quantidadePos ?? "—"}</td>
                      <td className="px-4 py-2.5 text-xs text-gray-500 dark:text-gray-400 max-w-32 truncate">{m.motivo ?? "—"}</td>
                      <td className="px-4 py-2.5 text-xs text-gray-400 dark:text-gray-600">{m.userId ?? "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}

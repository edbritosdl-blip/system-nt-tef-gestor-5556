import { useState, useRef } from "react";
import * as XLSX from "xlsx";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "../lib/api";
import { useDepositante } from "../hooks/use-depositante";
import { Warehouse, Plus, MagnifyingGlass, MapPin, UploadSimple, DownloadSimple, X, CheckCircle, WarningCircle, FilePdf, FileXls, Link, ArrowsClockwise, Info, Warning } from "@phosphor-icons/react";

// Helper auth para chamadas diretas
function getToken() { try { return localStorage.getItem("nt_tef_token") ?? ""; } catch { return ""; } }
function authFetch(url: string, opts: RequestInit = {}): Promise<Response> {
  const token = getToken();
  const headers = new Headers(opts.headers ?? {});
  if (token) headers.set("Authorization", `Bearer ${token}`);
  return fetch(url, { ...opts, headers });
}

// ─── MODAL AUTO-VINCULAR POSIÇÕES ────────────────────────────────────────────
function ModalAutoVincular({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [loading, setLoading] = useState(false);
  const [resultado, setResultado] = useState<any>(null);
  const [activeTab, setActiveTab] = useState<"resumo" | "vinculados" | "alertas" | "naoEncontrados">("resumo");

  async function executar() {
    setLoading(true);
    try {
      const res = await authFetch("/api/posicoes/auto-vincular", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: getToken() }),
      });
      const data = await res.json();
      setResultado(data);
      if (data.success) onDone();
    } catch (e: any) {
      setResultado({ success: false, erro: String(e?.message ?? e) });
    } finally {
      setLoading(false);
    }
  }

  const det = resultado?.detalhes;

  return (
    <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4">
      <div className="bg-white dark:bg-gray-900 rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="p-5 border-b border-gray-100 dark:border-gray-800 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link size={20} className="text-orange-500" />
            <div>
              <h2 className="font-bold text-gray-900 dark:text-white">Vincular Produtos às Posições</h2>
              <p className="text-xs text-gray-500">Vinculação automática por campo "Posição" do cadastro de produtos</p>
            </div>
          </div>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-300"><X size={20} /></button>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          {/* Pré-execução */}
          {!resultado && !loading && (
            <div className="space-y-4">
              <div className="bg-orange-50 dark:bg-orange-900/10 border border-orange-200 dark:border-orange-800 rounded-xl p-4">
                <div className="flex items-start gap-3">
                  <Info size={20} className="text-orange-500 mt-0.5 shrink-0" />
                  <div className="text-sm text-orange-800 dark:text-orange-300 space-y-1.5">
                    <p className="font-semibold">O que será feito:</p>
                    <ul className="list-disc list-inside space-y-1 text-orange-700 dark:text-orange-400">
                      <li>Todos os produtos com campo <strong>Posição</strong> preenchido serão processados</li>
                      <li>Cada produto pode ter <strong>múltiplas posições</strong> (separadas por vírgula)</li>
                      <li>Posições são <strong>compartilhadas</strong> entre todos os depositantes</li>
                      <li>Vínculos existentes serão <strong>atualizados</strong> com o saldo atual</li>
                      <li>Posições que ultrapassarem a capacidade máxima <strong>apenas geram alerta</strong></li>
                    </ul>
                  </div>
                </div>
              </div>
              <div className="bg-gray-50 dark:bg-gray-800 rounded-xl p-4 text-sm text-gray-600 dark:text-gray-400">
                <p className="font-medium mb-1">Exemplo de vinculação:</p>
                <p>Produto com Posição = <code className="bg-gray-200 dark:bg-gray-700 px-1 rounded">29, 45</code> → vincula à posição <code className="bg-gray-200 dark:bg-gray-700 px-1 rounded">1-29-02</code> e <code className="bg-gray-200 dark:bg-gray-700 px-1 rounded">1-45-01</code></p>
              </div>
            </div>
          )}

          {/* Loading */}
          {loading && (
            <div className="flex flex-col items-center justify-center py-16 gap-4">
              <ArrowsClockwise size={40} className="text-orange-500 animate-spin" />
              <p className="text-gray-600 dark:text-gray-400 font-medium">Processando vinculações...</p>
              <p className="text-xs text-gray-400">Isso pode levar alguns segundos</p>
            </div>
          )}

          {/* Resultado */}
          {resultado && !loading && (
            <div className="space-y-4">
              {resultado.success === false && (
                <div className="bg-red-50 dark:bg-red-900/10 border border-red-200 dark:border-red-800 rounded-xl p-4 text-sm text-red-700 dark:text-red-400">
                  <p className="font-semibold mb-1">Erro ao processar</p>
                  <p>{resultado.erro}</p>
                </div>
              )}

              {resultado.success && (
                <>
                  {/* Cards de resumo */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="bg-green-50 dark:bg-green-900/10 border border-green-200 dark:border-green-800 rounded-xl p-3 text-center">
                      <p className="text-2xl font-bold text-green-600 dark:text-green-400">{resultado.vinculados}</p>
                      <p className="text-xs text-green-700 dark:text-green-500 mt-0.5">Novos vínculos</p>
                    </div>
                    <div className="bg-blue-50 dark:bg-blue-900/10 border border-blue-200 dark:border-blue-800 rounded-xl p-3 text-center">
                      <p className="text-2xl font-bold text-blue-600 dark:text-blue-400">{resultado.atualizados}</p>
                      <p className="text-xs text-blue-700 dark:text-blue-500 mt-0.5">Atualizados</p>
                    </div>
                    <div className="bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl p-3 text-center">
                      <p className="text-2xl font-bold text-gray-500">{resultado.naoEncontrados}</p>
                      <p className="text-xs text-gray-500 mt-0.5">Não encontrados</p>
                    </div>
                    <div className={`border rounded-xl p-3 text-center ${resultado.alertasCapacidade > 0 ? "bg-yellow-50 dark:bg-yellow-900/10 border-yellow-200 dark:border-yellow-800" : "bg-gray-50 dark:bg-gray-800 border-gray-200 dark:border-gray-700"}`}>
                      <p className={`text-2xl font-bold ${resultado.alertasCapacidade > 0 ? "text-yellow-600 dark:text-yellow-400" : "text-gray-400"}`}>{resultado.alertasCapacidade}</p>
                      <p className={`text-xs mt-0.5 ${resultado.alertasCapacidade > 0 ? "text-yellow-700 dark:text-yellow-500" : "text-gray-500"}`}>Capacidade excedida</p>
                    </div>
                  </div>

                  <p className="text-xs text-gray-400 text-center">
                    {resultado.totalProdutosProcessados} produtos processados no total
                  </p>

                  {/* Abas de detalhe */}
                  <div className="border border-gray-200 dark:border-gray-700 rounded-xl overflow-hidden">
                    <div className="flex border-b border-gray-200 dark:border-gray-700">
                      {[
                        { key: "vinculados", label: `Novos (${resultado.vinculados})`, show: resultado.vinculados > 0 },
                        { key: "alertas", label: `⚠ Capacidade (${resultado.alertasCapacidade})`, show: resultado.alertasCapacidade > 0 },
                        { key: "naoEncontrados", label: `Não encontrados (${resultado.naoEncontrados})`, show: resultado.naoEncontrados > 0 },
                      ].filter(t => t.show).map(t => (
                        <button key={t.key}
                          onClick={() => setActiveTab(t.key as any)}
                          className={`flex-1 text-xs font-medium py-2.5 px-3 transition-colors ${activeTab === t.key ? "bg-orange-50 dark:bg-orange-900/10 text-orange-600 dark:text-orange-400 border-b-2 border-orange-500" : "text-gray-500 hover:text-gray-700 dark:hover:text-gray-300"}`}>
                          {t.label}
                        </button>
                      ))}
                    </div>

                    <div className="max-h-48 overflow-y-auto">
                      {/* Tab: novos vínculos */}
                      {activeTab === "vinculados" && det?.vinculados?.length > 0 && (
                        <table className="w-full text-xs">
                          <thead className="bg-gray-50 dark:bg-gray-800 sticky top-0">
                            <tr>
                              <th className="px-3 py-2 text-left text-gray-500">Código</th>
                              <th className="px-3 py-2 text-left text-gray-500">Produto</th>
                              <th className="px-3 py-2 text-left text-gray-500">Posição</th>
                              <th className="px-3 py-2 text-right text-gray-500">Saldo</th>
                            </tr>
                          </thead>
                          <tbody>
                            {det.vinculados.map((v: any, i: number) => (
                              <tr key={i} className="border-t border-gray-100 dark:border-gray-800">
                                <td className="px-3 py-1.5 font-mono text-gray-500">{v.produtoCodigo}</td>
                                <td className="px-3 py-1.5 text-gray-700 dark:text-gray-300 max-w-[160px] truncate">{v.produtoDescricao}</td>
                                <td className="px-3 py-1.5 font-mono text-orange-600 dark:text-orange-400">{v.posicaoEndereco}</td>
                                <td className="px-3 py-1.5 text-right font-mono">{v.saldo}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      )}

                      {/* Tab: alertas de capacidade */}
                      {activeTab === "alertas" && det?.alertasCapacidade?.length > 0 && (
                        <table className="w-full text-xs">
                          <thead className="bg-gray-50 dark:bg-gray-800 sticky top-0">
                            <tr>
                              <th className="px-3 py-2 text-left text-gray-500">Posição</th>
                              <th className="px-3 py-2 text-right text-gray-500">Ocupação</th>
                              <th className="px-3 py-2 text-right text-gray-500">Capacidade</th>
                              <th className="px-3 py-2 text-right text-gray-500">Excesso</th>
                            </tr>
                          </thead>
                          <tbody>
                            {det.alertasCapacidade.map((a: any, i: number) => (
                              <tr key={i} className="border-t border-gray-100 dark:border-gray-800">
                                <td className="px-3 py-1.5 font-mono font-semibold text-gray-900 dark:text-white">{a.posicaoEndereco}</td>
                                <td className="px-3 py-1.5 text-right font-mono text-yellow-600 dark:text-yellow-400 font-bold">{a.ocupacao.toLocaleString("pt-BR")}</td>
                                <td className="px-3 py-1.5 text-right font-mono text-gray-500">{a.capacidade.toLocaleString("pt-BR")}</td>
                                <td className="px-3 py-1.5 text-right font-mono text-red-600 dark:text-red-400">+{(a.ocupacao - a.capacidade).toLocaleString("pt-BR")}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      )}

                      {/* Tab: não encontrados */}
                      {activeTab === "naoEncontrados" && det?.naoEncontrados?.length > 0 && (
                        <table className="w-full text-xs">
                          <thead className="bg-gray-50 dark:bg-gray-800 sticky top-0">
                            <tr>
                              <th className="px-3 py-2 text-left text-gray-500">Código Produto</th>
                              <th className="px-3 py-2 text-left text-gray-500">Posição Indicada</th>
                              <th className="px-3 py-2 text-right text-gray-500">Dep.</th>
                            </tr>
                          </thead>
                          <tbody>
                            {det.naoEncontrados.map((n: any, i: number) => (
                              <tr key={i} className="border-t border-gray-100 dark:border-gray-800">
                                <td className="px-3 py-1.5 font-mono text-gray-700 dark:text-gray-300">{n.produtoCodigo}</td>
                                <td className="px-3 py-1.5 font-mono text-red-600 dark:text-red-400">{n.colunaIndicada}</td>
                                <td className="px-3 py-1.5 text-right text-gray-500">{n.depositanteId}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      )}
                    </div>
                  </div>
                </>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="p-5 border-t border-gray-100 dark:border-gray-800 flex justify-between items-center">
          {!resultado && !loading && (
            <p className="text-xs text-gray-400">A operação não pode ser desfeita — mas pode ser re-executada</p>
          )}
          {resultado?.success && (
            <p className="text-xs text-green-600 dark:text-green-400 flex items-center gap-1">
              <CheckCircle size={13} /> Vinculação concluída — posições atualizadas
            </p>
          )}
          {(!resultado || resultado?.success === false) && <span />}
          <div className="flex gap-3">
            <button onClick={onClose}
              className="px-4 py-2 text-sm text-gray-600 dark:text-gray-400 hover:text-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg">
              {resultado ? "Fechar" : "Cancelar"}
            </button>
            {!resultado && (
              <button onClick={executar} disabled={loading}
                className="flex items-center gap-2 bg-orange-500 hover:bg-orange-600 text-white px-5 py-2 rounded-lg text-sm font-medium disabled:opacity-60">
                <Link size={15} /> Vincular Agora
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── MODAL DE IMPORTAÇÃO ─────────────────────────────────────────────────────
function PosicaoImportModal({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);
  const [rows, setRows] = useState<any[]>([]);
  const [fileName, setFileName] = useState("");
  const [resultado, setResultado] = useState<{ criadas: number; erros: string[]; duplicatas: string[] } | null>(null);
  const [loading, setLoading] = useState(false);

  const COLUNAS = ["rua", "posicao", "nivel", "capacidade"];

  function baixarModelo() {
    const ws = XLSX.utils.aoa_to_sheet([
      COLUNAS,
      ["A", "01", "01", "10"],
      ["A", "02", "01", "10"],
    ]);
    ws["!cols"] = COLUNAS.map(() => ({ wch: 14 }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Posicoes");
    XLSX.writeFile(wb, "modelo_posicoes.xlsx");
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
      setRows(json.slice(0, 5000));
      setResultado(null);
    };
    reader.readAsArrayBuffer(file);
  }

  async function confirmar() {
    if (!rows.length) return;
    setLoading(true);
    try {
      const res = await fetch("/api/posicoes/importar-excel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ posicoes: rows }),
        credentials: "include",
      });
      const data = await res.json();
      setResultado(data);
      qc.invalidateQueries({ queryKey: ["posicoes"] });
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-white dark:bg-gray-900 rounded-2xl shadow-2xl w-full max-w-3xl">
        <div className="flex items-center justify-between p-5 border-b border-gray-100 dark:border-gray-800">
          <h2 className="font-bold text-gray-900 dark:text-white flex items-center gap-2">
            <UploadSimple size={18} className="text-orange-500" /> Importar Posições via Excel
          </h2>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600"><X size={20} /></button>
        </div>
        <div className="p-5 space-y-4">
          <p className="text-xs text-gray-500 dark:text-gray-400">
            As posições pertencem ao grupo gestor e ficam disponíveis para todos os depositantes.
          </p>
          <div className="flex gap-3">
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
              <p className="text-xs text-gray-500 dark:text-gray-400">{rows.length} linha(s) detectada(s) — preview das primeiras 10:</p>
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
                        {COLUNAS.map(c => <td key={c} className="px-3 py-2 text-gray-700 dark:text-gray-300">{String(row[c] ?? "")}</td>)}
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
                <CheckCircle size={18} /> {resultado.criadas} posição(ões) criada(s)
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
              {loading ? "Importando..." : `Confirmar Importação (${rows.length} itens)`}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── MODAL DE CRIAÇÃO/EDIÇÃO ──────────────────────────────────────────────────
function PosicaoModal({ posicao, onClose }: { posicao?: any; onClose: () => void }) {
  const qc = useQueryClient();
  const [form, setForm] = useState({
    rua:       posicao?.rua      ?? "",
    posicao:   posicao?.coluna   ?? "",
    nivel:     posicao?.nivel    ?? "",
    capacidade: posicao?.capacidade ?? "",
  });
  const save = useMutation({
    mutationFn: async () => {
      const payload = { rua: form.rua, coluna: form.posicao, nivel: form.nivel, capacidade: form.capacidade };
      if (posicao?.id) return (await api.posicoes[":id"].$put({ param: { id: String(posicao.id) }, json: payload })).json();
      return (await api.posicoes.$post({ json: payload })).json();
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["posicoes"] }); onClose(); },
  });
  const f = (k: string) => (e: any) => setForm(v => ({ ...v, [k]: e.target.value }));
  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-white dark:bg-gray-900 rounded-2xl shadow-2xl w-full max-w-sm">
        <div className="flex items-center justify-between p-5 border-b border-gray-100 dark:border-gray-800">
          <h2 className="font-bold text-gray-900 dark:text-white">{posicao ? "Editar Posição" : "Nova Posição"}</h2>
          <button onClick={onClose} className="text-gray-400 text-xl">&times;</button>
        </div>
        <div className="p-5 space-y-1 text-xs text-gray-500 dark:text-gray-400 mb-2">
          Posições pertencem ao grupo gestor — visíveis para todos os depositantes.
        </div>
        <div className="px-5 grid grid-cols-2 gap-4">
          {[["Rua", "rua"], ["Posição", "posicao"], ["Nível", "nivel"], ["Capacidade", "capacidade"]].map(([label, key]) => (
            <div key={key}>
              <label className="text-xs font-medium text-gray-600 dark:text-gray-400 mb-1 block">{label}</label>
              <input value={(form as any)[key]} onChange={f(key)}
                className="w-full border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-sm bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-400" />
            </div>
          ))}
        </div>
        <div className="px-5 py-3 text-sm text-gray-500 dark:text-gray-400 font-mono text-center bg-gray-50 dark:bg-gray-800/50 rounded-lg mx-5 mt-4 mb-2">
          Endereço: {form.rua || "?"}-{String(form.posicao || "?").padStart(2, "0")}-{String(form.nivel || "?").padStart(2, "0")}
        </div>
        <div className="flex justify-end gap-3 p-5 border-t border-gray-100 dark:border-gray-800">
          <button onClick={onClose} className="px-4 py-2 text-sm rounded-lg border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-400">Cancelar</button>
          <button onClick={() => save.mutate()} disabled={save.isPending}
            className="px-4 py-2 text-sm rounded-lg bg-orange-500 hover:bg-orange-600 text-white font-medium disabled:opacity-60">
            {save.isPending ? "Salvando..." : "Salvar"}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── PÁGINA PRINCIPAL ─────────────────────────────────────────────────────────
export function EstoquePage() {
  const { depositanteId } = useDepositante();
  const [search, setSearch] = useState("");
  const [modal, setModal] = useState<any>(null);
  const [importModal, setImportModal] = useState(false);
  const [filtroStatus, setFiltroStatus] = useState<"todos" | "ocupada" | "livre">("todos");
  const [modalAutoVincular, setModalAutoVincular] = useState(false);

  // Posições GLOBAIS — sem filtro por depositante
  const posicoesQ = useQuery({
    queryKey: ["posicoes"],
    queryFn: async () => (await api.posicoes.$get({ query: {} })).json(),
  });

  // Produtos do depositante ativo (para aba de saldo)
  const produtosQ = useQuery({
    queryKey: ["produtos", depositanteId],
    queryFn: async () => (await api.produtos.$get({ query: { depositanteId: String(depositanteId) } })).json(),
    enabled: !!depositanteId,
  });

  const posicoes: any[] = (posicoesQ.data as any)?.posicoes ?? [];
  const produtos: any[] = (produtosQ.data as any)?.produtos ?? [];

  const filtered = posicoes.filter((p: any) => {
    const matchSearch =
      p.endereco?.toLowerCase().includes(search.toLowerCase()) ||
      String(p.rua).toLowerCase().includes(search.toLowerCase());
    const matchStatus =
      filtroStatus === "todos" ? true :
      filtroStatus === "ocupada" ? p.ocupada :
      !p.ocupada;
    return matchSearch && matchStatus;
  });

  const totalOcupadas = posicoes.filter((p: any) => p.ocupada).length;
  const totalLivres   = posicoes.filter((p: any) => !p.ocupada).length;

  // ─── Helpers para exportação ──────────────────────────────────────────────
  function buildRows() {
    return posicoes.map((pos: any) => {
      if (pos.ocupada && pos.ocupacao?.length) {
        // Uma linha por ocupante
        return pos.ocupacao.map((oc: any) => ({
          endereco:   pos.endereco ?? "",
          rua:        pos.rua ?? "",
          posicao:    pos.coluna ?? "",
          nivel:      pos.nivel ?? "",
          capacidade: pos.capacidade ?? "",
          status:     "Ocupada",
          depositante: oc.depositanteNome,
          produto:    oc.produtoDescricao,
          codigo:     oc.produtoCodigo,
          quantidade: oc.saldo,
          unidade:    oc.produtoUnidade,
        }));
      }
      return [{
        endereco:   pos.endereco ?? "",
        rua:        pos.rua ?? "",
        posicao:    pos.coluna ?? "",
        nivel:      pos.nivel ?? "",
        capacidade: pos.capacidade ?? "",
        status:     "Livre",
        depositante: "—",
        produto:    "—",
        codigo:     "—",
        quantidade: "",
        unidade:    "—",
      }];
    }).flat();
  }

  function exportarExcelPosicoes() {
    if (!posicoes.length) return;
    const rows = buildRows().map((r: any) => ({
      "Endereço":    r.endereco,
      "Rua":         r.rua,
      "Posição":     r.posicao,
      "Nível":       r.nivel,
      "Capacidade":  r.capacidade,
      "Status":      r.status,
      "Depositante": r.depositante,
      "Produto":     r.produto,
      "Código":      r.codigo,
      "Qtd":         r.quantidade,
      "Unidade":     r.unidade,
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    ws["!cols"] = Object.keys(rows[0]).map(k => ({ wch: Math.max(k.length + 2, 14) }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Posicoes");
    XLSX.writeFile(wb, `posicoes-${new Date().toISOString().slice(0, 10)}.xlsx`);
  }

  function exportarPdfPosicoes() {
    if (!posicoes.length) return;
    const rows = buildRows();
    const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });

    doc.setFillColor(232, 119, 34);
    doc.rect(0, 0, 297, 20, "F");
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(13);
    doc.setFont("helvetica", "bold");
    doc.text("NT-TEF — Relatório de Posições de Estoque (Grupo Gestor)", 14, 12);
    doc.setFontSize(8);
    doc.setFont("helvetica", "normal");
    doc.text(
      `Gerado em: ${new Date().toLocaleString("pt-BR")}   |   Total: ${posicoes.length} posição(ões)   |   Ocupadas: ${totalOcupadas}   |   Livres: ${totalLivres}`,
      14, 17,
    );

    autoTable(doc, {
      startY: 24,
      head: [["Endereço", "Rua", "Posição", "Nível", "Cap.", "Status", "Depositante", "Produto", "Código", "Qtd", "Un."]],
      body: rows.map((r: any) => [
        r.endereco, r.rua, r.posicao, r.nivel,
        r.capacidade !== "" ? r.capacidade : "—",
        r.status,
        r.depositante,
        r.produto,
        r.codigo,
        r.quantidade !== "" ? String(r.quantidade) : "—",
        r.unidade,
      ]),
      headStyles: { fillColor: [232, 119, 34], textColor: 255, fontStyle: "bold", fontSize: 7.5 },
      bodyStyles: { fontSize: 7, textColor: 40 },
      alternateRowStyles: { fillColor: [253, 246, 237] },
      didDrawCell: (data: any) => {
        if (data.section === "body" && data.column.index === 5) {
          const val = data.cell.text[0];
          data.cell.styles.textColor = val === "Ocupada" ? [180, 70, 0] : [22, 120, 50];
          data.cell.styles.fontStyle = "bold";
        }
      },
      margin: { left: 8, right: 8 },
      styles: { overflow: "ellipsize", cellPadding: 1.5 },
      columnStyles: {
        0: { cellWidth: 22 },
        1: { cellWidth: 12 },
        2: { cellWidth: 16 },
        3: { cellWidth: 12 },
        4: { cellWidth: 14 },
        5: { cellWidth: 18 },
        6: { cellWidth: 42 },
        7: { cellWidth: 52 },
        8: { cellWidth: 20 },
        9: { cellWidth: 14 },
        10: { cellWidth: 12 },
      },
    });

    const pageCount = (doc as any).internal.getNumberOfPages();
    for (let i = 1; i <= pageCount; i++) {
      doc.setPage(i);
      doc.setFontSize(7);
      doc.setTextColor(150);
      doc.text(`Página ${i} de ${pageCount}`, 260, 205);
    }

    doc.save(`posicoes-${new Date().toISOString().slice(0, 10)}.pdf`);
  }

  return (
    <div className="p-6">
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-xl font-bold text-gray-900 dark:text-white">Posições de Estoque</h1>
          <p className="text-gray-500 dark:text-gray-400 text-sm">
            {posicoes.length} posição(ões) cadastrada(s) —&nbsp;
            <span className="text-orange-600 dark:text-orange-400 font-medium">{totalOcupadas} ocupadas</span>
            &nbsp;/&nbsp;
            <span className="text-green-600 dark:text-green-400 font-medium">{totalLivres} livres</span>
            &nbsp;— Visível para todos os depositantes
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button onClick={exportarExcelPosicoes} disabled={posicoes.length === 0}
            className="flex items-center gap-2 border border-green-400 text-green-700 dark:text-green-400 hover:bg-green-50 dark:hover:bg-green-900/20 text-sm font-medium px-4 py-2.5 rounded-xl transition-colors disabled:opacity-40">
            <FileXls size={16} weight="bold" /> Exportar Excel
          </button>
          <button onClick={exportarPdfPosicoes} disabled={posicoes.length === 0}
            className="flex items-center gap-2 border border-red-400 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20 text-sm font-medium px-4 py-2.5 rounded-xl transition-colors disabled:opacity-40">
            <FilePdf size={16} weight="bold" /> Relatório PDF
          </button>
          <button onClick={() => setImportModal(true)}
            className="flex items-center gap-2 border border-orange-400 text-orange-600 dark:text-orange-400 hover:bg-orange-50 dark:hover:bg-orange-900/20 text-sm font-medium px-4 py-2.5 rounded-xl transition-colors">
            <UploadSimple size={16} weight="bold" /> Importar Excel
          </button>
          <button onClick={() => setModalAutoVincular(true)}
            className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium px-4 py-2.5 rounded-xl transition-colors">
            <Link size={16} weight="bold" /> Vincular Produtos
          </button>
          <button onClick={() => setModal({})}
            className="flex items-center gap-2 bg-orange-500 hover:bg-orange-600 text-white text-sm font-medium px-4 py-2.5 rounded-xl">
            <Plus size={16} weight="bold" /> Nova Posição
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Mapa de Posições */}
        <div className="bg-white dark:bg-gray-900 rounded-xl shadow-sm border border-gray-100 dark:border-gray-800">
          <div className="p-4 border-b border-gray-100 dark:border-gray-800 flex items-center gap-2 flex-wrap">
            <MapPin size={16} className="text-orange-500" />
            <span className="font-semibold text-gray-900 dark:text-white text-sm">Mapa de Posições</span>

            {/* Filtro status */}
            <div className="flex gap-1 ml-auto">
              {(["todos","ocupada","livre"] as const).map(s => (
                <button key={s} onClick={() => setFiltroStatus(s)}
                  className={`text-[11px] px-2 py-1 rounded-lg font-medium transition-colors ${
                    filtroStatus === s
                      ? "bg-orange-500 text-white"
                      : "border border-gray-200 dark:border-gray-700 text-gray-500 dark:text-gray-400"
                  }`}>
                  {s === "todos" ? "Todas" : s === "ocupada" ? "Ocupadas" : "Livres"}
                </button>
              ))}
            </div>

            {/* Busca */}
            <div className="relative w-36">
              <MagnifyingGlass size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
              <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Filtrar..."
                className="w-full pl-7 pr-2 py-1.5 text-xs border border-gray-200 dark:border-gray-700 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-none" />
            </div>
          </div>

          <div className="p-4 grid grid-cols-4 sm:grid-cols-6 gap-2 max-h-[460px] overflow-y-auto">
            {posicoesQ.isLoading ? (
              [...Array(12)].map((_, i) => (
                <div key={i} className="h-14 bg-gray-100 dark:bg-gray-800 rounded-lg animate-pulse" />
              ))
            ) : filtered.length === 0 ? (
              <div className="col-span-full text-center py-8 text-gray-400">
                <Warehouse size={32} className="mx-auto mb-2 opacity-30" />
                <p className="text-xs">Nenhuma posição</p>
              </div>
            ) : filtered.map((pos: any) => {
              const ocupantes = pos.ocupacao ?? [];
              const resumo = ocupantes.length
                ? ocupantes.map((o: any) => `${o.depositanteNome}: ${o.produtoDescricao} (${o.saldo})`).join("\n")
                : "Livre";
              return (
                <button key={pos.id} onClick={() => setModal({ posicao: pos })}
                  title={`${pos.endereco}\n${resumo}`}
                  className={`rounded-lg p-2 text-center transition-all hover:scale-105 border ${
                    pos.ocupada
                      ? "bg-orange-100 dark:bg-orange-900/20 border-orange-300 dark:border-orange-700"
                      : "bg-green-50 dark:bg-green-900/10 border-green-200 dark:border-green-800"
                  }`}>
                  <p className="font-mono text-[10px] font-bold text-gray-700 dark:text-gray-300">{pos.endereco}</p>
                  {pos.ocupada && ocupantes.length > 0 && (
                    <p className="text-[9px] text-gray-500 dark:text-gray-500 truncate">
                      {ocupantes[0].depositanteNome.split(" ")[0]}
                    </p>
                  )}
                </button>
              );
            })}
          </div>

          {/* Legenda */}
          <div className="px-4 pb-3 flex gap-4 text-xs text-gray-400">
            <span className="flex items-center gap-1.5">
              <span className="w-3 h-3 rounded bg-green-200 dark:bg-green-900/40 border border-green-400" /> Livre
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-3 h-3 rounded bg-orange-200 dark:bg-orange-900/40 border border-orange-400" /> Ocupada
            </span>
          </div>
        </div>

        {/* Relatório de Ocupação — lista detalhada */}
        <div className="bg-white dark:bg-gray-900 rounded-xl shadow-sm border border-gray-100 dark:border-gray-800">
          <div className="p-4 border-b border-gray-100 dark:border-gray-800">
            <span className="font-semibold text-gray-900 dark:text-white text-sm">Ocupação por Posição</span>
            <p className="text-xs text-gray-400 mt-0.5">Posição → depositante → produto → saldo</p>
          </div>
          <div className="overflow-y-auto max-h-[460px]">
            {posicoes.length === 0 ? (
              <div className="text-center py-12 text-gray-400">
                <Warehouse size={32} className="mx-auto mb-2 opacity-30" />
                <p className="text-xs">Nenhuma posição cadastrada</p>
              </div>
            ) : (
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-left text-gray-500 dark:text-gray-400 bg-gray-50 dark:bg-gray-800/50 sticky top-0">
                    <th className="px-4 py-2.5 font-medium">Endereço</th>
                    <th className="px-4 py-2.5 font-medium">Status</th>
                    <th className="px-4 py-2.5 font-medium">Depositante</th>
                    <th className="px-4 py-2.5 font-medium">Produto</th>
                    <th className="px-4 py-2.5 font-medium text-right">Saldo</th>
                  </tr>
                </thead>
                <tbody>
                  {posicoes.map((pos: any, i: number) => {
                    const ocupantes = pos.ocupacao ?? [];
                    if (!ocupantes.length) {
                      return (
                        <tr key={pos.id} className={`border-t border-gray-50 dark:border-gray-800 ${i % 2 ? "bg-gray-50/30 dark:bg-gray-800/10" : ""}`}>
                          <td className="px-4 py-2 font-mono font-semibold text-gray-900 dark:text-white">{pos.endereco}</td>
                          <td className="px-4 py-2">
                            <span className="text-[10px] font-medium px-1.5 py-0.5 rounded-full bg-green-100 text-green-700 dark:bg-green-900/20 dark:text-green-400">Livre</span>
                          </td>
                          <td className="px-4 py-2 text-gray-400">—</td>
                          <td className="px-4 py-2 text-gray-400">—</td>
                          <td className="px-4 py-2 text-right text-gray-400">—</td>
                        </tr>
                      );
                    }
                    return ocupantes.map((oc: any, j: number) => (
                      <tr key={`${pos.id}-${j}`} className={`border-t border-gray-50 dark:border-gray-800 ${i % 2 ? "bg-gray-50/30 dark:bg-gray-800/10" : ""}`}>
                        <td className="px-4 py-2 font-mono font-semibold text-gray-900 dark:text-white">
                          {j === 0 ? pos.endereco : ""}
                        </td>
                        <td className="px-4 py-2">
                          {j === 0 && (
                            <span className="text-[10px] font-medium px-1.5 py-0.5 rounded-full bg-orange-100 text-orange-700 dark:bg-orange-900/20 dark:text-orange-400">Ocupada</span>
                          )}
                        </td>
                        <td className="px-4 py-2 text-gray-700 dark:text-gray-300 truncate max-w-[110px]">{oc.depositanteNome}</td>
                        <td className="px-4 py-2 text-gray-700 dark:text-gray-300 truncate max-w-[130px]">
                          <span title={oc.produtoDescricao}>{oc.produtoDescricao}</span>
                          {oc.produtoCodigo && <span className="text-gray-400 ml-1">({oc.produtoCodigo})</span>}
                        </td>
                        <td className="px-4 py-2 text-right font-mono font-semibold text-orange-600 dark:text-orange-400">
                          {oc.saldo.toLocaleString("pt-BR")} {oc.produtoUnidade}
                        </td>
                      </tr>
                    ));
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </div>

      {/* Saldo por produto do depositante ativo */}
      {depositanteId > 0 && (
        <div className="mt-6 bg-white dark:bg-gray-900 rounded-xl shadow-sm border border-gray-100 dark:border-gray-800">
          <div className="p-4 border-b border-gray-100 dark:border-gray-800">
            <span className="font-semibold text-gray-900 dark:text-white text-sm">Saldo por Produto — Depositante Ativo</span>
          </div>
          <div className="overflow-y-auto max-h-[320px]">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left text-gray-500 dark:text-gray-400 bg-gray-50 dark:bg-gray-800/50">
                  <th className="px-4 py-2.5 font-medium">Produto</th>
                  <th className="px-4 py-2.5 font-medium text-right">Estoque</th>
                  <th className="px-4 py-2.5 font-medium text-right">Valor</th>
                  <th className="px-4 py-2.5 font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {produtos.slice(0, 50).map((p: any, i: number) => {
                  const abaixoMin = (p.estoqueAtual ?? 0) <= (p.estoqueMinimo ?? 0);
                  const zerado    = (p.estoqueAtual ?? 0) === 0;
                  return (
                    <tr key={p.id} className={`border-t border-gray-50 dark:border-gray-800 ${i % 2 ? "bg-gray-50/30 dark:bg-gray-800/10" : ""}`}>
                      <td className="px-4 py-2.5">
                        <p className="font-medium text-gray-900 dark:text-white truncate max-w-[200px]">{p.descricao}</p>
                        <p className="text-gray-400 font-mono">{p.codigo}</p>
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono font-semibold text-gray-900 dark:text-white">
                        {(p.estoqueAtual ?? 0).toLocaleString("pt-BR")} {p.unidade}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-green-600 dark:text-green-400">
                        R$ {((p.estoqueAtual ?? 0) * (p.precoCompra ?? 0)).toFixed(2)}
                      </td>
                      <td className="px-4 py-2.5">
                        <span className={`text-[10px] font-medium px-1.5 py-0.5 rounded-full ${
                          zerado    ? "bg-red-100 text-red-700 dark:bg-red-900/20 dark:text-red-400" :
                          abaixoMin ? "bg-yellow-100 text-yellow-700 dark:bg-yellow-900/20 dark:text-yellow-400" :
                          "bg-green-100 text-green-700 dark:bg-green-900/20 dark:text-green-400"
                        }`}>{zerado ? "Zerado" : abaixoMin ? "Abaixo Min" : "OK"}</span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {modal !== null && (
        <PosicaoModal posicao={modal.posicao} onClose={() => setModal(null)} />
      )}
      {importModal && (
        <PosicaoImportModal onClose={() => setImportModal(false)} />
      )}
      {modalAutoVincular && (
        <ModalAutoVincular
          onClose={() => setModalAutoVincular(false)}
          onDone={() => {
            posicoesQ.refetch();
          }}
        />
      )}
    </div>
  );
}

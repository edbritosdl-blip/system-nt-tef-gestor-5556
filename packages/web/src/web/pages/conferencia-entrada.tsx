/**
 * Módulo: Solicitações / Conferência
 * Aba unificada para:
 *  - Fluxo Saída → Solicitar Separação
 *  - Fluxo Entrada → Solicitar Conferência (novo)
 *  - Devoluções Pendentes (divergências)
 */
import { useState, useEffect, useRef, useCallback } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  ArrowFatDown, ArrowFatUp, FileText, Package, CheckCircle,
  XCircle, Warning, ListChecks, Printer, X, Barcode,
  ClipboardText, ArrowsCounterClockwise, Eye, Buildings,
  CaretDown, CaretRight,
} from "@phosphor-icons/react";

// ─── Auth fetch ────────────────────────────────────────────────────────────────
function authFetch(url: string, opts: RequestInit = {}): Promise<Response> {
  const token = typeof window !== "undefined"
    ? localStorage.getItem("auth_token") ?? localStorage.getItem("token") ?? ""
    : "";
  const headers = new Headers(opts.headers ?? {});
  if (token) headers.set("Authorization", `Bearer ${token}`);
  return fetch(url, { ...opts, headers });
}

// ─── CFOP helpers ──────────────────────────────────────────────────────────────
function cfopDirection(cfop: string | null | undefined): "entrada" | "saida" | "todos" {
  if (!cfop) return "todos";
  const c = String(cfop).trim();
  const first = c[0];
  if (["1", "2", "3"].includes(first)) return "entrada";
  if (["5", "6", "7"].includes(first)) return "saida";
  return "todos";
}

// ─── Status helpers ────────────────────────────────────────────────────────────
const statusColor = (s: string) =>
  ({
    pendente: "bg-yellow-100 text-yellow-700 dark:bg-yellow-900/20 dark:text-yellow-400",
    conferida: "bg-blue-100 text-blue-700 dark:bg-blue-900/20 dark:text-blue-400",
    divergente: "bg-red-100 text-red-700 dark:bg-red-900/20 dark:text-red-400",
    processada: "bg-green-100 text-green-700 dark:bg-green-900/20 dark:text-green-400",
    em_conferencia: "bg-blue-100 text-blue-700 dark:bg-blue-900/20 dark:text-blue-400",
    em_separacao: "bg-purple-100 text-purple-700 dark:bg-purple-900/20 dark:text-purple-400",
    concluida: "bg-green-100 text-green-700 dark:bg-green-900/20 dark:text-green-400",
    cancelada: "bg-gray-100 text-gray-500 dark:bg-gray-800 dark:text-gray-400",
    aberta: "bg-blue-100 text-blue-700",
    ajustado: "bg-orange-100 text-orange-700",
  }[s] ?? "bg-gray-100 text-gray-700");

const statusLabel = (s: string) =>
  ({
    pendente: "Pendente",
    conferida: "Conferida",
    divergente: "Divergente",
    processada: "Processada",
    em_conferencia: "Em Conferência",
    em_separacao: "Em Separação",
    concluida: "Concluída",
    cancelada: "Cancelada",
    aberta: "Aberta",
    ajustado: "Ajustado",
  }[s] ?? s);

// ════════════════════════════════════════════════════════════════════════════
// Modal: Conferência de Entrada
// ════════════════════════════════════════════════════════════════════════════
function ModalConferenciaEntrada({
  nfe, depositanteId, userId, onClose, onConcluido,
}: {
  nfe: any; depositanteId: number; userId: string;
  onClose: () => void; onConcluido: () => void;
}) {
  const qc = useQueryClient();
  const [conferenciaId, setConferenciaId] = useState<number | null>(null);
  const [itens, setItens] = useState<any[]>([]);
  const [iniciando, setIniciando] = useState(true);
  const [selecionados, setSelecionados] = useState<Set<number>>(new Set());

  // Iniciar conferência ao abrir
  useEffect(() => {
    (async () => {
      try {
        const res = await authFetch("/api/conferencias/iniciar", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ nfeId: nfe.id, depositanteId, userId }),
        });
        const data = await res.json() as any;
        if (!res.ok) { toast.error(data.message ?? "Erro ao iniciar conferência"); onClose(); return; }
        setConferenciaId(data.conferencia?.id ?? null);
        setItens((data.itens ?? []).map((i: any) => ({
          ...i,
          quantidadeConferida: Number(i.quantidade_conferida ?? i.quantidadeConferida ?? 0),
          quantidadeNf: Number(i.quantidade_nf ?? i.quantidadeNf ?? 0),
          status: i.status ?? "pendente",
        })));
        if (data.reaproveitada) toast.info("Retomando conferência em andamento.");
      } catch { toast.error("Erro ao iniciar conferência"); onClose(); }
      finally { setIniciando(false); }
    })();
  }, []);

  const totalItens = itens.length;
  const totalOk = itens.filter(i => i.status === "ok").length;
  const temDivergencia = itens.some(i => {
    const conferida = Number(i.quantidadeConferida ?? 0);
    const nfQ = Number(i.quantidadeNf ?? 0);
    return Math.abs(conferida - nfQ) > 0.001;
  });

  const updateQtd = (itemId: number, qtd: number) => {
    setItens(prev => prev.map(i => {
      if (i.id !== itemId) return i;
      const nfQ = Number(i.quantidadeNf ?? 0);
      const diff = Math.abs(qtd - nfQ);
      return { ...i, quantidadeConferida: qtd, status: diff < 0.001 ? "ok" : "divergente" };
    }));
  };

  const selecionarTudo = async () => {
    if (!conferenciaId) return;
    try {
      await authFetch(`/api/conferencias/${conferenciaId}/conferir-tudo`, { method: "POST" });
      setItens(prev => prev.map(i => ({ ...i, quantidadeConferida: Number(i.quantidadeNf ?? 0), status: "ok" })));
      setSelecionados(new Set(itens.map(i => i.id)));
      toast.success("Todos os itens marcados como conferidos!");
    } catch { toast.error("Erro ao selecionar todos"); }
  };

  const finalizarMutation = useMutation({
    mutationFn: async () => {
      if (!conferenciaId) throw new Error("Conferência não iniciada");
      const res = await authFetch(`/api/conferencias/${conferenciaId}/finalizar`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId,
          itens: itens.map(i => ({
            id: i.id,
            quantidadeConferida: Number(i.quantidadeConferida ?? 0),
            quantidadeNf: Number(i.quantidadeNf ?? 0),
          })),
        }),
      });
      if (!res.ok) throw new Error((await res.json() as any).message ?? "Erro ao finalizar");
      return res.json() as Promise<any>;
    },
    onSuccess: (data) => {
      if (data.temDivergencia) {
        toast.warning("Conferência concluída com divergências! Relatório de devolução gerado.");
      } else {
        toast.success("Conferência concluída! Estoque atualizado.");
      }
      qc.invalidateQueries({ queryKey: ["nfes"] });
      qc.invalidateQueries({ queryKey: ["devolucoes-divergencia"] });
      onConcluido();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const titulo = `NF ${nfe.numero ?? "—"}/${nfe.serie ?? "—"}`;

  return (
    <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4">
      <div className="bg-white dark:bg-gray-900 rounded-2xl shadow-2xl w-full max-w-3xl max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="p-5 border-b border-gray-100 dark:border-gray-800 flex items-center justify-between bg-blue-50 dark:bg-blue-900/10 rounded-t-2xl">
          <div className="flex items-center gap-3">
            <ArrowFatDown size={20} className="text-blue-600" />
            <div>
              <h2 className="font-bold text-gray-900 dark:text-white">Conferência de Entrada — {titulo}</h2>
              <p className="text-xs text-gray-500 mt-0.5">
                {nfe.emitente_nome ?? nfe.emitenteNome ?? ""}
                {nfe.cfop ? ` · CFOP ${nfe.cfop}` : ""}
              </p>
            </div>
          </div>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-300">
            <X size={20} />
          </button>
        </div>

        {iniciando ? (
          <div className="flex items-center justify-center py-20">
            <div className="w-8 h-8 border-4 border-blue-500 border-t-transparent rounded-full animate-spin" />
            <span className="ml-3 text-sm text-gray-500">Carregando itens da nota...</span>
          </div>
        ) : (
          <>
            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {/* Progresso */}
              <div className="bg-gray-50 dark:bg-gray-800 rounded-xl p-3">
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-xs font-medium text-gray-600 dark:text-gray-400">Progresso da Conferência</span>
                  <span className="text-xs font-bold text-blue-600">{totalOk}/{totalItens} itens OK</span>
                </div>
                <div className="h-2 bg-gray-200 dark:bg-gray-700 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-blue-400 to-green-500 rounded-full transition-all duration-300"
                    style={{ width: `${totalItens > 0 ? (totalOk / totalItens) * 100 : 0}%` }}
                  />
                </div>
              </div>

              {/* Ações em lote */}
              <div className="flex gap-2">
                <button
                  onClick={selecionarTudo}
                  className="flex items-center gap-2 text-sm px-4 py-2 border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-400 rounded-lg hover:bg-blue-50 dark:hover:bg-blue-900/20 font-medium">
                  <CheckCircle size={14} /> Selecionar Tudo
                </button>
                <div className="flex-1" />
                {temDivergencia && (
                  <span className="flex items-center gap-1.5 text-xs text-amber-700 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 px-3 py-1.5 rounded-lg">
                    <Warning size={13} /> Há divergências — relatório será gerado
                  </span>
                )}
              </div>

              {/* Tabela de itens */}
              <div className="rounded-xl overflow-hidden border border-gray-100 dark:border-gray-800">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs text-gray-500 dark:text-gray-400 bg-gray-50 dark:bg-gray-800">
                      <th className="px-4 py-2.5 font-medium">Código</th>
                      <th className="px-4 py-2.5 font-medium">Descrição</th>
                      <th className="px-4 py-2.5 font-medium text-right">Qtd. NF</th>
                      <th className="px-4 py-2.5 font-medium text-right">Qtd. Conferida</th>
                      <th className="px-4 py-2.5 font-medium">Status</th>
                      <th className="px-4 py-2.5 font-medium text-center">Ação</th>
                    </tr>
                  </thead>
                  <tbody>
                    {itens.map((item) => {
                      const qtdNf = Number(item.quantidadeNf ?? 0);
                      const qtdConf = Number(item.quantidadeConferida ?? 0);
                      const ok = item.status === "ok";
                      const div = item.status === "divergente";
                      return (
                        <tr key={item.id} className={`border-t border-gray-50 dark:border-gray-800 transition-colors ${ok ? "bg-green-50/40 dark:bg-green-900/5" : div ? "bg-red-50/30 dark:bg-red-900/5" : ""}`}>
                          <td className="px-4 py-2.5 font-mono text-xs">{item.codigo}</td>
                          <td className="px-4 py-2.5 text-xs max-w-[180px] truncate">{item.descricao}</td>
                          <td className="px-4 py-2.5 text-right font-mono text-xs font-medium">{qtdNf}</td>
                          <td className="px-4 py-2.5 text-right">
                            <input
                              type="number" step="0.001" min="0"
                              value={qtdConf}
                              onChange={e => updateQtd(item.id, Number(e.target.value))}
                              className={`w-24 text-right border rounded-lg px-2 py-1 text-xs font-mono focus:outline-none focus:ring-2 dark:bg-gray-800 dark:text-white transition-colors ${
                                ok ? "border-green-400 bg-green-50 dark:bg-green-900/10 focus:ring-green-400" :
                                div ? "border-red-400 bg-red-50 dark:bg-red-900/10 focus:ring-red-400" :
                                "border-gray-200 dark:border-gray-700 focus:ring-blue-400"
                              }`}
                            />
                          </td>
                          <td className="px-4 py-2.5">
                            <span className={`text-[10px] font-medium px-2 py-0.5 rounded-full ${statusColor(item.status)}`}>
                              {ok ? "✓ OK" : div ? "⚠ Divergente" : "Pendente"}
                            </span>
                          </td>
                          <td className="px-4 py-2.5 text-center">
                            <button
                              onClick={() => updateQtd(item.id, qtdNf)}
                              className="text-xs bg-blue-100 hover:bg-blue-200 dark:bg-blue-900/20 text-blue-700 dark:text-blue-400 px-2 py-1 rounded-lg">
                              OK / Conf.
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Footer */}
            <div className="p-5 border-t border-gray-100 dark:border-gray-800 flex items-center justify-between gap-3">
              <button onClick={onClose}
                className="px-4 py-2 text-sm text-gray-600 dark:text-gray-400 hover:text-gray-800">
                Cancelar
              </button>
              <button
                onClick={() => finalizarMutation.mutate()}
                disabled={finalizarMutation.isPending || itens.length === 0}
                className={`flex items-center gap-2 px-5 py-2 rounded-lg text-sm font-medium text-white disabled:opacity-60 transition-colors ${
                  temDivergencia
                    ? "bg-amber-500 hover:bg-amber-600"
                    : "bg-green-600 hover:bg-green-700"
                }`}>
                <CheckCircle size={16} />
                {finalizarMutation.isPending
                  ? "Processando..."
                  : temDivergencia
                    ? "Conferir / Gerar Relatório de Devolução"
                    : "Conferir / OK — Dar Entrada no Estoque"}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

// ════════════════════════════════════════════════════════════════════════════
// Modal: Devoluções Pendentes (divergências)
// ════════════════════════════════════════════════════════════════════════════
function ModalDevolucaoDivergencia({
  devolucaoId, userId, onClose, onConcluido,
}: {
  devolucaoId: number; userId: string;
  onClose: () => void; onConcluido: () => void;
}) {
  const qc = useQueryClient();
  const [itens, setItens] = useState<any[]>([]);
  const [observacao, setObservacao] = useState("");

  const { data, isLoading } = useQuery({
    queryKey: ["devolucao-divergencia", devolucaoId],
    queryFn: async () => {
      const res = await authFetch(`/api/conferencias/devolucoes/${devolucaoId}`);
      if (!res.ok) throw new Error("Erro ao buscar devolução");
      return res.json() as Promise<any>;
    },
  });

  useEffect(() => {
    if (data?.itens) {
      setItens(data.itens.map((i: any) => ({ ...i, resolucao: i.resolucao ?? "aceitar", quantidadeResolvida: i.quantidade_divergente ?? 0 })));
    }
    if (data?.devolucao?.observacao) setObservacao(data.devolucao.observacao);
  }, [data]);

  const dev = data?.devolucao;

  const atualizarMutation = useMutation({
    mutationFn: async (novoStatus: string) => {
      const res = await authFetch(`/api/conferencias/devolucoes/${devolucaoId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: novoStatus, observacao, itens }),
      });
      if (!res.ok) throw new Error("Erro ao atualizar devolução");
      return res.json();
    },
    onSuccess: () => {
      toast.success("Devolução atualizada!");
      qc.invalidateQueries({ queryKey: ["devolucoes-divergencia"] });
      onConcluido();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const setResolucaoItem = (id: number, resolucao: string) =>
    setItens(prev => prev.map(i => i.id === id ? { ...i, resolucao } : i));
  const setQtdItem = (id: number, qtd: number) =>
    setItens(prev => prev.map(i => i.id === id ? { ...i, quantidadeResolvida: qtd } : i));

  return (
    <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4">
      <div className="bg-white dark:bg-gray-900 rounded-2xl shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col">
        <div className="p-5 border-b border-gray-100 dark:border-gray-800 flex items-center justify-between bg-amber-50 dark:bg-amber-900/10 rounded-t-2xl">
          <div className="flex items-center gap-3">
            <Warning size={20} className="text-amber-600" />
            <div>
              <h2 className="font-bold text-gray-900 dark:text-white">Devolução / Divergência #{devolucaoId}</h2>
              {dev && <p className="text-xs text-gray-500 mt-0.5">NF {dev.nfe_numero}/{dev.nfe_serie}</p>}
            </div>
          </div>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-300"><X size={20} /></button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {isLoading ? (
            <div className="flex items-center justify-center py-12">
              <div className="w-7 h-7 border-4 border-amber-500 border-t-transparent rounded-full animate-spin" />
            </div>
          ) : (
            <>
              <div className="rounded-xl overflow-hidden border border-gray-100 dark:border-gray-800">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs text-gray-500 dark:text-gray-400 bg-gray-50 dark:bg-gray-800">
                      <th className="px-4 py-2.5 font-medium">Código</th>
                      <th className="px-4 py-2.5 font-medium">Descrição</th>
                      <th className="px-4 py-2.5 font-medium text-right">Qtd NF</th>
                      <th className="px-4 py-2.5 font-medium text-right">Conferida</th>
                      <th className="px-4 py-2.5 font-medium text-right">Divergência</th>
                      <th className="px-4 py-2.5 font-medium">Resolução</th>
                    </tr>
                  </thead>
                  <tbody>
                    {itens.map(item => (
                      <tr key={item.id} className="border-t border-gray-50 dark:border-gray-800">
                        <td className="px-4 py-2.5 font-mono text-xs">{item.codigo}</td>
                        <td className="px-4 py-2.5 text-xs max-w-[160px] truncate">{item.descricao}</td>
                        <td className="px-4 py-2.5 text-right font-mono text-xs">{item.quantidade_nf ?? 0}</td>
                        <td className="px-4 py-2.5 text-right font-mono text-xs">{item.quantidade_conferida ?? 0}</td>
                        <td className="px-4 py-2.5 text-right font-mono text-xs text-red-600 font-bold">{item.quantidade_divergente ?? 0}</td>
                        <td className="px-4 py-2.5">
                          <select
                            value={item.resolucao ?? "aceitar"}
                            onChange={e => setResolucaoItem(item.id, e.target.value)}
                            className="text-xs border border-gray-200 dark:border-gray-700 rounded-lg px-2 py-1 bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-amber-400">
                            <option value="aceitar">Aceitar divergência</option>
                            <option value="devolver">Devolver ao fornecedor</option>
                            <option value="ajustar">Ajustar quantidade</option>
                          </select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div>
                <label className="text-xs font-medium text-gray-600 dark:text-gray-400 mb-1 block">Observação</label>
                <textarea
                  value={observacao} onChange={e => setObservacao(e.target.value)} rows={2}
                  placeholder="Registre a tratativa, motivo ou próximos passos..."
                  className="w-full border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-sm bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-400 resize-none" />
              </div>
            </>
          )}
        </div>

        <div className="p-5 border-t border-gray-100 dark:border-gray-800 flex justify-between gap-3">
          <button onClick={onClose}
            className="px-4 py-2 text-sm text-gray-600 dark:text-gray-400 hover:text-gray-800">
            Fechar
          </button>
          <div className="flex gap-2">
            <button
              onClick={() => atualizarMutation.mutate("ajustado")}
              disabled={atualizarMutation.isPending}
              className="flex items-center gap-2 px-4 py-2 border border-amber-300 dark:border-amber-700 text-amber-700 dark:text-amber-400 rounded-lg text-sm font-medium hover:bg-amber-50 dark:hover:bg-amber-900/20 disabled:opacity-60">
              <ArrowsCounterClockwise size={14} />
              Salvar Ajustes
            </button>
            <button
              onClick={() => atualizarMutation.mutate("concluido")}
              disabled={atualizarMutation.isPending}
              className="flex items-center gap-2 px-4 py-2 bg-green-600 hover:bg-green-700 text-white rounded-lg text-sm font-medium disabled:opacity-60">
              <CheckCircle size={14} />
              Concluir Devolução
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ════════════════════════════════════════════════════════════════════════════
// Componente Principal: Tab Solicitações / Conferência
// ════════════════════════════════════════════════════════════════════════════
export interface SolicitacoesConferenciaProps {
  depositanteId: number;
  userId: string;
  nfes: any[];
  solicitacoes: any[];
  solicitacoesLoading: boolean;
  selectedSolicitacao: number | null;
  setSelectedSolicitacao: (id: number | null) => void;
  solicitacaoDetail: any;
  solicitacaoDetailLoading: boolean;
  filtroTipoSol: string;
  setFiltroTipoSol: (f: any) => void;
  cancelarSolicitacaoMutation: any;
  onSolicitarSeparacao: (nfe: any) => void;
  onConcluido: () => void;
}

type SubTab = "solicitacoes" | "devolucoes_pendentes";
type FiltroNfe = "todos" | "entrada" | "saida";

export function SolicitacoesConferencia({
  depositanteId, userId, nfes, solicitacoes, solicitacoesLoading,
  selectedSolicitacao, setSelectedSolicitacao, solicitacaoDetail,
  solicitacaoDetailLoading, filtroTipoSol, setFiltroTipoSol,
  cancelarSolicitacaoMutation, onSolicitarSeparacao, onConcluido,
}: SolicitacoesConferenciaProps) {
  const qc = useQueryClient();
  const [subTab, setSubTab] = useState<SubTab>("solicitacoes");
  const [filtroNfe, setFiltroNfe] = useState<FiltroNfe>("todos");
  const [nfeSelecionada, setNfeSelecionada] = useState<any | null>(null);
  const [modalConferencia, setModalConferencia] = useState<any | null>(null);
  const [modalDevolucao, setModalDevolucao] = useState<number | null>(null);

  // Devoluções pendentes — sem filtro por depositante: exibe todas
  const devolucoesQ = useQuery({
    queryKey: ["devolucoes-divergencia"],
    queryFn: async () => {
      const res = await authFetch(`/api/conferencias/devolucoes/pendentes`);
      if (!res.ok) return { devolucoes: [] };
      return res.json() as Promise<any>;
    },
    enabled: subTab === "devolucoes_pendentes",
  });
  const devolucoeslist: any[] = devolucoesQ.data?.devolucoes ?? [];

  // Filtrar NFs por tipo (CFOP)
  const nfesFiltradas = nfes.filter(n => {
    if (filtroNfe === "todos") return true;
    const dir = cfopDirection(n.cfop ?? n.direcao_cfop ?? n.direcaoCfop);
    if (filtroNfe === "entrada") return dir === "entrada" || n.tipo === "entrada";
    if (filtroNfe === "saida") return dir === "saida" || n.tipo === "saida";
    return true;
  }).filter(n => !["devolvida", "devolvida_parcial", "cancelada"].includes(n.status));

  const solicitacoesFiltradas = filtroTipoSol === "todos"
    ? solicitacoes
    : solicitacoes.filter((s: any) => s.tipo === filtroTipoSol);

  return (
    <div className="flex flex-col gap-4 flex-1 min-h-0 overflow-hidden">

      {/* Sub-abas */}
      <div className="flex items-center gap-2 shrink-0">
        <button
          onClick={() => setSubTab("solicitacoes")}
          className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all ${subTab === "solicitacoes" ? "bg-orange-500 text-white shadow-sm" : "bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-700"}`}>
          <ListChecks size={14} />
          Notas / Solicitações
        </button>
        <button
          onClick={() => setSubTab("devolucoes_pendentes")}
          className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all ${subTab === "devolucoes_pendentes" ? "bg-amber-500 text-white shadow-sm" : "bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-700"}`}>
          <Warning size={14} />
          Devoluções Pendentes
          {devolucoeslist.filter(d => d.status === "pendente").length > 0 && (
            <span className="ml-1 bg-red-500 text-white text-[10px] font-bold px-1.5 py-0.5 rounded-full">
              {devolucoeslist.filter(d => d.status === "pendente").length}
            </span>
          )}
        </button>
      </div>

      {/* ═══ SUB-ABA: Notas / Solicitações ═══ */}
      {subTab === "solicitacoes" && (
        <div className="flex gap-6 flex-1 min-h-0 overflow-hidden">
          {/* Coluna esquerda: lista de NFs */}
          <div className="w-96 flex flex-col gap-3 min-h-0">
            {/* Filtro Entrada / Saída / Todas */}
            <div className="flex rounded-xl bg-gray-100 dark:bg-gray-800 p-1">
              {(["todos", "entrada", "saida"] as FiltroNfe[]).map(f => (
                <button key={f}
                  onClick={() => setFiltroNfe(f)}
                  className={`flex-1 py-1.5 text-xs font-medium rounded-lg transition-all ${filtroNfe === f ? "bg-white dark:bg-gray-700 text-gray-900 dark:text-white shadow-sm" : "text-gray-500 dark:text-gray-400"}`}>
                  {f === "todos" ? "☐ Todas" : f === "entrada" ? "📥 Entrada" : "📤 Saída"}
                </button>
              ))}
            </div>

            {/* Lista de NFs importadas */}
            <div className="bg-white dark:bg-gray-900 rounded-xl shadow-sm border border-gray-100 dark:border-gray-800 flex-1 overflow-hidden flex flex-col min-h-0">
              <div className="px-4 py-3 border-b border-gray-100 dark:border-gray-800 shrink-0">
                <h3 className="font-semibold text-gray-900 dark:text-white text-sm flex items-center gap-2">
                  <FileText size={14} className="text-gray-400" />
                  Notas Importadas
                  <span className="ml-auto text-[10px] bg-gray-100 dark:bg-gray-800 text-gray-500 px-2 py-0.5 rounded-full">{nfesFiltradas.length}</span>
                </h3>
              </div>
              <div className="overflow-y-auto flex-1">
                {nfesFiltradas.length === 0 ? (
                  <div className="text-center py-10 text-gray-400">
                    <FileText size={28} className="mx-auto mb-2 opacity-30" />
                    <p className="text-xs">Nenhuma nota importada</p>
                    <p className="text-[11px] opacity-60 mt-1">Importe NFs na aba "Notas Fiscais"</p>
                  </div>
                ) : (
                  nfesFiltradas.map((nfe: any) => {
                    const dir = cfopDirection(nfe.cfop ?? nfe.direcao_cfop ?? nfe.direcaoCfop) !== "todos"
                      ? cfopDirection(nfe.cfop ?? nfe.direcao_cfop ?? nfe.direcaoCfop)
                      : (nfe.tipo ?? "entrada");
                    const isSelected = nfeSelecionada?.id === nfe.id;
                    return (
                      <div key={nfe.id}
                        className={`border-b border-gray-50 dark:border-gray-800 transition-all ${isSelected ? "bg-orange-50 dark:bg-orange-900/10 border-l-2 border-l-orange-500" : "hover:bg-gray-50 dark:hover:bg-gray-800/50"}`}>
                        {/* Cabeçalho da nota (clicável) */}
                        <button
                          onClick={() => setNfeSelecionada(isSelected ? null : nfe)}
                          className="w-full text-left p-3">
                          <div className="flex items-center justify-between mb-1">
                            <div className="flex items-center gap-1.5">
                              {dir === "entrada"
                                ? <ArrowFatDown size={11} className="text-blue-500" />
                                : <ArrowFatUp size={11} className="text-orange-500" />}
                              <span className="text-xs font-semibold text-gray-800 dark:text-gray-200">
                                NF {nfe.numero ?? "—"}/{nfe.serie ?? "—"}
                              </span>
                              <span className={`text-[10px] font-medium px-1.5 py-0.5 rounded-full ${dir === "entrada" ? "bg-blue-100 text-blue-700" : "bg-orange-100 text-orange-700"}`}>
                                {dir === "entrada" ? "Entrada" : "Saída"}
                              </span>
                            </div>
                            {isSelected
                              ? <CaretDown size={12} className="text-gray-400" />
                              : <CaretRight size={12} className="text-gray-400" />}
                          </div>
                          <p className="text-[10px] text-gray-500 truncate">{nfe.emitente_nome ?? nfe.emitenteNome ?? "—"}</p>
                          {nfe.cfop && <p className="text-[10px] text-gray-400 font-mono">CFOP: {nfe.cfop}</p>}
                          <div className="flex items-center gap-2 mt-1">
                            <span className={`text-[10px] font-medium px-1.5 py-0.5 rounded-full ${statusColor(nfe.status)}`}>{statusLabel(nfe.status)}</span>
                          </div>
                        </button>

                        {/* Botões de ação — aparecem quando selecionada */}
                        {isSelected && (
                          <div className="px-3 pb-3 flex gap-2">
                            {/* Solicitar Separação (saída) */}
                            <button
                              onClick={() => onSolicitarSeparacao(nfe)}
                              className="flex-1 flex items-center justify-center gap-1.5 text-xs font-medium px-3 py-2 bg-orange-500 hover:bg-orange-600 text-white rounded-lg transition-colors">
                              <ArrowFatUp size={12} /> Solicitar Separação
                            </button>
                            {/* Solicitar Conferência (entrada) */}
                            <button
                              onClick={() => setModalConferencia(nfe)}
                              className="flex-1 flex items-center justify-center gap-1.5 text-xs font-medium px-3 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors">
                              <ArrowFatDown size={12} /> Solicitar Conferência
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>

          {/* Coluna direita: solicitações existentes */}
          <div className="flex-1 flex flex-col gap-3 min-h-0 overflow-hidden">
            {/* Filtro tipo solicitação */}
            <div className="flex rounded-xl bg-gray-100 dark:bg-gray-800 p-1 w-60 shrink-0">
              {(["todos", "saida", "entrada"] as const).map(f => (
                <button key={f} onClick={() => setFiltroTipoSol(f)}
                  className={`flex-1 py-1.5 text-xs font-medium rounded-lg transition-all ${filtroTipoSol === f ? "bg-white dark:bg-gray-700 text-gray-900 dark:text-white shadow-sm" : "text-gray-500 dark:text-gray-400"}`}>
                  {f === "todos" ? "Todos" : f === "saida" ? "Saídas" : "Entradas"}
                </button>
              ))}
            </div>

            <div className="bg-white dark:bg-gray-900 rounded-xl shadow-sm border border-gray-100 dark:border-gray-800 flex-1 overflow-hidden flex flex-col min-h-0">
              <div className="px-4 py-3 border-b border-gray-100 dark:border-gray-800 shrink-0">
                <h3 className="font-semibold text-gray-900 dark:text-white text-sm flex items-center gap-2">
                  <ListChecks size={14} className="text-gray-400" />
                  Solicitações
                  {solicitacoesLoading && <div className="w-3.5 h-3.5 border-2 border-orange-500 border-t-transparent rounded-full animate-spin ml-1" />}
                  <span className="ml-auto text-[10px] bg-gray-100 dark:bg-gray-800 text-gray-500 px-2 py-0.5 rounded-full">{solicitacoesFiltradas.length}</span>
                </h3>
              </div>

              <div className="overflow-y-auto flex-1">
                {solicitacoesFiltradas.length === 0 ? (
                  <div className="text-center py-10 text-gray-400">
                    <ListChecks size={28} className="mx-auto mb-2 opacity-30" />
                    <p className="text-xs">Nenhuma solicitação</p>
                  </div>
                ) : (
                  <div className="divide-y divide-gray-50 dark:divide-gray-800">
                    {solicitacoesFiltradas.map((sol: any) => (
                      <button key={sol.id}
                        onClick={() => setSelectedSolicitacao(sol.id === selectedSolicitacao ? null : sol.id)}
                        className={`w-full text-left p-4 hover:bg-gray-50 dark:hover:bg-gray-800/50 transition-colors ${selectedSolicitacao === sol.id ? "bg-orange-50 dark:bg-orange-900/10 border-l-2 border-l-orange-500" : ""}`}>
                        <div className="flex items-center justify-between mb-1">
                          <div className="flex items-center gap-1.5">
                            {sol.tipo === "saida"
                              ? <ArrowFatUp size={12} className="text-orange-500" />
                              : <ArrowFatDown size={12} className="text-blue-500" />}
                            <span className="text-xs font-medium text-gray-700 dark:text-gray-300">
                              #{sol.id} — {sol.tipo === "saida" ? "Saída" : "Entrada"}
                            </span>
                          </div>
                          <span className={`text-[10px] font-medium px-2 py-0.5 rounded-full ${statusColor(sol.status)}`}>
                            {statusLabel(sol.status)}
                          </span>
                        </div>
                        {sol.nfeNumero && <p className="text-[10px] text-gray-500 font-mono">NF {sol.nfeNumero}/{sol.nfeSerie}</p>}
                        {sol.solicitante && <p className="text-[10px] text-gray-500">Solicitante: {sol.solicitante}</p>}
                        <p className="text-[10px] text-gray-400 mt-1">
                          {new Date(typeof sol.createdAt === "number" ? sol.createdAt * 1000 : sol.createdAt).toLocaleString("pt-BR")}
                        </p>

                        {/* Detalhe expandido */}
                        {selectedSolicitacao === sol.id && solicitacaoDetail && (
                          <div className="mt-3 pt-3 border-t border-gray-100 dark:border-gray-800">
                            {solicitacaoDetailLoading ? (
                              <div className="w-5 h-5 border-2 border-orange-400 border-t-transparent rounded-full animate-spin mx-auto" />
                            ) : (
                              <table className="w-full text-xs">
                                <thead>
                                  <tr className="text-gray-400">
                                    <th className="text-left pb-1">Código</th>
                                    <th className="text-left pb-1">Descrição</th>
                                    <th className="text-right pb-1">Qtd</th>
                                    <th className="text-right pb-1">Separado</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {(solicitacaoDetail.itens ?? []).map((item: any) => (
                                    <tr key={item.id} className="border-t border-gray-50 dark:border-gray-800">
                                      <td className="py-1 font-mono">{item.codigo}</td>
                                      <td className="py-1 max-w-[120px] truncate">{item.descricao ?? "—"}</td>
                                      <td className="py-1 text-right font-mono">{item.quantidade}</td>
                                      <td className="py-1 text-right font-mono">{item.quantidadeSeparada}</td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            )}
                          </div>
                        )}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ═══ SUB-ABA: Devoluções Pendentes ═══ */}
      {subTab === "devolucoes_pendentes" && (
        <div className="flex-1 bg-white dark:bg-gray-900 rounded-xl shadow-sm border border-gray-100 dark:border-gray-800 overflow-hidden flex flex-col min-h-0">
          <div className="px-5 py-3.5 border-b border-gray-100 dark:border-gray-800 shrink-0 flex items-center justify-between">
            <h3 className="font-semibold text-gray-900 dark:text-white text-sm flex items-center gap-2">
              <Warning size={15} className="text-amber-500" />
              Devoluções / Divergências de Conferência
            </h3>
            <button
              onClick={() => qc.invalidateQueries({ queryKey: ["devolucoes-divergencia"] })}
              className="text-xs text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 flex items-center gap-1">
              <ArrowsCounterClockwise size={12} /> Atualizar
            </button>
          </div>

          <div className="flex-1 overflow-y-auto">
            {devolucoesQ.isLoading ? (
              <div className="flex items-center justify-center py-12">
                <div className="w-7 h-7 border-4 border-amber-500 border-t-transparent rounded-full animate-spin" />
              </div>
            ) : devolucoeslist.length === 0 ? (
              <div className="flex items-center justify-center h-full text-gray-400">
                <div className="text-center py-12">
                  <CheckCircle size={48} className="mx-auto mb-3 opacity-30 text-green-500" />
                  <p className="text-sm font-medium text-gray-600 dark:text-gray-400">Nenhuma devolução pendente</p>
                  <p className="text-xs opacity-60 mt-1">As divergências das conferências aparecerão aqui</p>
                </div>
              </div>
            ) : (
              <div className="divide-y divide-gray-50 dark:divide-gray-800">
                {devolucoeslist.map((dev: any) => (
                  <div key={dev.id} className="p-4 hover:bg-gray-50 dark:hover:bg-gray-800/30 transition-colors">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div className="p-2 rounded-lg bg-amber-100 dark:bg-amber-900/20">
                          <Warning size={16} className="text-amber-600" />
                        </div>
                        <div>
                          <p className="font-semibold text-sm text-gray-900 dark:text-white">
                            Devolução #{dev.id}
                            <span className={`ml-2 text-[10px] font-medium px-2 py-0.5 rounded-full ${statusColor(dev.status)}`}>
                              {statusLabel(dev.status)}
                            </span>
                          </p>
                          <p className="text-xs text-gray-500 mt-0.5">NF {dev.nfe_numero}/{dev.nfe_serie}</p>
                          {dev.observacao && <p className="text-xs text-gray-400 mt-0.5 italic">"{dev.observacao}"</p>}
                          <p className="text-[10px] text-gray-400 mt-1">
                            {new Date(typeof dev.created_at === "number" ? dev.created_at * 1000 : dev.created_at).toLocaleString("pt-BR")}
                          </p>
                        </div>
                      </div>
                      <div className="flex gap-2 shrink-0">
                        <button
                          onClick={() => setModalDevolucao(dev.id)}
                          className="flex items-center gap-1.5 text-xs font-medium px-3 py-2 border border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-400 rounded-lg hover:bg-amber-50 dark:hover:bg-amber-900/20">
                          <Eye size={12} /> Visualizar / Ajustar
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modals */}
      {modalConferencia && (
        <ModalConferenciaEntrada
          nfe={modalConferencia}
          depositanteId={depositanteId}
          userId={userId}
          onClose={() => setModalConferencia(null)}
          onConcluido={() => { setModalConferencia(null); onConcluido(); }}
        />
      )}
      {modalDevolucao !== null && (
        <ModalDevolucaoDivergencia
          devolucaoId={modalDevolucao}
          userId={userId}
          onClose={() => setModalDevolucao(null)}
          onConcluido={() => { setModalDevolucao(null); devolucoesQ.refetch(); }}
        />
      )}
    </div>
  );
}

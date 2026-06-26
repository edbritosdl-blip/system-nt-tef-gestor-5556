import { useState, useRef, memo, useCallback, useEffect, Component } from "react";
import { SolicitacoesConferencia } from "./conferencia-entrada";
import { useLocation } from "wouter";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "../lib/api";
import { useDepositante } from "../hooks/use-depositante";
import {
  FileText, Upload, Key, CheckCircle, Warning, XCircle,
  ArrowRight, Info, ArrowFatDown, ArrowFatUp,
  Package, Printer, WifiHigh, ListChecks,
  Plus, X, Barcode, CaretDown, Truck, Buildings, Eye,
  ClockCounterClockwise, ArrowsCounterClockwise, Tag, CalendarBlank
} from "@phosphor-icons/react";
import { authClient, getToken } from "../lib/auth";

// ─── Auth fetch helper ────────────────────────────────────────────────────────
function authFetch(url: string, opts: RequestInit = {}): Promise<Response> {
  const token = getToken();
  const headers = new Headers(opts.headers ?? {});
  if (token) headers.set("Authorization", `Bearer ${token}`);
  return fetch(url, { ...opts, headers });
}

// ─── Types ────────────────────────────────────────────────────────────────────
type ImportMode = "xml" | "chave";
type ActiveTab = "nfes" | "solicitacoes" | "separacao" | "finalizadas";
type TipoMovimento = "saida" | "entrada";
type TipoSolicitacao = "saida" | "entrada";

// ─── XML Helpers ──────────────────────────────────────────────────────────────
function getTag(xml: string, tag: string): string {
  const re = new RegExp(`<(?:[^:>]+:)?${tag}[^>]*>(.*?)</(?:[^:>]+:)?${tag}>`, "s");
  return (xml.match(re) || [])[1]?.trim() ?? "";
}
function getChave(xml: string): string {
  const m = xml.match(/Id=["']NFe(\d{44})["']/);
  return m ? m[1] : "";
}
function parseNFeXml(xml: string) {
  const chaveAcesso = getChave(xml) || `NF-${Date.now()}`;
  const numero = getTag(xml, "nNF");
  const serie = getTag(xml, "serie");
  const emitBlock = xml.match(/<(?:[^:>]+:)?emit[\s\S]*?<\/(?:[^:>]+:)?emit>/)?.[0] ?? "";
  const emitenteCnpj = getTag(emitBlock, "CNPJ");
  const emitenteNome = getTag(emitBlock, "xNome");
  const icms = xml.match(/<(?:[^:>]+:)?ICMSTot[\s\S]*?<\/(?:[^:>]+:)?ICMSTot>/)?.[0] ?? "";
  const vNF = getTag(icms, "vNF") || getTag(xml, "vNF");
  const valorTotal = vNF ? parseFloat(vNF) : 0;
  const detRe = /<(?:[^:>]+:)?det\s[^>]*>([\s\S]*?)<\/(?:[^:>]+:)?det>/g;
  const itens = [...xml.matchAll(detRe)].map(m => {
    const c = m[1];
    return {
      codigo: getTag(c, "cProd"),
      descricao: getTag(c, "xProd"),
      ean: getTag(c, "cEAN"),
      quantidade: parseFloat(getTag(c, "qCom") || "0"),
      unidade: getTag(c, "uCom") || "UN",
      valorUnitario: parseFloat(getTag(c, "vUnCom") || "0"),
      valorTotal: parseFloat(getTag(c, "vProd") || "0"),
    };
  });
  return { chaveAcesso, numero, serie, emitenteCnpj, emitenteNome, valorTotal, itens };
}

// ─── Status helpers ───────────────────────────────────────────────────────────
const statusColor = (s: string) =>
  ({
    pendente: "bg-yellow-100 text-yellow-700 dark:bg-yellow-900/20 dark:text-yellow-400",
    conferida: "bg-blue-100 text-blue-700 dark:bg-blue-900/20 dark:text-blue-400",
    divergente: "bg-red-100 text-red-700 dark:bg-red-900/20 dark:text-red-400",
    processada: "bg-green-100 text-green-700 dark:bg-green-900/20 dark:text-green-400",
    em_separacao: "bg-purple-100 text-purple-700 dark:bg-purple-900/20 dark:text-purple-400",
    concluida: "bg-green-100 text-green-700 dark:bg-green-900/20 dark:text-green-400",
    cancelada: "bg-gray-100 text-gray-500 dark:bg-gray-800 dark:text-gray-400",
    aberta: "bg-blue-100 text-blue-700 dark:bg-blue-900/20 dark:text-blue-400",
  }[s] ?? "bg-gray-100 text-gray-700");

const statusLabel = (s: string) =>
  ({
    pendente: "Pendente",
    conferida: "Conferida",
    divergente: "Divergente",
    processada: "Processada",
    em_separacao: "Em Separação",
    concluida: "Concluída",
    cancelada: "Cancelada",
    aberta: "Aberta",
  }[s] ?? s);

// ─── Item Row (conferência) ───────────────────────────────────────────────────
const ItemRow = memo(({ item, onConferir }: { item: any; onConferir: (id: number, qty: number) => void }) => {
  const [qtd, setQtd] = useState(item.quantidadeConferida ?? item.quantidade);
  const diff = Math.abs(qtd - item.quantidade) > 0.001;
  return (
    <tr className="border-t border-gray-50 dark:border-gray-800">
      <td className="px-4 py-3 font-mono text-xs">{item.codigo}</td>
      <td className="px-4 py-3 max-w-[200px] truncate text-xs">{item.descricao}</td>
      <td className="px-4 py-3 text-right font-mono text-xs">{item.quantidade}</td>
      <td className="px-4 py-3 text-right">
        <input type="number" step="0.001" value={qtd} onChange={e => setQtd(Number(e.target.value))}
          className={`w-20 text-right border rounded px-2 py-1 text-xs font-mono ${diff ? "border-yellow-400 bg-yellow-50 dark:bg-yellow-900/10" : "border-gray-200 dark:border-gray-700"} focus:outline-none focus:ring-1 focus:ring-orange-400 dark:bg-gray-800 dark:text-white`} />
      </td>
      <td className="px-4 py-3 text-right font-mono text-xs">R$ {(item.valorUnitario ?? 0).toFixed(4)}</td>
      <td className="px-4 py-3">
        <span className={`text-[10px] font-medium px-2 py-0.5 rounded-full ${statusColor(item.statusConferencia)}`}>{item.statusConferencia}</span>
      </td>
      <td className="px-4 py-3">
        <button onClick={() => onConferir(item.id, qtd)}
          className="text-xs bg-orange-100 hover:bg-orange-200 dark:bg-orange-900/20 dark:hover:bg-orange-900/40 text-orange-700 dark:text-orange-400 px-2 py-1 rounded-lg">
          Conferir
        </button>
      </td>
    </tr>
  );
});

// ─── Modal: Nova Solicitação ──────────────────────────────────────────────────
function ModalNovaSolicitacao({
  tipo, depositanteId, userId, onClose, onCreated
}: {
  tipo: TipoSolicitacao; depositanteId: number; userId: string;
  onClose: () => void; onCreated: () => void;
}) {
  const qc = useQueryClient();
  const [nfeChave, setNfeChave] = useState("");
  const [nfeNumero, setNfeNumero] = useState("");
  const [nfeSerie, setNfeSerie] = useState("");
  const [observacao, setObservacao] = useState("");
  const [solicitante, setSolicitante] = useState("");
  const [itens, setItens] = useState<{ codigo: string; descricao: string; quantidade: string }[]>([
    { codigo: "", descricao: "", quantidade: "" }
  ]);

  const addItem = () => setItens(prev => [...prev, { codigo: "", descricao: "", quantidade: "" }]);
  const removeItem = (i: number) => setItens(prev => prev.filter((_, idx) => idx !== i));
  const updateItem = (i: number, field: string, val: string) =>
    setItens(prev => prev.map((it, idx) => idx === i ? { ...it, [field]: val } : it));

  const criarMutation = useMutation({
    mutationFn: async () => {
      const validItens = itens.filter(it => it.codigo.trim() && parseFloat(it.quantidade) > 0);
      const res = await authFetch("/api/solicitacoes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          depositanteId,
          tipo,
          nfeChave: nfeChave.trim() || null,
          nfeNumero: nfeNumero.trim() || null,
          nfeSerie: nfeSerie.trim() || null,
          observacao: observacao.trim() || null,
          solicitante: solicitante.trim() || null,
          itens: validItens.map(it => ({
            codigo: it.codigo.trim(),
            descricao: it.descricao.trim(),
            quantidade: parseFloat(it.quantidade),
          })),
          userId,
        }),
      });
      if (!res.ok) throw new Error("Erro ao criar solicitação");
      return res.json();
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["solicitacoes"] });
      toast.success(`Solicitação de ${tipo === "saida" ? "Saída" : "Entrada"} criada!`);
      onCreated();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4">
      <div className="bg-white dark:bg-gray-900 rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
        <div className={`p-5 border-b border-gray-100 dark:border-gray-800 flex items-center justify-between rounded-t-2xl ${tipo === "saida" ? "bg-orange-50 dark:bg-orange-900/10" : "bg-blue-50 dark:bg-blue-900/10"}`}>
          <div className="flex items-center gap-3">
            {tipo === "saida" ? <ArrowFatUp size={20} className="text-orange-600" /> : <ArrowFatDown size={20} className="text-blue-600" />}
            <h2 className="font-bold text-gray-900 dark:text-white">Nova Solicitação de {tipo === "saida" ? "Saída" : "Entrada"}</h2>
          </div>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-300">
            <X size={20} />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* Solicitante */}
          <div>
            <label className="text-xs font-medium text-gray-600 dark:text-gray-400 mb-1 block">Solicitante</label>
            <input value={solicitante} onChange={e => setSolicitante(e.target.value)} placeholder="Nome do solicitante (opcional)"
              className="w-full border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-sm bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-400" />
          </div>

          {/* NF-e vinculada — opcional */}
          <div className="bg-gray-50 dark:bg-gray-800/50 rounded-xl p-3 space-y-3">
            <p className="text-xs font-medium text-gray-500 dark:text-gray-400 flex items-center gap-1"><FileText size={12} /> NF-e Vinculada <span className="text-gray-400">(opcional)</span></p>
            <div className="grid grid-cols-3 gap-2">
              <input value={nfeNumero} onChange={e => setNfeNumero(e.target.value)} placeholder="Número NF"
                className="border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-xs bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-orange-400" />
              <input value={nfeSerie} onChange={e => setNfeSerie(e.target.value)} placeholder="Série"
                className="border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-xs bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-orange-400" />
              <input value={nfeChave} onChange={e => setNfeChave(e.target.value.replace(/\D/g, "").slice(0, 44))} placeholder="Chave acesso (44 dig.)"
                className="border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-xs font-mono bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-orange-400" />
            </div>
          </div>

          {/* Itens */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-xs font-medium text-gray-600 dark:text-gray-400">Itens da Solicitação</label>
              <button onClick={addItem} className="flex items-center gap-1 text-xs text-orange-600 hover:text-orange-700 font-medium">
                <Plus size={12} /> Adicionar item
              </button>
            </div>
            <div className="space-y-2">
              {itens.map((item, i) => (
                <div key={i} className="grid grid-cols-[1fr_2fr_80px_32px] gap-2 items-center">
                  <input value={item.codigo} onChange={e => updateItem(i, "codigo", e.target.value)} placeholder="Código"
                    className="border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-xs bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-orange-400" />
                  <input value={item.descricao} onChange={e => updateItem(i, "descricao", e.target.value)} placeholder="Descrição"
                    className="border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-xs bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-orange-400" />
                  <input type="number" step="0.001" min="0" value={item.quantidade} onChange={e => updateItem(i, "quantidade", e.target.value)} placeholder="Qtd"
                    className="border border-gray-200 dark:border-gray-700 rounded-lg px-2 py-2 text-xs text-right font-mono bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-orange-400" />
                  <button onClick={() => removeItem(i)} className="text-gray-400 hover:text-red-500 flex items-center justify-center">
                    <X size={14} />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Observação */}
          <div>
            <label className="text-xs font-medium text-gray-600 dark:text-gray-400 mb-1 block">Observação</label>
            <textarea value={observacao} onChange={e => setObservacao(e.target.value)} placeholder="Observações (opcional)" rows={2}
              className="w-full border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-xs bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-400 resize-none" />
          </div>
        </div>

        <div className="p-5 border-t border-gray-100 dark:border-gray-800 flex justify-end gap-3">
          <button onClick={onClose} className="px-4 py-2 text-sm text-gray-600 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200">
            Cancelar
          </button>
          <button
            onClick={() => criarMutation.mutate()}
            disabled={criarMutation.isPending}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium text-white disabled:opacity-60 ${tipo === "saida" ? "bg-orange-500 hover:bg-orange-600" : "bg-blue-600 hover:bg-blue-700"}`}>
            {criarMutation.isPending ? "Criando..." : `Criar Solicitação de ${tipo === "saida" ? "Saída" : "Entrada"}`}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Modal: Relatório de Separação ───────────────────────────────────────────
function ModalRelatorioSeparacao({
  separacaoId, titulo, onClose
}: {
  separacaoId: string; titulo: string; onClose: () => void;
}) {
  const { data, isLoading } = useQuery({
    queryKey: ["separacao-relatorio", separacaoId],
    queryFn: async () => {
      const res = await authFetch(`/api/separacoes/${separacaoId}/relatorio`);
      if (!res.ok) throw new Error("Erro ao carregar relatório");
      return res.json() as Promise<any>;
    },
  });

  const handlePrint = () => {
    const printContent = document.getElementById("print-relatorio");
    if (!printContent) return;
    const w = window.open("", "_blank", "width=800,height=600");
    if (!w) { toast.error("Popup bloqueado. Permita popups."); return; }
    w.document.write(`<!DOCTYPE html><html><head><title>Separação ${titulo}</title>
    <style>
      body { font-family: Arial, sans-serif; font-size: 12px; margin: 20px; }
      h1 { font-size: 16px; margin-bottom: 4px; }
      p { margin: 2px 0; color: #555; }
      table { width: 100%; border-collapse: collapse; margin-top: 12px; }
      th { background: #f5f5f5; padding: 8px; text-align: left; border-bottom: 2px solid #ddd; font-size: 11px; text-transform: uppercase; }
      td { padding: 8px; border-bottom: 1px solid #eee; font-size: 11px; }
      .ok { color: #16a34a; font-weight: bold; }
      .parcial { color: #d97706; font-weight: bold; }
      .pendente { color: #dc2626; font-weight: bold; }
      .footer { margin-top: 24px; font-size: 10px; color: #999; border-top: 1px solid #eee; padding-top: 8px; }
      @media print { button { display: none; } }
    </style></head><body>`);
    w.document.write(printContent.innerHTML);
    w.document.write("</body></html>");
    w.document.close();
    w.focus();
    setTimeout(() => { w.print(); }, 300);
  };

  const sep = data?.separacao;
  const itens: any[] = data?.itens ?? [];
  const totalSolicitado = itens.reduce((s, i) => s + (i.quantidadeSolicitada ?? 0), 0);
  const totalSeparado = itens.reduce((s, i) => s + (i.quantidadeSeparada ?? 0), 0);

  return (
    <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4">
      <div className="bg-white dark:bg-gray-900 rounded-2xl shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col">
        <div className="p-5 border-b border-gray-100 dark:border-gray-800 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Printer size={20} className="text-gray-600 dark:text-gray-400" />
            <h2 className="font-bold text-gray-900 dark:text-white">Relatório de Separação — {titulo}</h2>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={handlePrint}
              className="flex items-center gap-2 bg-orange-500 hover:bg-orange-600 text-white text-sm font-medium px-4 py-2 rounded-lg">
              <Printer size={14} /> Imprimir / PDF
            </button>
            <button onClick={onClose} className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-300">
              <X size={20} />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          {isLoading ? (
            <div className="flex items-center justify-center py-12">
              <div className="w-8 h-8 border-4 border-orange-500 border-t-transparent rounded-full animate-spin" />
            </div>
          ) : (
            <div id="print-relatorio">
              <h1 style={{ fontSize: "16px", fontWeight: "bold" }}>Relatório de Separação — {titulo}</h1>
              <p className="text-xs text-gray-500 mb-1">
                Status: <strong>{sep?.status ?? "—"}</strong> &nbsp;|&nbsp;
                Origem: <strong>{sep?.origem ?? "manual"}</strong> &nbsp;|&nbsp;
                Gerado em: <strong>{new Date(data?.geradoEm ?? Date.now()).toLocaleString("pt-BR")}</strong>
              </p>
              {sep?.emitenteNome && <p className="text-xs text-gray-500">Emitente: <strong>{sep.emitenteNome}</strong></p>}
              {sep?.nfeNumero && <p className="text-xs text-gray-500">NF: <strong>{sep.nfeNumero}/{sep.nfeSerie}</strong></p>}
              {sep?.descricao && <p className="text-xs text-gray-500">Descrição: <strong>{sep.descricao}</strong></p>}

              <div className="mt-4 grid grid-cols-3 gap-3">
                <div className="bg-gray-50 dark:bg-gray-800 rounded-xl p-3 text-center">
                  <p className="text-2xl font-bold text-gray-900 dark:text-white">{itens.length}</p>
                  <p className="text-xs text-gray-500 mt-0.5">Itens</p>
                </div>
                <div className="bg-orange-50 dark:bg-orange-900/10 rounded-xl p-3 text-center">
                  <p className="text-2xl font-bold text-orange-600">{totalSolicitado.toFixed(0)}</p>
                  <p className="text-xs text-gray-500 mt-0.5">Qtd. Solicitada</p>
                </div>
                <div className="bg-green-50 dark:bg-green-900/10 rounded-xl p-3 text-center">
                  <p className="text-2xl font-bold text-green-600">{totalSeparado.toFixed(0)}</p>
                  <p className="text-xs text-gray-500 mt-0.5">Qtd. Separada</p>
                </div>
              </div>

              <table className="w-full mt-4 text-sm">
                <thead>
                  <tr className="text-left text-xs text-gray-500 dark:text-gray-400 bg-gray-50 dark:bg-gray-800">
                    <th className="px-4 py-2 font-medium">Código</th>
                    <th className="px-4 py-2 font-medium">Descrição</th>
                    <th className="px-4 py-2 font-medium text-right">Solicitado</th>
                    <th className="px-4 py-2 font-medium text-right">Separado</th>
                    <th className="px-4 py-2 font-medium">Status</th>
                    <th className="px-4 py-2 font-medium">✓ Confere</th>
                  </tr>
                </thead>
                <tbody>
                  {itens.map((item: any, idx: number) => (
                    <tr key={idx} className="border-t border-gray-100 dark:border-gray-800">
                      <td className="px-4 py-2 font-mono text-xs">{item.codigo}</td>
                      <td className="px-4 py-2 text-xs">{item.descricao ?? "—"}</td>
                      <td className="px-4 py-2 text-right font-mono text-xs">{item.quantidadeSolicitada}</td>
                      <td className="px-4 py-2 text-right font-mono text-xs">{item.quantidadeSeparada}</td>
                      <td className="px-4 py-2">
                        <span className={`text-[10px] font-medium px-2 py-0.5 rounded-full ${
                          item.status === "ok" ? "bg-green-100 text-green-700" :
                          item.status === "parcial" ? "bg-yellow-100 text-yellow-700" :
                          "bg-gray-100 text-gray-600"}`}>
                          {item.status}
                        </span>
                      </td>
                      <td className="px-4 py-2 text-center text-gray-300">□</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div className="mt-6 grid grid-cols-2 gap-8 text-xs text-gray-400">
                <div>
                  <p className="font-medium text-gray-600 mb-1">Conferente / Operador</p>
                  <div className="border-b border-gray-300 mt-8 mb-1" />
                  <p>Nome + Assinatura</p>
                </div>
                <div>
                  <p className="font-medium text-gray-600 mb-1">Supervisor</p>
                  <div className="border-b border-gray-300 mt-8 mb-1" />
                  <p>Nome + Assinatura</p>
                </div>
              </div>

              <p className="mt-4 text-[10px] text-gray-400 border-t border-gray-100 pt-2">
                NT-TEF Gestor de Estoque — {new Date().toLocaleString("pt-BR")}
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Modal: Separação Manual com Bipagem (NOVO) ───────────────────────────────
function ModalSeparacaoManual({
  separacaoId, titulo, itensOriginais, userId, onClose, onConcluido
}: {
  separacaoId: string; titulo: string; itensOriginais: any[];
  userId: string; onClose: () => void; onConcluido: () => void;
}) {
  const qc = useQueryClient();
  const barcodeRef = useRef<HTMLInputElement>(null);
  const [barcodeInput, setBarcodeInput] = useState("");
  const [bloqueado, setBloqueado] = useState(false);
  const [erroAtual, setErroAtual] = useState<string | null>(null);
  // Chave por item.id (numérico) para garantir unicidade independente do código
  const [qtds, setQtds] = useState<Record<number, number>>(
    Object.fromEntries(itensOriginais.map(i => [i.id, i.quantidadeSeparada ?? 0]))
  );
  const [itensState, setItensState] = useState<any[]>(itensOriginais);
  const [log, setLog] = useState<{ codigo: string; qtd: number; ok: boolean; msg: string }[]>([]);
  const [bipando, setBipando] = useState(false);

  useEffect(() => { barcodeRef.current?.focus(); }, [bloqueado]);

  const confirmarMutation = useMutation({
    mutationFn: async () => {
      // Envia as qtds acumuladas por item.id, resolvendo para codigo do item
      const payload = itensState.map(item => ({
        codigo: item.codigo,
        quantidadeConfirmada: qtds[item.id] ?? 0,
      }));
      const res = await authFetch(`/api/separacoes/${separacaoId}/confirmar-manual`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ itensConfirmados: payload, userId }),
      });
      if (!res.ok) throw new Error("Erro ao confirmar separação");
      return res.json() as Promise<any>;
    },
    onSuccess: (data) => {
      if (data.concluida) toast.success("Separação concluída com sucesso!");
      else toast.info("Separação confirmada.");
      onConcluido(); // onConcluido fecha o modal e invalida no pai
    },
    onError: () => toast.error("Erro ao confirmar separação"),
  });

  // Bipagem: chama o backend que resolve EAN→produto→item corretamente
  const handleBarcode = async () => {
    const codigo = barcodeInput.trim();
    if (!codigo || bipando) return;
    setBarcodeInput("");
    setBipando(true);

    try {
      const res = await authFetch(`/api/separacoes/${separacaoId}/bipar`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ codigo, quantidade: 1 }),
      });
      const data = await res.json() as any;

      if (!res.ok) {
        // Produto não encontrado na separação — BLOQUEAR
        setBloqueado(true);
        const msg = data?.message ?? `Código "${codigo}" não pertence a esta separação!`;
        setErroAtual(`${msg} Retire o item e bipe o código correto.`);
        setLog(prev => [{ codigo, qtd: 0, ok: false, msg: `BLOQUEADO: ${msg}` }, ...prev]);
        toast.error(msg);
        return;
      }

      // Sucesso — atualiza estado local com o item retornado pelo servidor
      setBloqueado(false);
      setErroAtual(null);
      const itemAtualizado = data.item;
      const solicitado = itemAtualizado.quantidadeSolicitada ?? 0;
      const separado = itemAtualizado.quantidadeSeparada ?? 0;
      const excedeu = separado > solicitado;

      setQtds(prev => ({ ...prev, [itemAtualizado.id]: separado }));
      setItensState(prev => prev.map(i => i.id === itemAtualizado.id ? { ...i, ...itemAtualizado } : i));
      setLog(prev => [{
        codigo: itemAtualizado.codigo,
        qtd: separado,
        ok: separado >= solicitado,
        msg: `${itemAtualizado.descricao ?? itemAtualizado.codigo} → ${separado}/${solicitado}${excedeu ? " ⚠️ EXCEDIDO" : ""}`,
      }, ...prev]);

      if (separado >= solicitado) {
        toast.success(`✓ ${itemAtualizado.descricao ?? itemAtualizado.codigo} completo (${separado}/${solicitado})`);
      } else {
        toast.info(`${itemAtualizado.descricao ?? itemAtualizado.codigo}: ${separado}/${solicitado}`);
      }

      if (data.todosConcluidos) {
        toast.success("🎉 Todos os itens separados!");
      }
    } catch {
      toast.error("Erro de comunicação com o servidor");
    } finally {
      setBipando(false);
      barcodeRef.current?.focus();
    }
  };

  const setQtdManual = (itemId: number, qtd: number) =>
    setQtds(prev => ({ ...prev, [itemId]: Math.max(0, qtd) }));

  const totalItens = itensState.length;
  const totalOk = itensState.filter(i => (qtds[i.id] ?? 0) >= (i.quantidadeSolicitada ?? i.quantidade ?? 0)).length;

  return (
    <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4">
      <div className="bg-white dark:bg-gray-900 rounded-2xl shadow-2xl w-full max-w-3xl max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="p-5 border-b border-gray-100 dark:border-gray-800 flex items-center justify-between bg-orange-50 dark:bg-orange-900/10 rounded-t-2xl">
          <div className="flex items-center gap-3">
            <Barcode size={20} className="text-orange-600" />
            <div>
              <h2 className="font-bold text-gray-900 dark:text-white">Separação Manual — {titulo}</h2>
              <p className="text-xs text-gray-500 mt-0.5">{totalOk}/{totalItens} itens separados</p>
            </div>
          </div>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-300"><X size={20} /></button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {/* Alerta de bloqueio */}
          {bloqueado && erroAtual && (
            <div className="bg-red-50 dark:bg-red-900/20 border-2 border-red-400 dark:border-red-700 rounded-xl p-4 flex items-start gap-3">
              <XCircle size={20} className="text-red-500 shrink-0 mt-0.5" />
              <div className="flex-1">
                <p className="text-sm font-bold text-red-700 dark:text-red-400">⛔ ITEM BLOQUEADO — Produto não pertence a esta separação</p>
                <p className="text-xs text-red-600 dark:text-red-400 mt-1">{erroAtual}</p>
                <button onClick={() => { setBloqueado(false); setErroAtual(null); barcodeRef.current?.focus(); }}
                  className="mt-2 text-xs bg-red-100 hover:bg-red-200 dark:bg-red-900/30 dark:hover:bg-red-900/50 text-red-700 dark:text-red-400 px-3 py-1.5 rounded-lg font-medium">
                  Entendido — Continuar
                </button>
              </div>
            </div>
          )}

          {/* Leitor barcode */}
          <div className={`rounded-xl p-4 border-2 transition-colors ${bloqueado ? "bg-red-50 dark:bg-red-900/10 border-red-300 dark:border-red-800" : "bg-gray-50 dark:bg-gray-800 border-transparent"}`}>
            <p className="text-xs font-medium text-gray-600 dark:text-gray-400 mb-2 flex items-center gap-1">
              <Barcode size={13} /> Bipar código de barras / EAN ou digitar código do produto
              {bloqueado && <span className="ml-2 text-red-500 font-bold">— BIPAGEM BLOQUEADA — corrija o item</span>}
            </p>
            <div className="flex gap-2">
              <input
                ref={barcodeRef}
                value={barcodeInput}
                onChange={e => setBarcodeInput(e.target.value)}
                onKeyDown={e => { if (e.key === "Enter") handleBarcode(); }}
                placeholder={bipando ? "Aguardando..." : bloqueado ? "Corrija o item incorreto antes de continuar..." : "Bipar EAN / código do produto + Enter"}
                disabled={bipando}
                className={`flex-1 border rounded-lg px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 dark:bg-gray-900 dark:text-white transition-colors ${bipando ? "border-gray-300 bg-gray-50 dark:bg-gray-800 opacity-70" : bloqueado ? "border-red-400 bg-red-50 dark:bg-red-900/20 focus:ring-red-400" : "border-gray-200 dark:border-gray-700 bg-white focus:ring-orange-400"}`}
                autoFocus
              />
              <button onClick={handleBarcode} disabled={bipando}
                className={`text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors disabled:opacity-60 ${bloqueado ? "bg-red-500 hover:bg-red-600" : "bg-orange-500 hover:bg-orange-600"}`}>
                {bipando ? "..." : "Confirmar"}
              </button>
            </div>
          </div>

          {/* Barra de progresso */}
          <div className="bg-gray-50 dark:bg-gray-800 rounded-xl p-3">
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-xs font-medium text-gray-600 dark:text-gray-400">Progresso da Separação</span>
              <span className="text-xs font-bold text-orange-600">{totalOk}/{totalItens}</span>
            </div>
            <div className="h-2 bg-gray-200 dark:bg-gray-700 rounded-full overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-orange-400 to-green-500 rounded-full transition-all duration-300"
                style={{ width: `${totalItens > 0 ? (totalOk / totalItens) * 100 : 0}%` }}
              />
            </div>
          </div>

          {/* Tabela de itens */}
          <div className="rounded-xl overflow-hidden border border-gray-100 dark:border-gray-800">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-gray-500 dark:text-gray-400 bg-gray-50 dark:bg-gray-800">
                  <th className="px-4 py-2 font-medium">Código</th>
                  <th className="px-4 py-2 font-medium">Descrição</th>
                  <th className="px-4 py-2 font-medium text-right">Solicitado</th>
                  <th className="px-4 py-2 font-medium text-right">Bipado</th>
                  <th className="px-4 py-2 font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {itensState.map((item: any) => {
                  const solicitado = item.quantidadeSolicitada ?? item.quantidade ?? 0;
                  const qtd = qtds[item.id] ?? 0;
                  const ok = qtd >= solicitado && solicitado > 0;
                  const parcial = qtd > 0 && !ok;
                  const excedeu = solicitado > 0 && qtd > solicitado;
                  return (
                    <tr key={item.id} className={`border-t border-gray-50 dark:border-gray-800 ${ok ? "bg-green-50/40 dark:bg-green-900/5" : ""}`}>
                      <td className="px-4 py-2 font-mono text-xs">
                        {item.codigo}
                        {item.ean && item.ean !== "SEM GTIN" && item.ean !== "0" && (
                          <span className="block text-[10px] text-gray-400">EAN: {item.ean}</span>
                        )}
                      </td>
                      <td className="px-4 py-2 text-xs truncate max-w-[160px]">{item.descricao ?? "—"}</td>
                      <td className="px-4 py-2 text-right font-mono text-xs">{solicitado}</td>
                      <td className="px-4 py-2 text-right">
                        <input
                          type="number" step="1" min="0" value={qtd}
                          onChange={e => setQtdManual(item.id, Number(e.target.value))}
                          className={`w-20 text-right border rounded px-2 py-1 text-xs font-mono focus:outline-none focus:ring-1 focus:ring-orange-400 dark:bg-gray-800 dark:text-white ${
                            ok ? "border-green-400 bg-green-50 dark:bg-green-900/10" :
                            excedeu ? "border-red-400 bg-red-50 dark:bg-red-900/10" :
                            parcial ? "border-yellow-400 bg-yellow-50 dark:bg-yellow-900/10" :
                            "border-gray-200 dark:border-gray-700"}`}
                        />
                      </td>
                      <td className="px-4 py-2">
                        <span className={`text-[10px] font-medium px-2 py-0.5 rounded-full ${
                          ok ? "bg-green-100 text-green-700 dark:bg-green-900/20 dark:text-green-400" :
                          excedeu ? "bg-red-100 text-red-700 dark:bg-red-900/20 dark:text-red-400" :
                          parcial ? "bg-yellow-100 text-yellow-700" :
                          "bg-gray-100 text-gray-500"}`}>
                          {ok ? "✓ OK" : excedeu ? "⚠ Excedido" : parcial ? "Parcial" : "Pendente"}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Log de bipagens */}
          {log.length > 0 && (
            <div className="bg-gray-50 dark:bg-gray-800 rounded-xl p-3 max-h-32 overflow-y-auto">
              <p className="text-xs font-medium text-gray-500 mb-1">Log de leituras</p>
              {log.map((l, i) => (
                <p key={i} className={`text-[11px] font-mono ${l.ok ? "text-green-600" : l.qtd === 0 ? "text-red-500" : "text-yellow-600"}`}>
                  {l.ok ? "✓" : l.qtd === 0 ? "✗" : "~"} {l.msg}
                </p>
              ))}
            </div>
          )}
        </div>

        <div className="p-5 border-t border-gray-100 dark:border-gray-800 flex justify-between gap-3">
          <button onClick={onClose}
            className="flex items-center gap-2 px-4 py-2 text-sm text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/10 border border-red-200 dark:border-red-900/40 rounded-lg">
            <XCircle size={15} /> Cancelar Separação
          </button>
          <button
            onClick={() => confirmarMutation.mutate()}
            disabled={confirmarMutation.isPending}
            className="flex items-center gap-2 bg-orange-500 hover:bg-orange-600 text-white px-5 py-2 rounded-lg text-sm font-medium disabled:opacity-60">
            <CheckCircle size={16} />
            {confirmarMutation.isPending ? "Confirmando..." : "Confirmar Separação"}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Modal: Confirmar Separação (clássico) ────────────────────────────────────
function ModalConfirmarSeparacao({
  separacaoId, titulo, itensOriginais, userId, onClose, onConfirmado
}: {
  separacaoId: string; titulo: string; itensOriginais: any[];
  userId: string; onClose: () => void; onConfirmado: () => void;
}) {
  const qc = useQueryClient();
  const barcodeRef = useRef<HTMLInputElement>(null);
  const [barcodeInput, setBarcodeInput] = useState("");
  // Chave por item.id (numérico)
  const [itensConfirmados, setItensConfirmados] = useState<Record<number, number>>(
    Object.fromEntries(itensOriginais.map(i => [i.id, i.quantidadeSeparada ?? 0]))
  );
  const [itensState, setItensState] = useState<any[]>(itensOriginais);
  const [log, setLog] = useState<{ codigo: string; qtd: number; ok: boolean; msg: string }[]>([]);
  const [bipando, setBipando] = useState(false);

  useEffect(() => { barcodeRef.current?.focus(); }, []);

  const confirmarMutation = useMutation({
    mutationFn: async () => {
      const payload = itensState.map(item => ({
        codigo: item.codigo,
        quantidadeConfirmada: itensConfirmados[item.id] ?? 0,
      }));
      const res = await authFetch(`/api/separacoes/${separacaoId}/confirmar-manual`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ itensConfirmados: payload, userId }),
      });
      if (!res.ok) throw new Error("Erro ao confirmar");
      return res.json() as Promise<any>;
    },
    onSuccess: (data) => {
      if (data.concluida) toast.success("Separação concluída com sucesso!");
      else toast.info("Separação confirmada parcialmente.");
      onConfirmado(); // onConfirmado fecha o modal e invalida no pai
    },
    onError: () => toast.error("Erro ao confirmar separação"),
  });

  const handleBarcode = async () => {
    const codigo = barcodeInput.trim();
    if (!codigo || bipando) return;
    setBarcodeInput("");
    setBipando(true);

    try {
      const res = await authFetch(`/api/separacoes/${separacaoId}/bipar`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ codigo, quantidade: 1 }),
      });
      const data = await res.json() as any;

      if (!res.ok) {
        setLog(prev => [{ codigo, qtd: 0, ok: false, msg: data?.message ?? "Produto não encontrado nesta separação" }, ...prev]);
        toast.error(data?.message ?? `Produto '${codigo}' não está nesta separação`);
        return;
      }

      const itemAtualizado = data.item;
      const solicitado = itemAtualizado.quantidadeSolicitada ?? 0;
      const separado = itemAtualizado.quantidadeSeparada ?? 0;
      setItensConfirmados(prev => ({ ...prev, [itemAtualizado.id]: separado }));
      setItensState(prev => prev.map(i => i.id === itemAtualizado.id ? { ...i, ...itemAtualizado } : i));
      setLog(prev => [{ codigo: itemAtualizado.codigo, qtd: separado, ok: separado >= solicitado, msg: `${itemAtualizado.descricao ?? itemAtualizado.codigo} → ${separado}/${solicitado}` }, ...prev]);

      if (data.todosConcluidos) toast.success("🎉 Todos os itens separados!");
    } catch {
      toast.error("Erro de comunicação com o servidor");
    } finally {
      setBipando(false);
      barcodeRef.current?.focus();
    }
  };

  const setQtdManual = (itemId: number, qtd: number) =>
    setItensConfirmados(prev => ({ ...prev, [itemId]: qtd }));

  return (
    <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4">
      <div className="bg-white dark:bg-gray-900 rounded-2xl shadow-2xl w-full max-w-3xl max-h-[92vh] flex flex-col">
        <div className="p-5 border-b border-gray-100 dark:border-gray-800 flex items-center justify-between bg-orange-50 dark:bg-orange-900/10 rounded-t-2xl">
          <div className="flex items-center gap-3">
            <Barcode size={20} className="text-orange-600" />
            <h2 className="font-bold text-gray-900 dark:text-white">Confirmar Separação — {titulo}</h2>
          </div>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-300"><X size={20} /></button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          <div className="bg-gray-50 dark:bg-gray-800 rounded-xl p-4">
            <p className="text-xs font-medium text-gray-600 dark:text-gray-400 mb-2 flex items-center gap-1">
              <Barcode size={13} /> Bipar código de barras / EAN ou digitar código do produto
            </p>
            <div className="flex gap-2">
              <input
                ref={barcodeRef}
                value={barcodeInput}
                onChange={e => setBarcodeInput(e.target.value)}
                onKeyDown={e => { if (e.key === "Enter") handleBarcode(); }}
                placeholder={bipando ? "Aguardando..." : "Bipar EAN / código do produto + Enter"}
                disabled={bipando}
                className="flex-1 border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-sm font-mono bg-white dark:bg-gray-900 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-400 disabled:opacity-60"
                autoFocus
              />
              <button onClick={handleBarcode} disabled={bipando}
                className="bg-orange-500 hover:bg-orange-600 text-white px-4 py-2 rounded-lg text-sm font-medium disabled:opacity-60">
                {bipando ? "..." : "Confirmar"}
              </button>
            </div>
          </div>

          <div className="rounded-xl overflow-hidden border border-gray-100 dark:border-gray-800">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-gray-500 dark:text-gray-400 bg-gray-50 dark:bg-gray-800">
                  <th className="px-4 py-2 font-medium">Código</th>
                  <th className="px-4 py-2 font-medium">Descrição</th>
                  <th className="px-4 py-2 font-medium text-right">Solicitado</th>
                  <th className="px-4 py-2 font-medium text-right">Confirmado</th>
                  <th className="px-4 py-2 font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {itensState.map((item: any) => {
                  const qtd = itensConfirmados[item.id] ?? 0;
                  const solicitado = item.quantidadeSolicitada ?? 0;
                  const ok = qtd >= solicitado && solicitado > 0;
                  const parcial = qtd > 0 && !ok;
                  return (
                    <tr key={item.id} className={`border-t border-gray-50 dark:border-gray-800 ${ok ? "bg-green-50/40 dark:bg-green-900/5" : ""}`}>
                      <td className="px-4 py-2 font-mono text-xs">
                        {item.codigo}
                        {item.ean && item.ean !== "SEM GTIN" && item.ean !== "0" && (
                          <span className="block text-[10px] text-gray-400">EAN: {item.ean}</span>
                        )}
                      </td>
                      <td className="px-4 py-2 text-xs truncate max-w-[160px]">{item.descricao ?? "—"}</td>
                      <td className="px-4 py-2 text-right font-mono text-xs">{solicitado}</td>
                      <td className="px-4 py-2 text-right">
                        <input
                          type="number" step="1" min="0" value={qtd}
                          onChange={e => setQtdManual(item.id, Number(e.target.value))}
                          className={`w-20 text-right border rounded px-2 py-1 text-xs font-mono focus:outline-none focus:ring-1 focus:ring-orange-400 dark:bg-gray-800 dark:text-white ${ok ? "border-green-400 bg-green-50 dark:bg-green-900/10" : parcial ? "border-yellow-400 bg-yellow-50 dark:bg-yellow-900/10" : "border-gray-200 dark:border-gray-700"}`}
                        />
                      </td>
                      <td className="px-4 py-2">
                        <span className={`text-[10px] font-medium px-2 py-0.5 rounded-full ${ok ? "bg-green-100 text-green-700 dark:bg-green-900/20 dark:text-green-400" : parcial ? "bg-yellow-100 text-yellow-700" : "bg-gray-100 text-gray-500"}`}>
                          {ok ? "✓ OK" : parcial ? "Parcial" : "Pendente"}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {log.length > 0 && (
            <div className="bg-gray-50 dark:bg-gray-800 rounded-xl p-3 max-h-32 overflow-y-auto">
              <p className="text-xs font-medium text-gray-500 mb-1">Log de leituras</p>
              {log.map((l, i) => (
                <p key={i} className={`text-[11px] font-mono ${l.ok ? "text-green-600" : l.qtd === 0 ? "text-red-500" : "text-yellow-600"}`}>
                  {l.ok ? "✓" : l.qtd === 0 ? "✗" : "~"} {l.msg}
                </p>
              ))}
            </div>
          )}
        </div>

        <div className="p-5 border-t border-gray-100 dark:border-gray-800 flex justify-end gap-3">
          <button onClick={onClose} className="px-4 py-2 text-sm text-gray-600 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200">
            Cancelar
          </button>
          <button
            onClick={() => confirmarMutation.mutate()}
            disabled={confirmarMutation.isPending}
            className="flex items-center gap-2 bg-orange-500 hover:bg-orange-600 text-white px-5 py-2 rounded-lg text-sm font-medium disabled:opacity-60">
            <CheckCircle size={16} />
            {confirmarMutation.isPending ? "Confirmando..." : "Confirmar Separação"}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Etiqueta Preview Component ───────────────────────────────────────────────
// ─── Error Boundary — evita tela preta em erros de render de modais ──────────
class ModalErrorBoundary extends Component<
  { children: React.ReactNode; onReset: () => void },
  { hasError: boolean }
> {
  constructor(props: any) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError() { return { hasError: true }; }
  componentDidCatch(err: any) { console.error("[ModalErrorBoundary]", err); }
  render() {
    if (this.state.hasError) {
      return (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-gray-900 rounded-2xl shadow-2xl p-8 max-w-sm w-full text-center">
            <XCircle size={40} className="mx-auto text-red-500 mb-3" />
            <p className="font-bold text-gray-900 dark:text-white mb-1">Algo deu errado</p>
            <p className="text-sm text-gray-500 mb-4">Erro ao exibir este painel. Os dados foram salvos.</p>
            <button
              onClick={() => { this.setState({ hasError: false }); this.props.onReset(); }}
              className="px-5 py-2 bg-orange-500 hover:bg-orange-600 text-white rounded-lg text-sm font-medium">
              Fechar
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function EtiquetaPreview({
  titulo, volumeIdx, totalVolumes, emissora, destinatario, transportadora, nfeNumero
}: {
  titulo: string; volumeIdx: number; totalVolumes: number;
  emissora?: { nome: string; cnpj?: string };
  destinatario?: {
    nome: string; cnpj?: string;
    logradouro?: string; numero?: string; bairro?: string;
    municipio?: string; uf?: string; cep?: string;
  };
  transportadora?: { nome: string; cnpj?: string };
  nfeNumero?: string;
}) {
  const enderecoDestinatario = [
    destinatario?.logradouro,
    destinatario?.numero ? `Nº ${destinatario.numero}` : null,
    destinatario?.bairro,
  ].filter(Boolean).join(", ");
  const cidadeEstado = [destinatario?.municipio, destinatario?.uf].filter(Boolean).join(" - ");

  return (
    <div style={{
      width: "100%", maxWidth: "380px", border: "2px solid #1a1a1a", borderRadius: "8px",
      padding: "14px 16px", fontFamily: "Arial, sans-serif", background: "#fff",
      boxShadow: "0 2px 8px rgba(0,0,0,0.15)"
    }}>
      {/* Header: Emissora */}
      <div style={{ borderBottom: "1px solid #ddd", paddingBottom: "8px", marginBottom: "8px" }}>
        <div style={{ fontSize: "8pt", color: "#888", textTransform: "uppercase", letterSpacing: "0.5px" }}>Remetente / Emissora</div>
        <div style={{ fontSize: "11pt", fontWeight: "bold", color: "#1a1a1a" }}>{emissora?.nome ?? "—"}</div>
        {emissora?.cnpj && <div style={{ fontSize: "8pt", color: "#555" }}>CNPJ: {emissora.cnpj}</div>}
      </div>

      {/* Destinatário */}
      <div style={{ marginBottom: "8px" }}>
        <div style={{ fontSize: "8pt", color: "#888", textTransform: "uppercase", letterSpacing: "0.5px" }}>Destinatário</div>
        <div style={{ fontSize: "12pt", fontWeight: "bold", color: "#1a1a1a", marginTop: "2px" }}>{destinatario?.nome ?? "—"}</div>
        {destinatario?.cnpj && <div style={{ fontSize: "8pt", color: "#555" }}>CNPJ: {destinatario.cnpj}</div>}
        {enderecoDestinatario && <div style={{ fontSize: "8pt", color: "#444", marginTop: "2px" }}>{enderecoDestinatario}</div>}
        {cidadeEstado && <div style={{ fontSize: "8pt", color: "#444" }}>{cidadeEstado}</div>}
        {destinatario?.cep && <div style={{ fontSize: "8pt", color: "#555" }}>CEP: {destinatario.cep}</div>}
      </div>

      {/* Transportadora */}
      {transportadora?.nome && (
        <div style={{ borderTop: "1px dashed #ddd", paddingTop: "6px", marginBottom: "8px" }}>
          <div style={{ fontSize: "7pt", color: "#888", textTransform: "uppercase", letterSpacing: "0.5px" }}>Transportadora</div>
          <div style={{ fontSize: "9pt", color: "#333" }}>{transportadora.nome}</div>
          {transportadora.cnpj && <div style={{ fontSize: "7pt", color: "#666" }}>CNPJ: {transportadora.cnpj}</div>}
        </div>
      )}

      {/* Footer: NF + Volume */}
      <div style={{ borderTop: "1px solid #ddd", paddingTop: "8px", display: "flex", justifyContent: "space-between", alignItems: "flex-end" }}>
        <div>
          {nfeNumero && <div style={{ fontSize: "8pt", color: "#666" }}>NF: <strong>{nfeNumero}</strong></div>}
          <div style={{ fontSize: "8pt", color: "#666" }}>{titulo}</div>
          <div style={{ fontSize: "7pt", color: "#aaa", marginTop: "2px" }}>NT-TEF • {new Date().toLocaleDateString("pt-BR")}</div>
        </div>
        <div style={{ textAlign: "right" }}>
          <div style={{ fontSize: "7pt", color: "#888", marginBottom: "2px" }}>Volume</div>
          <div style={{ fontSize: "26pt", fontWeight: "900", lineHeight: "1", color: "#1a1a1a" }}>
            {volumeIdx}<span style={{ fontSize: "14pt", fontWeight: "400", color: "#555" }}>/{totalVolumes}</span>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Modal: Checkout + Etiquetas Destinatário ─────────────────────────────────
function ModalCheckout({
  separacaoId, titulo, userId, nfeInfo, onClose, onDone,
  jaFinalizada, totalVolumesInicial,
}: {
  separacaoId: string; titulo: string; userId: string;
  jaFinalizada?: boolean;
  totalVolumesInicial?: number;
  nfeInfo?: {
    numero?: string;
    emissora?: { nome: string; cnpj?: string };
    destinatario?: {
      nome: string; cnpj?: string;
      logradouro?: string; numero?: string; bairro?: string;
      municipio?: string; uf?: string; cep?: string;
    };
    transportadora?: { nome: string; cnpj?: string };
  };
  onClose: () => void; onDone: () => void;
}) {
  const [step, setStep] = useState<"modo" | "etiquetas">(jaFinalizada ? "etiquetas" : "modo");
  const [totalVolumes, setTotalVolumes] = useState(totalVolumesInicial ?? 1);
  const [modo, setModo] = useState<"manual" | "coletorRF">("manual");
  const [previewVolume, setPreviewVolume] = useState(1);

  const checkoutMutation = useMutation({
    mutationFn: async () => {
      const res = await authFetch(`/api/separacoes/${separacaoId}/checkout`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId, modo, totalVolumes }),
      });
      if (res.status === 409) {
        // Já finalizada — ir para etiquetas
        return { alreadyDone: true };
      }
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({})) as any;
        throw new Error(errBody?.message ?? "Erro no checkout");
      }
      return res.json();
    },
    onSuccess: (data: any) => {
      // NÃO invalida queries aqui — o re-render do pai desmonta o modal e perde totalVolumes
      // A invalidação ocorre APENAS no onDone (botão Fechar), depois que o modal fecha
      if (data?.alreadyDone) {
        toast.info("Separação já finalizada. Exibindo etiquetas.");
      } else {
        toast.success(`Checkout concluído! ${totalVolumes} volume(s) gerado(s).`);
      }
      setStep("etiquetas");
    },
    onError: (err: any) => toast.error(`Erro ao realizar checkout: ${err?.message ?? "tente novamente"}`),
  });

  const imprimirEtiquetas = () => {
    const w = window.open("", "_blank", "width=480,height=700");
    if (!w) { toast.error("Popup bloqueado. Permita popups."); return; }

    const dest = nfeInfo?.destinatario;
    const emit = nfeInfo?.emissora;
    const transp = nfeInfo?.transportadora;
    const enderecoDestinatario = [
      dest?.logradouro,
      dest?.numero ? `Nº ${dest.numero}` : null,
      dest?.bairro,
    ].filter(Boolean).join(", ");
    const cidadeEstado = [dest?.municipio, dest?.uf].filter(Boolean).join(" - ");

    const etiquetasHtml = Array.from({ length: totalVolumes }, (_, idx) => `
      <div style="width:100mm;min-height:75mm;border:2px solid #1a1a1a;border-radius:6px;padding:8mm;margin-bottom:8mm;font-family:Arial,sans-serif;page-break-inside:avoid;">
        <!-- REMETENTE / EMISSORA -->
        <div style="border-bottom:1px solid #ddd;padding-bottom:4mm;margin-bottom:4mm;">
          <div style="font-size:7pt;color:#888;text-transform:uppercase;letter-spacing:0.5px;">Remetente / Emissora</div>
          <div style="font-size:10pt;font-weight:bold;color:#1a1a1a;margin-top:1mm;">${emit?.nome ?? "—"}</div>
          ${emit?.cnpj ? `<div style="font-size:7pt;color:#555;">CNPJ: ${emit.cnpj}</div>` : ""}
        </div>

        <!-- DESTINATÁRIO -->
        <div style="margin-bottom:4mm;">
          <div style="font-size:7pt;color:#888;text-transform:uppercase;letter-spacing:0.5px;">Destinatário</div>
          <div style="font-size:12pt;font-weight:bold;color:#1a1a1a;margin-top:1mm;">${dest?.nome ?? "—"}</div>
          ${dest?.cnpj ? `<div style="font-size:7pt;color:#555;">CNPJ: ${dest.cnpj}</div>` : ""}
          ${enderecoDestinatario ? `<div style="font-size:8pt;color:#444;margin-top:1mm;">${enderecoDestinatario}</div>` : ""}
          ${cidadeEstado ? `<div style="font-size:8pt;color:#444;">${cidadeEstado}</div>` : ""}
          ${dest?.cep ? `<div style="font-size:7pt;color:#555;">CEP: ${dest.cep}</div>` : ""}
        </div>

        <!-- TRANSPORTADORA -->
        ${transp?.nome ? `
        <div style="border-top:1px dashed #ddd;padding-top:3mm;margin-bottom:3mm;">
          <div style="font-size:6pt;color:#888;text-transform:uppercase;letter-spacing:0.5px;">Transportadora</div>
          <div style="font-size:9pt;color:#333;">${transp.nome}</div>
          ${transp.cnpj ? `<div style="font-size:6pt;color:#666;">CNPJ: ${transp.cnpj}</div>` : ""}
        </div>` : ""}

        <!-- FOOTER: NF + VOLUME -->
        <div style="border-top:1px solid #ddd;padding-top:4mm;display:flex;justify-content:space-between;align-items:flex-end;">
          <div>
            ${nfeInfo?.numero ? `<div style="font-size:8pt;color:#666;">NF: <strong>${nfeInfo.numero}</strong></div>` : ""}
            <div style="font-size:8pt;color:#666;">${titulo}</div>
            <div style="font-size:6pt;color:#aaa;margin-top:1mm;">NT-TEF • ${new Date().toLocaleDateString("pt-BR")}</div>
          </div>
          <div style="text-align:right;">
            <div style="font-size:6pt;color:#888;margin-bottom:1mm;">Volume</div>
            <div style="font-size:26pt;font-weight:900;line-height:1;color:#1a1a1a;">${idx + 1}<span style="font-size:14pt;font-weight:400;color:#555;">/${totalVolumes}</span></div>
          </div>
        </div>
      </div>
    `).join("");

    w.document.write(`<!DOCTYPE html><html><head><title>Etiquetas — ${titulo}</title>
    <style>@media print{body{margin:0;}@page{size:A4;margin:10mm;}}</style></head><body>
    <div style="display:flex;flex-direction:column;align-items:center;">
    ${etiquetasHtml}
    </div></body></html>`);
    w.document.close();
    w.focus();
    setTimeout(() => { w.print(); }, 400);
  };

  const dest = nfeInfo?.destinatario;

  return (
    <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4">
      <div className="bg-white dark:bg-gray-900 rounded-2xl shadow-2xl w-full max-w-lg max-h-[92vh] overflow-y-auto">
        {step === "modo" ? (
          <>
            <div className="p-5 border-b border-gray-100 dark:border-gray-800 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <Truck size={20} className="text-gray-600 dark:text-gray-400" />
                <h2 className="font-bold text-gray-900 dark:text-white">Checkout — {titulo}</h2>
              </div>
              <button onClick={onClose} className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-300"><X size={20} /></button>
            </div>

            <div className="p-5 space-y-5">
              {/* Modo de checkout */}
              <div>
                <p className="text-xs font-medium text-gray-600 dark:text-gray-400 mb-2">Modo de saída</p>
                <div className="grid grid-cols-2 gap-3">
                  <button onClick={() => setModo("manual")}
                    className={`p-4 rounded-xl border-2 text-left transition-all ${modo === "manual" ? "border-orange-400 bg-orange-50 dark:bg-orange-900/10" : "border-gray-200 dark:border-gray-700 hover:border-gray-300"}`}>
                    <CheckCircle size={20} className={modo === "manual" ? "text-orange-500" : "text-gray-400"} />
                    <p className={`text-sm font-semibold mt-2 ${modo === "manual" ? "text-orange-700 dark:text-orange-400" : "text-gray-700 dark:text-gray-300"}`}>Checkout Manual</p>
                    <p className="text-xs text-gray-400 mt-0.5">Confirmar saída diretamente</p>
                  </button>
                  <button onClick={() => setModo("coletorRF")}
                    className={`p-4 rounded-xl border-2 text-left transition-all ${modo === "coletorRF" ? "border-purple-400 bg-purple-50 dark:bg-purple-900/10" : "border-gray-200 dark:border-gray-700 hover:border-gray-300"}`}>
                    <WifiHigh size={20} className={modo === "coletorRF" ? "text-purple-500" : "text-gray-400"} />
                    <p className={`text-sm font-semibold mt-2 ${modo === "coletorRF" ? "text-purple-700 dark:text-purple-400" : "text-gray-700 dark:text-gray-300"}`}>Coletor RF</p>
                    <p className="text-xs text-gray-400 mt-0.5">Enviar para coletor sem fio</p>
                  </button>
                </div>
              </div>

              {/* Total de volumes */}
              <div>
                <p className="text-xs font-medium text-gray-600 dark:text-gray-400 mb-2">
                  Total de Volumes <span className="text-gray-400">(para etiquetas de destinatário)</span>
                </p>
                <div className="flex items-center gap-3">
                  <button onClick={() => setTotalVolumes(v => Math.max(1, v - 1))}
                    className="w-9 h-9 rounded-lg border border-gray-200 dark:border-gray-700 flex items-center justify-center text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-800 text-lg font-bold">−</button>
                  <input type="number" min="1" max="999" value={totalVolumes}
                    onChange={e => setTotalVolumes(Math.max(1, Number(e.target.value)))}
                    className="w-20 text-center text-xl font-bold border-2 border-orange-200 rounded-xl px-2 py-2 bg-orange-50 dark:bg-orange-900/10 dark:border-orange-900/40 text-orange-700 dark:text-orange-400 focus:outline-none focus:ring-2 focus:ring-orange-400" />
                  <button onClick={() => setTotalVolumes(v => v + 1)}
                    className="w-9 h-9 rounded-lg border border-gray-200 dark:border-gray-700 flex items-center justify-center text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-800 text-lg font-bold">+</button>
                  <span className="text-xs text-gray-400">volume(s)</span>
                </div>
              </div>

              {/* Destinatário */}
              {dest?.nome && (
                <div className="bg-gray-50 dark:bg-gray-800 rounded-xl p-3">
                  <p className="text-xs font-medium text-gray-500 flex items-center gap-1 mb-1"><Buildings size={12} /> Destinatário nas etiquetas</p>
                  <p className="text-sm font-semibold text-gray-900 dark:text-white">{dest.nome}</p>
                  {dest.cnpj && <p className="text-xs text-gray-500">CNPJ: {dest.cnpj}</p>}
                  {dest.logradouro && (
                    <p className="text-xs text-gray-400 mt-0.5">
                      {[dest.logradouro, dest.numero ? `Nº ${dest.numero}` : null, dest.bairro].filter(Boolean).join(", ")}
                    </p>
                  )}
                  {(dest.municipio || dest.uf) && (
                    <p className="text-xs text-gray-400">{[dest.municipio, dest.uf].filter(Boolean).join(" - ")}</p>
                  )}
                  {dest.cep && <p className="text-xs text-gray-400">CEP: {dest.cep}</p>}
                </div>
              )}

              {/* Emissora/Transportadora (se disponível) */}
              {(nfeInfo?.emissora?.nome || nfeInfo?.transportadora?.nome) && (
                <div className="bg-gray-50 dark:bg-gray-800 rounded-xl p-3 space-y-2">
                  {nfeInfo?.emissora?.nome && (
                    <div>
                      <p className="text-xs font-medium text-gray-500 flex items-center gap-1"><Buildings size={12} /> Emissora (Remetente)</p>
                      <p className="text-sm text-gray-700 dark:text-gray-300">{nfeInfo.emissora.nome}</p>
                      {nfeInfo.emissora.cnpj && <p className="text-xs text-gray-400">CNPJ: {nfeInfo.emissora.cnpj}</p>}
                    </div>
                  )}
                  {nfeInfo?.transportadora?.nome && (
                    <div className={nfeInfo?.emissora?.nome ? "border-t border-gray-200 dark:border-gray-700 pt-2" : ""}>
                      <p className="text-xs font-medium text-gray-500 flex items-center gap-1"><Truck size={12} /> Transportadora</p>
                      <p className="text-sm text-gray-700 dark:text-gray-300">{nfeInfo.transportadora.nome}</p>
                      {nfeInfo.transportadora.cnpj && <p className="text-xs text-gray-400">CNPJ: {nfeInfo.transportadora.cnpj}</p>}
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="p-5 border-t border-gray-100 dark:border-gray-800 flex justify-end gap-3">
              <button onClick={onClose} className="px-4 py-2 text-sm text-gray-600 dark:text-gray-400 hover:text-gray-800">Cancelar</button>
              <button
                onClick={() => checkoutMutation.mutate()}
                disabled={checkoutMutation.isPending}
                className={`flex items-center gap-2 text-white px-5 py-2 rounded-lg text-sm font-medium disabled:opacity-60 ${modo === "coletorRF" ? "bg-purple-600 hover:bg-purple-700" : "bg-orange-500 hover:bg-orange-600"}`}>
                <Truck size={15} />
                {checkoutMutation.isPending ? "Processando..." : `Realizar Checkout`}
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="p-5 border-b border-gray-100 dark:border-gray-800 flex items-center justify-between bg-green-50 dark:bg-green-900/10 rounded-t-2xl">
              <div className="flex items-center gap-3">
                <CheckCircle size={20} className="text-green-600" />
                <h2 className="font-bold text-gray-900 dark:text-white">Checkout Concluído!</h2>
              </div>
            </div>

            <div className="p-5 space-y-5">
              <div className="text-center">
                <CheckCircle size={48} className="mx-auto text-green-500 mb-2" />
                <p className="text-base font-bold text-gray-900 dark:text-white">Separação finalizada</p>
                <p className="text-sm text-gray-500">{totalVolumes} volume(s) prontos para etiquetagem</p>
              </div>

              {/* Preview de etiqueta */}
              <div className="bg-gray-50 dark:bg-gray-800 rounded-xl p-4">
                <div className="flex items-center justify-between mb-3">
                  <p className="text-xs font-medium text-gray-600 dark:text-gray-400 flex items-center gap-1.5">
                    <Eye size={13} /> Prévia da Etiqueta
                  </p>
                  {totalVolumes > 1 && (
                    <div className="flex items-center gap-2">
                      <button onClick={() => setPreviewVolume(v => Math.max(1, v - 1))}
                        className="w-6 h-6 rounded border border-gray-200 dark:border-gray-700 flex items-center justify-center text-xs text-gray-500 hover:bg-white dark:hover:bg-gray-700">‹</button>
                      <span className="text-xs text-gray-500">{previewVolume}/{totalVolumes}</span>
                      <button onClick={() => setPreviewVolume(v => Math.min(totalVolumes, v + 1))}
                        className="w-6 h-6 rounded border border-gray-200 dark:border-gray-700 flex items-center justify-center text-xs text-gray-500 hover:bg-white dark:hover:bg-gray-700">›</button>
                    </div>
                  )}
                </div>
                <div className="flex justify-center">
                  <EtiquetaPreview
                    titulo={titulo}
                    volumeIdx={previewVolume}
                    totalVolumes={totalVolumes}
                    emissora={nfeInfo?.emissora}
                    destinatario={nfeInfo?.destinatario}
                    transportadora={nfeInfo?.transportadora}
                    nfeNumero={nfeInfo?.numero}
                  />
                </div>
              </div>

              <div className="flex justify-center gap-3">
                <button onClick={imprimirEtiquetas}
                  className="flex items-center gap-2 bg-orange-500 hover:bg-orange-600 text-white px-5 py-2.5 rounded-xl text-sm font-medium">
                  <Printer size={16} />
                  Imprimir {totalVolumes} Etiqueta(s)
                </button>
                <button onClick={onDone}
                  className="px-5 py-2.5 text-sm text-gray-600 dark:text-gray-400 hover:text-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl">
                  Fechar
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

// ─── Alerta CFOP desconhecido com botão para tela de cadastro ─────────────────
function AlertaCfopDesconhecido({ cfop, onClose }: { cfop: string; onClose: () => void }) {
  const [, setLocation] = useLocation();
  return (
    <div className="mb-3 p-3 rounded-xl bg-red-50 dark:bg-red-900/10 border border-red-200 dark:border-red-800">
      <div className="flex items-start gap-2">
        <Warning size={14} className="text-red-600 dark:text-red-400 flex-shrink-0 mt-0.5" />
        <div className="flex-1 min-w-0">
          <p className="text-[11px] text-red-700 dark:text-red-300 font-semibold">
            CFOP <span className="font-mono bg-red-100 dark:bg-red-900/30 px-1 py-0.5 rounded">{cfop}</span> não está cadastrado
          </p>
          <p className="text-[10px] text-red-500 dark:text-red-400 mt-0.5 leading-relaxed">
            Este CFOP precisa ser cadastrado na tabela de classificação antes de importar a NF-e.
          </p>
          <div className="flex items-center gap-2 mt-2">
            <button
              onClick={() => { onClose(); setLocation("/cfops-classificacao"); }}
              className="flex items-center gap-1 text-[10px] font-semibold bg-red-600 hover:bg-red-700 text-white px-2.5 py-1.5 rounded-lg transition-colors"
            >
              <Plus size={10} weight="bold" />
              Cadastrar CFOP {cfop}
            </button>
            <button
              onClick={onClose}
              className="text-[10px] text-red-400 hover:text-red-600 underline transition-colors"
            >
              Fechar
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Modal Reimpressão de Etiqueta ────────────────────────────────────────────
function ModalReimpressaoEtiqueta({
  separacaoId, titulo, nfeInfo, totalVolumesOriginal, userId, onClose, onDone,
}: {
  separacaoId: string; titulo: string; nfeInfo?: any; totalVolumesOriginal: number;
  userId: string; onClose: () => void; onDone: () => void;
}) {
  const [totalVolumes, setTotalVolumes] = useState(totalVolumesOriginal || 1);
  const [registrando, setRegistrando] = useState(false);

  const imprimirERegistrar = async () => {
    setRegistrando(true);
    try {
      // Registrar no backend
      const res = await authFetch(`/api/separacoes/${separacaoId}/reimprimir-etiqueta`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId, totalVolumes }),
      });
      const data = await res.json().catch(() => ({})) as any;
      if (!res.ok) { toast.error(data?.message ?? "Erro ao registrar reimpressão"); setRegistrando(false); return; }

      // Imprimir etiquetas
      const dest = nfeInfo?.destinatario;
      const emit = nfeInfo?.emissora;
      const transp = nfeInfo?.transportadora;
      const enderecoDestinatario = [dest?.logradouro, dest?.numero ? `Nº ${dest.numero}` : null, dest?.bairro].filter(Boolean).join(", ");
      const cidadeEstado = [dest?.municipio, dest?.uf].filter(Boolean).join(" - ");

      const etiquetasHtml = Array.from({ length: totalVolumes }, (_, idx) => `
        <div style="width:100mm;min-height:75mm;border:2px solid #1a1a1a;border-radius:6px;padding:8mm;margin-bottom:8mm;font-family:Arial,sans-serif;page-break-inside:avoid;">
          <div style="border-bottom:1px solid #ddd;padding-bottom:4mm;margin-bottom:4mm;">
            <div style="font-size:7pt;color:#888;text-transform:uppercase;letter-spacing:0.5px;">Remetente / Emissora</div>
            <div style="font-size:10pt;font-weight:bold;color:#1a1a1a;margin-top:1mm;">${emit?.nome ?? "—"}</div>
            ${emit?.cnpj ? `<div style="font-size:7pt;color:#555;">CNPJ: ${emit.cnpj}</div>` : ""}
          </div>
          <div style="margin-bottom:4mm;">
            <div style="font-size:7pt;color:#888;text-transform:uppercase;letter-spacing:0.5px;">Destinatário</div>
            <div style="font-size:12pt;font-weight:bold;color:#1a1a1a;margin-top:1mm;">${dest?.nome ?? "—"}</div>
            ${dest?.cnpj ? `<div style="font-size:7pt;color:#555;">CNPJ: ${dest.cnpj}</div>` : ""}
            ${enderecoDestinatario ? `<div style="font-size:8pt;color:#444;margin-top:1mm;">${enderecoDestinatario}</div>` : ""}
            ${cidadeEstado ? `<div style="font-size:8pt;color:#444;">${cidadeEstado}</div>` : ""}
            ${dest?.cep ? `<div style="font-size:7pt;color:#555;">CEP: ${dest.cep}</div>` : ""}
          </div>
          ${transp?.nome ? `<div style="border-top:1px dashed #ddd;padding-top:3mm;margin-bottom:3mm;"><div style="font-size:6pt;color:#888;text-transform:uppercase;">Transportadora</div><div style="font-size:9pt;color:#333;">${transp.nome}</div></div>` : ""}
          <div style="border-top:1px solid #ddd;padding-top:4mm;display:flex;justify-content:space-between;align-items:flex-end;">
            <div>
              ${nfeInfo?.numero ? `<div style="font-size:8pt;color:#666;">NF: <strong>${nfeInfo.numero}</strong></div>` : ""}
              <div style="font-size:8pt;color:#666;">${titulo}</div>
              <div style="font-size:7pt;color:#e67e00;margin-top:1mm;font-weight:bold;">⟳ REIMPRESSÃO • NT-TEF • ${new Date().toLocaleDateString("pt-BR")}</div>
            </div>
            <div style="text-align:right;">
              <div style="font-size:6pt;color:#888;margin-bottom:1mm;">Volume</div>
              <div style="font-size:26pt;font-weight:900;line-height:1;color:#1a1a1a;">${idx + 1}<span style="font-size:14pt;font-weight:400;color:#555;">/${totalVolumes}</span></div>
            </div>
          </div>
        </div>
      `).join("");

      const w = window.open("", "_blank", "width=480,height=700");
      if (w) {
        w.document.write(`<!DOCTYPE html><html><head><title>Etiquetas (Reimpressão) — ${titulo}</title>
          <style>@media print{body{margin:0;}@page{size:A4;margin:10mm;}}</style></head><body>
          <div style="display:flex;flex-direction:column;align-items:center;">${etiquetasHtml}</div></body></html>`);
        w.document.close(); w.focus();
        setTimeout(() => { w.print(); }, 400);
      } else {
        toast.error("Popup bloqueado. Permita popups para imprimir.");
      }

      toast.success(`Reimpressão registrada! ${totalVolumes} volume(s) gerado(s). Total: ${data.totalReimpressoes}x`);
      onDone();
    } catch (e: any) {
      toast.error("Erro: " + (e?.message ?? String(e)));
    } finally {
      setRegistrando(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4">
      <div className="bg-white dark:bg-gray-900 rounded-2xl shadow-2xl w-full max-w-md">
        <div className="p-5 border-b border-gray-100 dark:border-gray-800 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <ArrowsCounterClockwise size={20} className="text-orange-500" />
            <div>
              <h2 className="font-bold text-gray-900 dark:text-white text-sm">Gerar Etiqueta</h2>
              <p className="text-xs text-gray-500 mt-0.5">{titulo}</p>
            </div>
          </div>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-300"><X size={20} /></button>
        </div>

        <div className="p-5 space-y-4">
          {/* Info destinatário */}
          {nfeInfo?.destinatario?.nome && (
            <div className="bg-gray-50 dark:bg-gray-800 rounded-xl p-3">
              <p className="text-xs font-medium text-gray-500 flex items-center gap-1 mb-1"><Buildings size={12} /> Destinatário</p>
              <p className="text-sm font-semibold text-gray-900 dark:text-white">{nfeInfo.destinatario.nome}</p>
              {nfeInfo.destinatario.municipio && (
                <p className="text-xs text-gray-500">{nfeInfo.destinatario.municipio}{nfeInfo.destinatario.uf ? `/${nfeInfo.destinatario.uf}` : ""}</p>
              )}
            </div>
          )}

          {/* Quantidade de volumes */}
          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
              Quantidade de Volumes
              <span className="ml-2 text-xs text-gray-400 font-normal">(original: {totalVolumesOriginal})</span>
            </label>
            <input
              type="number" min={1} max={999} value={totalVolumes}
              onChange={e => setTotalVolumes(Math.max(1, Number(e.target.value)))}
              className="w-full border border-gray-200 dark:border-gray-700 rounded-xl px-4 py-3 text-lg font-bold text-center bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-400"
            />
            <p className="text-xs text-gray-400 text-center mt-1">Pode ser igual ou diferente da quantidade original</p>
          </div>

          <div className="bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 rounded-xl p-3 flex items-start gap-2">
            <ArrowsCounterClockwise size={14} className="text-amber-600 shrink-0 mt-0.5" />
            <p className="text-xs text-amber-700 dark:text-amber-400">
              Esta reimpressão será registrada no histórico da separação com data, hora e usuário atual.
            </p>
          </div>
        </div>

        <div className="p-5 border-t border-gray-100 dark:border-gray-800 flex gap-3">
          <button onClick={onClose}
            className="flex-1 border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-800 text-sm font-medium py-2.5 rounded-xl transition-colors">
            Cancelar
          </button>
          <button onClick={imprimirERegistrar} disabled={registrando}
            className="flex-1 flex items-center justify-center gap-2 bg-orange-500 hover:bg-orange-600 text-white text-sm font-bold py-2.5 rounded-xl transition-colors disabled:opacity-60">
            {registrando ? (
              <><span className="animate-spin">⟳</span> Registrando...</>
            ) : (
              <><Tag size={15} weight="fill" /> Gerar e Imprimir</>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────
export function NfePage() {
  const { depositanteId } = useDepositante();
  const { data: session } = authClient.useSession();
  const qc = useQueryClient();
  const userId = session?.user?.id ?? "";

  // Tabs
  const [activeTab, setActiveTab] = useState<ActiveTab>("nfes");

  // NF-e state
  const [importMode, setImportMode] = useState<ImportMode>("xml");
  const [chave, setChave] = useState("");
  const [selectedNfe, setSelectedNfe] = useState<number | null>(null);
  const [tipoMovimento, setTipoMovimento] = useState<TipoMovimento>("saida"); // mantido para chave-acesso legacy
  const [cfopAlerta, setCfopAlerta] = useState<string | null>(null); // CFOP desconhecido
  const fileRef = useRef<HTMLInputElement>(null);
  const batchFileRef = useRef<HTMLInputElement>(null);

  // Solicitações state
  const [modalSolicitacao, setModalSolicitacao] = useState<TipoSolicitacao | null>(null);
  const [selectedSolicitacao, setSelectedSolicitacao] = useState<number | null>(null);
  const [filtroTipoSol, setFiltroTipoSol] = useState<"todos" | "saida" | "entrada">("todos");

  // Separação modais
  const [modalRelatorio, setModalRelatorio] = useState<{ id: string; titulo: string } | null>(null);
  const [modalConfirmar, setModalConfirmar] = useState<{ id: string; titulo: string; itens: any[] } | null>(null);
  const [modalSeparacaoManual, setModalSeparacaoManual] = useState<{ id: string; titulo: string; itens: any[] } | null>(null);
  const [modalCheckout, setModalCheckout] = useState<{ id: string; titulo: string; nfeInfo?: any; jaFinalizada?: boolean; totalVolumesInicial?: number } | null>(null);

  // Finalizadas state
  const hoje = new Date().toISOString().split("T")[0];
  const [finDataInicio, setFinDataInicio] = useState(() => {
    const d = new Date(); d.setDate(d.getDate() - 30); return d.toISOString().split("T")[0];
  });
  const [finDataFim, setFinDataFim] = useState(hoje);
  const [finBuscado, setFinBuscado] = useState(false);
  const [modalReimpressao, setModalReimpressao] = useState<{
    separacaoId: string; titulo: string; nfeInfo?: any; totalVolumesOriginal: number;
  } | null>(null);

  // Controle de duplicidades e alertas de saldo
  // nfesRejeitadas: chave → {numero, serie, motivo} — NFs que foram bloqueadas por duplicidade
  const [nfesRejeitadas, setNfesRejeitadas] = useState<Record<string, { numero?: string; serie?: string; motivo: string }>>({});
  // nfesAlertaSaldo: set de IDs de NFs com pelo menos 1 item sem saldo suficiente
  const [nfesAlertaSaldo, setNfesAlertaSaldo] = useState<Set<number>>(new Set());

  // ── Queries ──
  // Listagem global — sem filtro por depositante: exibe todas as NFs
  const nfesQ = useQuery({
    queryKey: ["nfes"],
    queryFn: async () => {
      const res = await authFetch("/api/nfes");
      if (!res.ok) throw new Error(`Erro ${res.status}`);
      return res.json();
    },
    staleTime: 30_000,
  });

  const nfeDetailQ = useQuery({
    queryKey: ["nfe", selectedNfe],
    queryFn: async () => {
      const res = await api.nfes[":id"].$get({ param: { id: String(selectedNfe) } });
      if (!res.ok) throw new Error(`Erro ${res.status}`);
      return res.json();
    },
    enabled: !!selectedNfe,
  });

  // Listagem global — sem filtro por depositante
  const solicitacoesQ = useQuery({
    queryKey: ["solicitacoes"],
    queryFn: async () => {
      const res = await authFetch(`/api/solicitacoes`);
      if (!res.ok) throw new Error(`Erro ${res.status}`);
      return res.json();
    },
    staleTime: 30_000,
  });

  const solicitacaoDetailQ = useQuery({
    queryKey: ["solicitacao", selectedSolicitacao],
    queryFn: async () => {
      const res = await authFetch(`/api/solicitacoes/${selectedSolicitacao}`);
      if (!res.ok) throw new Error(`Erro ${res.status}`);
      return res.json();
    },
    enabled: !!selectedSolicitacao,
  });

  // Finalizadas — sem filtro obrigatório por depositante, apenas por data
  const finalizadasQ = useQuery({
    queryKey: ["separacoes-finalizadas", finDataInicio, finDataFim, finBuscado],
    queryFn: async () => {
      const res = await authFetch(
        `/api/separacoes/finalizadas?dataInicio=${finDataInicio}&dataFim=${finDataFim}`
      );
      if (!res.ok) throw new Error(`Erro ${res.status}`);
      return res.json();
    },
    enabled: finBuscado,
  });
  const finalizadas: any[] = (finalizadasQ.data as any)?.separacoes ?? [];

  // Separações pendentes — todas as NFs processadas + solicitações em_separacao
  const nfes = (nfesQ.data as any)?.nfes ?? [];
  const solicitacoes = (solicitacoesQ.data as any)?.solicitacoes ?? [];
  const separacoesPendentes = [
    ...nfes.filter((n: any) => n.status === "processada"),
    ...solicitacoes.filter((s: any) => s.status === "em_separacao" || s.status === "pendente"),
  ];

  // ── Mutations ──
  const importarXmlMutation = useMutation({
    mutationFn: async ({ xmlContent }: { xmlContent: string; tipo?: TipoMovimento }) => {
      const parsed = parseNFeXml(xmlContent);
      const res = await api.nfes["importar-xml"].$post({
        json: { depositanteId, xmlContent, userId, _parsed: parsed },
      });
      const data = await res.json().catch(() => ({ message: `Erro ${res.status}` })) as any;
      if (!res.ok) {
        if (res.status === 409) throw new Error("NF-e já importada anteriormente.");
        if (res.status === 422 && data?.cfopDesconhecido) {
          const cfopVal = data?.cfop ?? "desconhecido";
          throw Object.assign(new Error(`CFOP ${cfopVal} não cadastrado na tabela de classificação. Informe ao administrador para cadastrar antes de importar.`), { cfopDesconhecido: true, cfop: cfopVal });
        }
        throw new Error(data?.message ?? `Erro ${res.status}`);
      }
      return data;
    },
    onSuccess: (data: any) => {
      qc.invalidateQueries({ queryKey: ["nfes"] });
      setCfopAlerta(null);
      const itensCount = data?.itens?.length ?? data?.setup?.produtosCriados ?? 0;
      const direcao = data?.direcao;
      const cfopInfo = data?.cfop ? ` [CFOP ${data.cfop} — ${direcao === "entrada" ? "Entrada" : direcao === "saida_fiscal" ? "Fiscal" : "Saída"}]` : "";
      toast.success(`NF-e importada!${cfopInfo} ${itensCount} item(ns) processado(s).`);
      const setup = data?.setup;
      if (setup) {
        if (setup.saidaFiscal) toast.info("NF fiscal: sem movimentação de estoque (CFOP 5907).");
        else {
          if (setup.posicaoCriada) toast.info("Local 'Estoque Geral' criado.");
          if (setup.produtosCriados > 0) toast.info(`${setup.produtosCriados} produto(s) cadastrado(s).`);
          if (setup.movimentacoesCriadas > 0) toast.success(`${setup.movimentacoesCriadas} movimentação(ões) lançada(s).`);
        }
      }
      setSelectedNfe(data?.nfe?.id ?? null);
      if (fileRef.current) fileRef.current.value = "";
      if (batchFileRef.current) batchFileRef.current.value = "";
    },
    onError: (err: any, variables) => {
      toast.error(err.message);
      if ((err as any).cfopDesconhecido) {
        setCfopAlerta((err as any).cfop ?? "?");
      }
      // Se duplicata: capturar chave/número para mostrar aviso visual
      if (err.message.includes("já importada") || err.message.includes("409") || err.message.includes("duplicad")) {
        try {
          const parsed = parseNFeXml(variables.xmlContent);
          setNfesRejeitadas(prev => ({
            ...prev,
            [parsed.chaveAcesso]: {
              numero: parsed.numero,
              serie: parsed.serie,
              motivo: "NF-e já importada anteriormente — duplicidade bloqueada",
            },
          }));
        } catch { /* ignora */ }
      }
      if (fileRef.current) fileRef.current.value = "";
      if (batchFileRef.current) batchFileRef.current.value = "";
    },
  });

  const importarChaveMutation = useMutation({
    mutationFn: async () => {
      const chaveNums = chave.replace(/\D/g, "");
      if (chaveNums.length !== 44) throw new Error("Chave deve ter 44 dígitos.");
      const res = await api.nfes["importar-chave"].$post({
        json: { depositanteId, chaveAcesso: chaveNums, tipo: tipoMovimento, userId },
      });
      const data = await res.json() as any;
      if (!res.ok) throw new Error(data?.message ?? `Erro ${res.status}`);
      return data;
    },
    onSuccess: (d: any) => {
      qc.invalidateQueries({ queryKey: ["nfes"] });
      toast.success("NF-e registrada!");
      setSelectedNfe(d.nfe?.id);
      setChave("");
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const conferirItemMutation = useMutation({
    mutationFn: async ({ itemId, quantidadeConferida }: any) => {
      const res = await api.nfes[":id"]["conferir-item"].$post({
        param: { id: String(selectedNfe) },
        json: { itemId, quantidadeConferida },
      });
      if (!res.ok) throw new Error(`Erro ${res.status}`);
      return res.json();
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["nfe", selectedNfe] }); toast.success("Item conferido!"); },
    onError: () => toast.error("Erro ao conferir item"),
  });

  const processarNfeMutation = useMutation({
    mutationFn: async (nfeId: number) => {
      const res = await api.nfes[":id"].processar.$post({
        param: { id: String(nfeId) },
        json: { userId },
      });
      if (!res.ok) throw new Error(`Erro ${res.status}`);
      return res.json();
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["nfes"] });
      qc.invalidateQueries({ queryKey: ["nfe", selectedNfe] });
      toast.success("NF-e processada! Estoque atualizado.");
    },
    onError: () => toast.error("Erro ao processar NF-e"),
  });

  const cancelarSolicitacaoMutation = useMutation({
    mutationFn: async (id: number) => {
      const res = await authFetch(`/api/solicitacoes/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Erro ao cancelar");
      return res.json();
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["solicitacoes"] });
      toast.success("Solicitação cancelada.");
      setSelectedSolicitacao(null);
    },
    onError: () => toast.error("Erro ao cancelar solicitação"),
  });

  // Cancelar separação de NF (operador/supervisor após análise)
  const cancelarSeparacaoNfeMutation = useMutation({
    mutationFn: async ({ nfeId, motivo }: { nfeId: number; motivo?: string }) => {
      const res = await authFetch(`/api/nfes/${nfeId}/cancelar-separacao`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ motivo, userId }),
      });
      if (!res.ok) throw new Error("Erro ao cancelar separação");
      return res.json();
    },
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: ["nfes"] });
      toast.success(data?.message ?? "Separação cancelada com sucesso.");
    },
    onError: () => toast.error("Erro ao cancelar separação da NF"),
  });

  // Cancelar separação de solicitação da aba separação pendente
  const cancelarSepSolicitacaoMutation = useMutation({
    mutationFn: async (id: number) => {
      const res = await authFetch(`/api/solicitacoes/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Erro ao cancelar");
      return res.json();
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["solicitacoes"] });
      toast.success("Separação da solicitação cancelada.");
    },
    onError: () => toast.error("Erro ao cancelar separação da solicitação"),
  });

  // Verificar saldo insuficiente nas NFs em separação quando entrar na aba
  const verificarSaldoNfes = useCallback(async (nfesProcessadas: any[]) => {
    if (!nfesProcessadas.length) return;
    const novoAlerta = new Set<number>();
    for (const nfe of nfesProcessadas) {
      try {
        const res = await authFetch(`/api/nfes/${nfe.id}`);
        if (!res.ok) continue;
        const data = await res.json() as any;
        const itens: any[] = data?.itens ?? [];
        // Se NF é de saída: verificar se há produto com saldo abaixo da quantidade da NF
        if (nfe.tipo === "saida") {
          // Pegar saldo atual dos produtos via API de produtos
          const resProds = await authFetch(`/api/produtos?depositanteId=${nfe.depositanteId}&limit=9999`);
          if (!resProds.ok) continue;
          const dataProds = await resProds.json() as any;
          const produtos: any[] = dataProds?.produtos ?? [];
          const prodMap: Record<string, number> = {};
          for (const p of produtos) prodMap[p.codigo] = p.estoqueAtual ?? 0;
          for (const item of itens) {
            const saldo = prodMap[item.codigo] ?? 0;
            if (saldo < (item.quantidade ?? 0)) {
              novoAlerta.add(nfe.id);
              break;
            }
          }
        }
      } catch { /* skip */ }
    }
    setNfesAlertaSaldo(novoAlerta);
  }, []);

  // Disparar verificação ao entrar na aba separação
  useEffect(() => {
    if (activeTab === "separacao") {
      const nfesProcessadas = nfes.filter((n: any) => n.status === "processada");
      if (nfesProcessadas.length > 0) {
        verificarSaldoNfes(nfesProcessadas);
      }
    }
  }, [activeTab, nfes, verificarSaldoNfes]);

  // ── File handlers ──
  const handleXmlFile = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    if (!depositanteId) { toast.warning("Selecione um depositante."); return; }
    if (!f.name.endsWith(".xml")) { toast.error("Arquivo deve ser .xml"); return; }
    const text = await f.text();
    if (!text.includes("infNFe") && !text.includes("nNF")) { toast.error("XML não parece ser NF-e válida."); return; }
    importarXmlMutation.mutate({ xmlContent: text });
  }, [depositanteId, importarXmlMutation]);

  const handleBatchXml = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (!files.length) return;
    if (!depositanteId) { toast.warning("Selecione um depositante."); return; }
    toast.info(`Importando ${files.length} arquivo(s)...`);
    let ok = 0; let erros = 0; let duplicatas = 0;
    const novasRejeitadas: Record<string, { numero?: string; serie?: string; motivo: string }> = {};
    for (const f of files) {
      if (!f.name.endsWith(".xml")) { erros++; continue; }
      try {
        const text = await f.text();
        if (!text.includes("infNFe") && !text.includes("nNF")) { erros++; continue; }
        await importarXmlMutation.mutateAsync({ xmlContent: text });
        ok++;
      } catch (err: any) {
        if (err?.message?.includes("já importada") || err?.message?.includes("duplicad")) {
          duplicatas++;
          try {
            const text = await f.text();
            const parsed = parseNFeXml(text);
            novasRejeitadas[parsed.chaveAcesso] = {
              numero: parsed.numero,
              serie: parsed.serie,
              motivo: "NF-e já importada anteriormente — duplicidade bloqueada",
            };
          } catch { /* ignora */ }
        } else {
          erros++;
        }
      }
    }
    if (Object.keys(novasRejeitadas).length > 0) {
      setNfesRejeitadas(prev => ({ ...prev, ...novasRejeitadas }));
    }
    const partes = [`${ok} importado(s)`];
    if (duplicatas > 0) partes.push(`${duplicatas} duplicada(s) bloqueada(s)`);
    if (erros > 0) partes.push(`${erros} erro(s)`);
    toast.success(`Lote concluído: ${partes.join(", ")}.`);
    if (batchFileRef.current) batchFileRef.current.value = "";
  }, [depositanteId, importarXmlMutation]);

  const nfeDetail = nfeDetailQ.data as any;
  const solicitacaoDetail = solicitacaoDetailQ.data as any;

  const solicitacoesFiltradas = filtroTipoSol === "todos"
    ? solicitacoes
    : solicitacoes.filter((s: any) => s.tipo === filtroTipoSol);

  // ── Helpers para montar nfeInfo para checkout ──
  const buildNfeInfo = (nfe: any) => ({
    numero: nfe.numero ? `${nfe.numero}/${nfe.serie ?? ""}` : undefined,
    emissora: nfe.emitenteNome ? { nome: nfe.emitenteNome, cnpj: nfe.emitenteCnpj } : undefined,
    destinatario: nfe.destinatarioNome ? {
      nome: nfe.destinatarioNome,
      cnpj: nfe.destinatarioCnpj,
      logradouro: nfe.destinatarioEndereco,
      numero: nfe.destinatarioNumero,
      bairro: nfe.destinatarioBairro,
      municipio: nfe.destinatarioMunicipio,
      uf: nfe.destinatarioUf,
      cep: nfe.destinatarioCep,
    } : undefined,
    transportadora: nfe.transportadoraNome ? { nome: nfe.transportadoraNome, cnpj: nfe.transportadoraCnpj } : undefined,
  });

  // ── Render ──
  return (
    <div className="p-6 flex flex-col gap-4 h-full min-h-0">
      {/* Header */}
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div className="min-w-0">
          <h1 className="text-xl font-bold text-gray-900 dark:text-white">NF-e / Movimentação</h1>
          <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">Importação de notas fiscais e controle de movimentações de estoque</p>
        </div>
        {/* Botões de solicitação */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={() => setModalSolicitacao("entrada")}
            className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium px-4 py-2.5 rounded-xl transition-colors shadow-sm whitespace-nowrap shrink-0">
            <ArrowFatDown size={16} weight="fill" />
            Solicitação de Entrada
          </button>
          <button
            onClick={() => setModalSolicitacao("saida")}
            className="flex items-center gap-2 bg-orange-500 hover:bg-orange-600 text-white text-sm font-medium px-4 py-2.5 rounded-xl transition-colors shadow-sm whitespace-nowrap shrink-0">
            <ArrowFatUp size={16} weight="fill" />
            Solicitação de Saída
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 bg-gray-100 dark:bg-gray-800 rounded-xl p-1 w-fit">
        {[
          { id: "nfes" as ActiveTab, label: "Notas Fiscais", icon: FileText, count: nfes.length },
          { id: "solicitacoes" as ActiveTab, label: "Solicitações / Conferência", icon: ListChecks, count: solicitacoes.filter((s: any) => s.status === "pendente" || s.status === "em_separacao").length },
          { id: "separacao" as ActiveTab, label: "Separação Pendente", icon: Package, count: separacoesPendentes.length },
          { id: "finalizadas" as ActiveTab, label: "Finalizadas", icon: ClockCounterClockwise, count: finBuscado ? finalizadas.length : null },
        ].map(tab => (
          <button key={tab.id} onClick={() => setActiveTab(tab.id)}
            className={`flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg transition-all ${activeTab === tab.id ? "bg-white dark:bg-gray-700 text-gray-900 dark:text-white shadow-sm" : "text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300"}`}>
            <tab.icon size={15} />
            {tab.label}
            {tab.count !== null && tab.count > 0 && (
              <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-full ${activeTab === tab.id ? "bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-400" : "bg-gray-200 dark:bg-gray-700 text-gray-600 dark:text-gray-400"}`}>
                {tab.count}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* Aviso sem depositante — só necessário para importar NFs */}
      {!depositanteId && activeTab === "nfes" && (
        <div className="bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 rounded-xl p-3 flex items-center gap-2">
          <Info size={16} className="text-blue-600 shrink-0" />
          <p className="text-xs text-blue-700 dark:text-blue-400">Selecione um <strong>Depositante</strong> na barra lateral para <strong>importar</strong> novas NFs. As listagens exibem todas as notas de todos os depositantes.</p>
        </div>
      )}

      {/* ═══════════════════ TAB: NF-e ═══════════════════ */}
      {activeTab === "nfes" && (
        <div className="flex gap-6 flex-1 min-h-0 overflow-hidden">
          {/* Left panel */}
          <div className="w-96 flex flex-col gap-4 min-h-0">

            {/* Importar */}
            <div className="bg-white dark:bg-gray-900 rounded-xl shadow-sm border border-gray-100 dark:border-gray-800 p-4">
              <h2 className="font-semibold text-gray-900 dark:text-white text-sm mb-3">Importar NF-e</h2>

              {/* CFOP Auto-classificação */}
              <div className="mb-3 p-2.5 rounded-lg bg-blue-50 dark:bg-blue-900/10 border border-blue-200 dark:border-blue-800">
                <p className="text-[10px] text-blue-700 dark:text-blue-300 flex items-center gap-1.5 font-medium">
                  <Info size={11} /> Entrada/Saída classificada automaticamente pelo CFOP do XML
                </p>
                <p className="text-[9px] text-blue-500 dark:text-blue-400 mt-0.5">
                  Não é necessário selecionar tipo manualmente.
                </p>
              </div>
              {/* Alerta CFOP desconhecido */}
              {cfopAlerta && (
                <AlertaCfopDesconhecido cfop={cfopAlerta} onClose={() => setCfopAlerta(null)} />
              )}

              {/* Modo XML / Chave */}
              <div className="flex rounded-lg bg-gray-100 dark:bg-gray-800 p-1 mb-3">
                {(["xml", "chave"] as const).map(m => (
                  <button key={m} onClick={() => setImportMode(m)}
                    className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-all ${importMode === m ? "bg-white dark:bg-gray-700 text-gray-900 dark:text-white shadow-sm" : "text-gray-500 dark:text-gray-400"}`}>
                    {m === "xml" ? "Upload XML" : "Chave de Acesso"}
                  </button>
                ))}
              </div>

              {importMode === "xml" ? (
                <div className="space-y-2">
                  {/* XML único */}
                  <input ref={fileRef} type="file" accept=".xml,application/xml,text/xml" className="hidden" onChange={handleXmlFile} />
                  <button onClick={() => { if (!depositanteId) { toast.warning("Selecione um depositante."); return; } fileRef.current?.click(); }}
                    disabled={importarXmlMutation.isPending}
                    className="w-full border-2 border-dashed border-gray-200 dark:border-gray-700 rounded-xl p-3 flex items-center gap-3 hover:border-orange-400 hover:bg-orange-50/50 dark:hover:bg-orange-900/10 transition-colors disabled:opacity-50">
                    <Upload size={18} className={importarXmlMutation.isPending ? "text-orange-500 animate-bounce" : "text-gray-400"} />
                    <span className="text-xs text-gray-500 dark:text-gray-400">
                      {importarXmlMutation.isPending ? "Importando..." : "Importar 1 XML"}
                    </span>
                  </button>
                  {/* Lote XML */}
                  <input ref={batchFileRef} type="file" accept=".xml,application/xml,text/xml" multiple className="hidden" onChange={handleBatchXml} />
                  <button onClick={() => { if (!depositanteId) { toast.warning("Selecione um depositante."); return; } batchFileRef.current?.click(); }}
                    disabled={importarXmlMutation.isPending}
                    className="w-full border-2 border-dashed border-blue-200 dark:border-blue-900/40 rounded-xl p-3 flex items-center gap-3 hover:border-blue-400 hover:bg-blue-50/50 dark:hover:bg-blue-900/10 transition-colors disabled:opacity-50">
                    <Package size={18} className="text-blue-400" />
                    <span className="text-xs text-blue-500 dark:text-blue-400">Importar em Lote (múltiplos XMLs)</span>
                  </button>
                </div>
              ) : (
                <div className="flex flex-col gap-2">
                  <input value={chave} onChange={e => setChave(e.target.value.replace(/\D/g, "").slice(0, 44))}
                    placeholder="44 dígitos da chave de acesso" maxLength={44}
                    className="w-full border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-xs bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-400 font-mono" />
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] text-gray-400">{chave.replace(/\D/g, "").length}/44</span>
                    <button onClick={() => { if (!depositanteId) { toast.warning("Selecione um depositante."); return; } importarChaveMutation.mutate(); }}
                      disabled={chave.replace(/\D/g, "").length !== 44 || importarChaveMutation.isPending || !depositanteId}
                      className="flex items-center gap-1.5 bg-orange-500 hover:bg-orange-600 text-white px-3 py-1.5 rounded-lg text-xs disabled:opacity-50">
                      <Key size={12} />
                      {importarChaveMutation.isPending ? "Buscando..." : "Importar"}
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Painel NFs Rejeitadas por Duplicidade */}
            {Object.keys(nfesRejeitadas).length > 0 && (
              <div className="bg-red-50 dark:bg-red-900/15 border-2 border-red-300 dark:border-red-800 rounded-xl p-3">
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2">
                    <Warning size={15} className="text-red-600 shrink-0" />
                    <p className="text-xs font-bold text-red-700 dark:text-red-400">
                      {Object.keys(nfesRejeitadas).length} NF(s) bloqueada(s) por duplicidade
                    </p>
                  </div>
                  <button onClick={() => setNfesRejeitadas({})}
                    className="text-red-400 hover:text-red-600 text-[10px]">Limpar</button>
                </div>
                <div className="space-y-1 max-h-28 overflow-y-auto">
                  {Object.entries(nfesRejeitadas).map(([chave, info]) => (
                    <div key={chave}
                      className="bg-white dark:bg-gray-900 border border-red-200 dark:border-red-800 rounded-lg px-3 py-2 flex items-start gap-2"
                      style={{ textDecoration: "underline", textDecorationColor: "#ef4444", textDecorationStyle: "wavy" }}>
                      <XCircle size={12} className="text-red-500 mt-0.5 shrink-0" />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-red-700 dark:text-red-400">
                          NF {info.numero || "—"}/{info.serie || "—"}
                        </p>
                        <p className="text-[10px] text-red-500 dark:text-red-400">{info.motivo}</p>
                        <p className="text-[9px] font-mono text-red-300 dark:text-red-700 truncate">{chave}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Lista NFs */}
            <div className="bg-white dark:bg-gray-900 rounded-xl shadow-sm border border-gray-100 dark:border-gray-800 flex-1 overflow-hidden flex flex-col min-h-0">
              <div className="px-4 py-3 border-b border-gray-100 dark:border-gray-800 flex items-center justify-between shrink-0">
                <h2 className="font-semibold text-gray-900 dark:text-white text-sm">Notas Fiscais</h2>
                {nfesQ.isLoading && <div className="w-4 h-4 border-2 border-orange-500 border-t-transparent rounded-full animate-spin" />}
              </div>
              <div className="overflow-y-auto flex-1">
                {nfes.length === 0 ? (
                  <div className="text-center py-8 text-gray-400"><FileText size={28} className="mx-auto mb-2 opacity-30" /><p className="text-xs">Nenhuma NF importada</p></div>
                ) : nfes.map((nfe: any) => (
                  <button key={nfe.id} onClick={() => setSelectedNfe(nfe.id)}
                    className={`w-full text-left p-4 border-b border-gray-50 dark:border-gray-800 hover:bg-gray-50 dark:hover:bg-gray-800/50 transition-colors ${selectedNfe === nfe.id ? "bg-orange-50 dark:bg-orange-900/10 border-l-2 border-l-orange-500" : ""}`}>
                    <div className="flex items-center justify-between mb-1">
                      <span className="font-mono text-xs text-gray-600 dark:text-gray-400">NF {nfe.numero || "—"}/{nfe.serie || "—"}</span>
                      <div className="flex items-center gap-1">
                        <span className={`text-[9px] px-1.5 py-0.5 rounded-full font-medium ${nfe.tipo === "saida" ? "bg-orange-100 text-orange-600 dark:bg-orange-900/20 dark:text-orange-400" : "bg-blue-100 text-blue-600 dark:bg-blue-900/20 dark:text-blue-400"}`}>
                          {nfe.tipo === "saida" ? "Saída" : "Entrada"}
                        </span>
                        {nfe.cfop && (
                          <span className="text-[9px] font-mono px-1.5 py-0.5 rounded-full bg-gray-100 text-gray-500 dark:bg-gray-800 dark:text-gray-400">
                            {nfe.cfop}
                          </span>
                        )}
                        <span className={`text-[9px] font-medium px-1.5 py-0.5 rounded-full ${statusColor(nfe.status)}`}>{statusLabel(nfe.status)}</span>
                      </div>
                    </div>
                    <p className="text-xs text-gray-500 dark:text-gray-500 truncate">{nfe.emitenteNome || nfe.chaveAcesso?.slice(0, 22) + "..."}</p>
                    <p className="text-xs font-semibold text-gray-700 dark:text-gray-300 mt-1">
                      R$ {(nfe.valorTotal ?? 0).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Right: NF Detail */}
          <div className="flex-1 bg-white dark:bg-gray-900 rounded-xl shadow-sm border border-gray-100 dark:border-gray-800 flex flex-col overflow-hidden min-h-0">
            {!selectedNfe ? (
              <div className="flex items-center justify-center h-full text-gray-400 dark:text-gray-600">
                <div className="text-center">
                  <FileText size={48} className="mx-auto mb-3 opacity-30" />
                  <p className="text-sm">Selecione uma NF-e para ver os detalhes</p>
                  <p className="text-xs mt-1 opacity-60">ou importe um novo arquivo XML</p>
                </div>
              </div>
            ) : nfeDetailQ.isLoading ? (
              <div className="flex items-center justify-center h-full">
                <div className="w-8 h-8 border-4 border-orange-500 border-t-transparent rounded-full animate-spin" />
              </div>
            ) : (
              <>
                <div className="p-5 border-b border-gray-100 dark:border-gray-800 shrink-0">
                  <div className="flex items-start justify-between">
                    <div>
                      <h2 className="font-bold text-gray-900 dark:text-white">NF {nfeDetail?.nfe?.numero ?? "—"}/{nfeDetail?.nfe?.serie ?? "—"}</h2>
                      <p className="text-sm text-gray-500 dark:text-gray-400">{nfeDetail?.nfe?.emitenteNome || "Emitente não identificado"}</p>
                      <p className="font-mono text-[10px] text-gray-400 dark:text-gray-600 mt-1">{nfeDetail?.nfe?.chaveAcesso}</p>
                      <div className="flex items-center gap-2 mt-2">
                        <span className={`text-[10px] font-medium px-2 py-0.5 rounded-full ${nfeDetail?.nfe?.tipo === "saida" ? "bg-orange-100 text-orange-600 dark:bg-orange-900/20 dark:text-orange-400" : "bg-blue-100 text-blue-600 dark:bg-blue-900/20 dark:text-blue-400"}`}>
                          {nfeDetail?.nfe?.tipo === "saida" ? "Saída" : "Entrada"}
                        </span>
                        {nfeDetail?.nfe?.cfop && (
                          <span className="text-[10px] font-mono font-medium px-2 py-0.5 rounded-full bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300">
                            CFOP {nfeDetail?.nfe?.cfop}
                          </span>
                        )}
                        {nfeDetail?.nfe?.direcaoCfop === "saida_fiscal" && (
                          <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-purple-100 text-purple-600 dark:bg-purple-900/20 dark:text-purple-400">
                            Fiscal
                          </span>
                        )}
                        <span className={`text-[10px] font-medium px-2 py-0.5 rounded-full ${statusColor(nfeDetail?.nfe?.status)}`}>{statusLabel(nfeDetail?.nfe?.status)}</span>
                        <span className="text-xs text-gray-500 dark:text-gray-400">R$ {(nfeDetail?.nfe?.valorTotal ?? 0).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {(nfeDetail?.nfe?.status === "conferida" || nfeDetail?.nfe?.status === "pendente") && (
                        <button onClick={() => processarNfeMutation.mutate(selectedNfe!)}
                          disabled={processarNfeMutation.isPending}
                          className="flex items-center gap-2 bg-green-600 hover:bg-green-700 text-white text-sm font-medium px-4 py-2 rounded-lg disabled:opacity-60">
                          <ArrowRight size={16} />
                          {processarNfeMutation.isPending ? "Processando..." : "Dar Baixa no Estoque"}
                        </button>
                      )}
                      {nfeDetail?.nfe?.status === "processada" && (
                        <div className="flex items-center gap-2 bg-green-100 dark:bg-green-900/20 text-green-700 dark:text-green-400 text-sm font-medium px-4 py-2 rounded-lg">
                          <CheckCircle size={16} />
                          Estoque atualizado
                        </div>
                      )}
                    </div>
                  </div>
                </div>
                <div className="flex-1 overflow-y-auto">
                  {(!nfeDetail?.itens || nfeDetail.itens.length === 0) ? (
                    <div className="text-center py-12 text-gray-400">
                      <Warning size={36} className="mx-auto mb-2 opacity-30" />
                      <p className="text-sm">Nenhum item encontrado nesta NF-e</p>
                    </div>
                  ) : (
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="text-left text-xs text-gray-500 dark:text-gray-400 bg-gray-50 dark:bg-gray-800/50">
                          <th className="px-4 py-3 font-medium">Código</th>
                          <th className="px-4 py-3 font-medium">Descrição</th>
                          <th className="px-4 py-3 font-medium text-right">Qtd. NF</th>
                          <th className="px-4 py-3 font-medium text-right">Qtd. Conf.</th>
                          <th className="px-4 py-3 font-medium text-right">Valor Unit.</th>
                          <th className="px-4 py-3 font-medium">Status</th>
                          <th className="px-4 py-3 font-medium">Ação</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(nfeDetail?.itens ?? []).map((item: any) => (
                          <ItemRow key={item.id} item={item}
                            onConferir={(itemId, qty) => conferirItemMutation.mutate({ itemId, quantidadeConferida: qty })} />
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* ═══════════════════ TAB: SOLICITAÇÕES / CONFERÊNCIA ═══════════════════ */}
      {activeTab === "solicitacoes" && (
        <SolicitacoesConferencia
          depositanteId={depositanteId}
          userId={userId}
          nfes={nfes}
          solicitacoes={solicitacoes}
          solicitacoesLoading={solicitacoesQ.isLoading}
          selectedSolicitacao={selectedSolicitacao}
          setSelectedSolicitacao={setSelectedSolicitacao}
          solicitacaoDetail={solicitacaoDetail}
          solicitacaoDetailLoading={solicitacaoDetailQ.isLoading}
          filtroTipoSol={filtroTipoSol}
          setFiltroTipoSol={setFiltroTipoSol}
          cancelarSolicitacaoMutation={cancelarSolicitacaoMutation}
          onSolicitarSeparacao={async (nfe: any) => {
            const tituloNfe = `NF ${nfe.numero || "—"}/${nfe.serie || "—"}`;
            try {
              const resCreate = await authFetch(`/api/separacoes/from-nfe/${nfe.id}`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ userId }),
              });
              let dataCreate: any;
              try { dataCreate = await resCreate.json(); } catch {
                toast.error(`Erro ao iniciar separação: servidor retornou status ${resCreate.status}`);
                return;
              }
              if (!resCreate.ok) {
                toast.error(dataCreate?.message ?? `Erro ${resCreate.status} ao criar separação`);
                return;
              }
              const separacaoId = String(dataCreate?.separacao?.id ?? nfe.id);
              const itens = (dataCreate?.itens ?? []).map((i: any) => ({
                ...i,
                quantidadeSolicitada: i.quantidadeSolicitada ?? i.quantidade,
              }));
              if (itens.length === 0) {
                toast.error("Nenhum item encontrado na NF para separação");
                return;
              }
              setModalSeparacaoManual({ id: separacaoId, titulo: tituloNfe, itens });
            } catch (e: any) {
              toast.error("Erro ao iniciar separação: " + (e?.message ?? String(e)));
            }
          }}
          onConcluido={() => {
            qc.invalidateQueries({ queryKey: ["nfes"] });
            qc.invalidateQueries({ queryKey: ["solicitacoes"] });
          }}
        />
      )}


      {/* ═══════════════════ TAB: SEPARAÇÃO PENDENTE ═══════════════════ */}
      {activeTab === "separacao" && (
        <div className="flex-1 min-h-0 overflow-hidden">
          {separacoesPendentes.length === 0 ? (
            <div className="flex items-center justify-center h-full text-gray-400 dark:text-gray-600">
              <div className="text-center">
                <CheckCircle size={56} className="mx-auto mb-3 opacity-30 text-green-500" />
                <p className="text-sm font-medium text-gray-600 dark:text-gray-400">Nenhuma separação pendente</p>
                <p className="text-xs mt-1 opacity-60">Importe NFs ou crie solicitações para gerar separações</p>
              </div>
            </div>
          ) : (
            <div className="h-full overflow-y-auto">
              <div className="grid gap-3">

                {/* ── NFs processadas ── */}
                {nfes.filter((n: any) => n.status === "processada").map((nfe: any) => {
                  const tituloNfe = `NF ${nfe.numero || "—"}/${nfe.serie || "—"}`;
                  const temAlertaSaldo = nfesAlertaSaldo.has(nfe.id);
                  return (
                    <div key={`nfe-${nfe.id}`}
                      className={`bg-white dark:bg-gray-900 rounded-xl shadow-sm p-4 transition-all ${
                        temAlertaSaldo
                          ? "border-2 border-amber-400 dark:border-amber-600"
                          : "border border-gray-100 dark:border-gray-800"
                      }`}>

                      {/* Banner saldo insuficiente */}
                      {temAlertaSaldo && (
                        <div className="mb-3 bg-amber-50 dark:bg-amber-900/20 border border-amber-300 dark:border-amber-700 rounded-lg px-3 py-2 flex items-start gap-2">
                          <Warning size={14} className="text-amber-600 shrink-0 mt-0.5" />
                          <div>
                            <p className="text-xs font-bold text-amber-700 dark:text-amber-400"
                              style={{ textDecoration: "underline", textDecorationStyle: "wavy", textDecorationColor: "#d97706" }}>
                              ⚠ Saldo insuficiente — um ou mais itens desta NF não têm estoque suficiente para atendimento
                            </p>
                            <p className="text-[10px] text-amber-600 mt-0.5">Analise os itens antes de prosseguir. O operador ou supervisor pode cancelar a separação abaixo.</p>
                          </div>
                        </div>
                      )}

                      <div className="flex items-start justify-between flex-wrap gap-2">
                        <div className="flex items-center gap-3">
                          <div className={`p-2 rounded-lg ${nfe.tipo === "saida" ? "bg-orange-100 dark:bg-orange-900/20" : "bg-blue-100 dark:bg-blue-900/20"}`}>
                            <FileText size={18} className={nfe.tipo === "saida" ? "text-orange-600" : "text-blue-600"} />
                          </div>
                          <div>
                            <p className="font-semibold text-sm text-gray-900 dark:text-white">
                              {tituloNfe}
                              <span className={`ml-2 text-[10px] font-medium px-2 py-0.5 rounded-full ${nfe.tipo === "saida" ? "bg-orange-100 text-orange-600" : "bg-blue-100 text-blue-600"}`}>
                                {nfe.tipo === "saida" ? "Saída" : "Entrada"}
                              </span>
                            </p>
                            <p className="text-xs text-gray-500 mt-0.5">{nfe.emitenteNome || "Emitente não identificado"}</p>
                            {nfe.destinatarioNome && (
                              <p className="text-xs text-gray-400 mt-0.5 flex items-center gap-1">
                                <Buildings size={10} /> {nfe.destinatarioNome}
                                {nfe.destinatarioMunicipio && ` — ${nfe.destinatarioMunicipio}/${nfe.destinatarioUf ?? ""}`}
                              </p>
                            )}
                            <p className="text-xs text-gray-400 font-mono mt-0.5">{nfe.chaveAcesso?.slice(0, 22)}...</p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 flex-wrap">
                          {/* Imprimir Relatório */}
                          <button
                            onClick={() => setModalRelatorio({ id: String(nfe.id), titulo: tituloNfe })}
                            className="flex items-center gap-1.5 border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-800 text-xs font-medium px-3 py-2 rounded-lg transition-colors">
                            <Printer size={13} /> Imprimir
                          </button>

                          {/* Separação Manual */}
                          <button
                            onClick={async () => {
                              try {
                                // 1. Criar (ou reutilizar) separação a partir do XML da NF
                                const resCreate = await authFetch(`/api/separacoes/from-nfe/${nfe.id}`, {
                                  method: "POST",
                                  headers: { "Content-Type": "application/json" },
                                  body: JSON.stringify({ userId: userId }),
                                });
                                let dataCreate: any;
                                try {
                                  dataCreate = await resCreate.json();
                                } catch {
                                  toast.error(`Erro ao iniciar separação: servidor retornou status ${resCreate.status}`);
                                  return;
                                }
                                if (!resCreate.ok) {
                                  toast.error(dataCreate?.message ?? `Erro ${resCreate.status} ao criar separação`);
                                  return;
                                }
                                const separacaoId = String(dataCreate?.separacao?.id ?? nfe.id);
                                const itens = (dataCreate?.itens ?? []).map((i: any) => ({
                                  ...i,
                                  quantidadeSolicitada: i.quantidadeSolicitada ?? i.quantidade,
                                }));
                                if (itens.length === 0) {
                                  toast.error("Nenhum item encontrado na NF para separação");
                                  return;
                                }
                                setModalSeparacaoManual({ id: separacaoId, titulo: tituloNfe, itens });
                              } catch (e: any) {
                                console.error("[SeparacaoManual] erro:", e);
                                toast.error("Erro ao iniciar separação manual: " + (e?.message ?? String(e)));
                              }
                            }}
                            className="flex items-center gap-1.5 bg-orange-500 hover:bg-orange-600 text-white text-xs font-medium px-3 py-2 rounded-lg transition-colors">
                            <Barcode size={13} /> Separação Manual
                          </button>

                          {/* Checkout */}
                          <button
                            onClick={async () => {
                              try {
                                const res = await authFetch(`/api/separacoes/by-nfe/${nfe.id}`);
                                const data = await res.json();
                                if (!data.separacao) {
                                  toast.error("Nenhuma separação encontrada para esta NF. Inicie uma separação primeiro.");
                                  return;
                                }
                                const jaFinalizada = data.separacao.status === "finalizada";
                                setModalCheckout({
                                  id: String(data.separacao.id),
                                  titulo: tituloNfe,
                                  nfeInfo: buildNfeInfo(nfe),
                                  jaFinalizada,
                                  totalVolumesInicial: jaFinalizada ? (data.separacao.totalVolumes ?? 1) : 1,
                                });
                              } catch {
                                toast.error("Erro ao buscar separação da NF.");
                              }
                            }}
                            className="flex items-center gap-1.5 bg-green-600 hover:bg-green-700 text-white text-xs font-medium px-3 py-2 rounded-lg transition-colors">
                            <Truck size={13} /> Checkout
                          </button>

                          {/* Cancelar Separação (operador/supervisor) */}
                          <button
                            onClick={() => {
                              if (window.confirm(`Cancelar a separação da ${tituloNfe}?\n\nEsta ação deve ser realizada após análise do operador ou supervisor.`)) {
                                cancelarSeparacaoNfeMutation.mutate({ nfeId: nfe.id });
                              }
                            }}
                            disabled={cancelarSeparacaoNfeMutation.isPending}
                            className="flex items-center gap-1.5 border border-red-200 dark:border-red-900/40 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/10 text-xs font-medium px-3 py-2 rounded-lg transition-colors disabled:opacity-60">
                            <XCircle size={13} /> Cancelar Separação
                          </button>

                          <span className={`text-[10px] font-medium px-2 py-0.5 rounded-full ${statusColor(nfe.status)}`}>
                            {statusLabel(nfe.status)}
                          </span>
                        </div>
                      </div>

                      <div className="mt-3 flex items-center gap-4 text-xs text-gray-500 dark:text-gray-400 border-t border-gray-50 dark:border-gray-800 pt-3">
                        <span>Total: <strong className="text-gray-700 dark:text-gray-300">R$ {(nfe.valorTotal ?? 0).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}</strong></span>
                        {nfe.transportadoraNome && (
                          <span className="flex items-center gap-1"><Truck size={10} /> {nfe.transportadoraNome}</span>
                        )}
                        <span>Criado: {nfe.createdAt ? new Date(nfe.createdAt).toLocaleDateString("pt-BR") : "—"}</span>
                        {temAlertaSaldo && (
                          <span className="ml-auto flex items-center gap-1 text-amber-600 dark:text-amber-400 font-medium">
                            <Warning size={12} /> Saldo insuficiente
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}

                {/* ── Solicitações pendentes / em separação ── */}
                {solicitacoes.filter((s: any) => s.status === "pendente" || s.status === "em_separacao").map((sol: any) => {
                  const tituloSol = `Solicitação #${sol.id}`;
                  return (
                    <div key={`sol-${sol.id}`} className="bg-white dark:bg-gray-900 rounded-xl shadow-sm border border-gray-100 dark:border-gray-800 p-4">
                      <div className="flex items-start justify-between flex-wrap gap-2">
                        <div className="flex items-center gap-3">
                          <div className={`p-2 rounded-lg ${sol.tipo === "saida" ? "bg-orange-100 dark:bg-orange-900/20" : "bg-blue-100 dark:bg-blue-900/20"}`}>
                            {sol.tipo === "saida" ? <ArrowFatUp size={18} className="text-orange-600" /> : <ArrowFatDown size={18} className="text-blue-600" />}
                          </div>
                          <div>
                            <p className="font-semibold text-sm text-gray-900 dark:text-white">
                              {tituloSol} — {sol.tipo === "saida" ? "Saída" : "Entrada"}
                            </p>
                            {sol.solicitante && <p className="text-xs text-gray-500 mt-0.5">Solicitante: {sol.solicitante}</p>}
                            {sol.nfeNumero && <p className="text-xs text-gray-400 font-mono mt-0.5">NF vinculada: {sol.nfeNumero}/{sol.nfeSerie}</p>}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 flex-wrap">
                          {/* Imprimir Relatório */}
                          <button
                            onClick={() => setModalRelatorio({ id: String(sol.id), titulo: tituloSol })}
                            className="flex items-center gap-1.5 border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-800 text-xs font-medium px-3 py-2 rounded-lg transition-colors">
                            <Printer size={13} /> Imprimir
                          </button>

                          {/* Separação Manual (NOVO) */}
                          <button
                            onClick={async () => {
                              const res = await authFetch(`/api/solicitacoes/${sol.id}`);
                              const data = await res.json() as any;
                              const itens = (data?.itens ?? []).map((i: any) => ({
                                ...i,
                                quantidadeSolicitada: i.quantidade,
                              }));
                              setModalSeparacaoManual({ id: String(sol.id), titulo: tituloSol, itens });
                            }}
                            className="flex items-center gap-1.5 bg-orange-500 hover:bg-orange-600 text-white text-xs font-medium px-3 py-2 rounded-lg transition-colors">
                            <Barcode size={13} /> Separação Manual
                          </button>

                          {/* Checkout */}
                          <button
                            onClick={() => setModalCheckout({ id: String(sol.id), titulo: tituloSol })}
                            className="flex items-center gap-1.5 bg-green-600 hover:bg-green-700 text-white text-xs font-medium px-3 py-2 rounded-lg transition-colors">
                            <Truck size={13} /> Checkout
                          </button>

                          {/* Cancelar Separação */}
                          <button
                            onClick={() => {
                              if (window.confirm(`Cancelar separação da ${tituloSol}?\n\nEsta ação deve ser realizada após análise do operador ou supervisor.`)) {
                                cancelarSepSolicitacaoMutation.mutate(sol.id);
                              }
                            }}
                            disabled={cancelarSepSolicitacaoMutation.isPending}
                            className="flex items-center gap-1.5 border border-red-200 dark:border-red-900/40 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/10 text-xs font-medium px-3 py-2 rounded-lg transition-colors disabled:opacity-60">
                            <XCircle size={13} /> Cancelar Separação
                          </button>

                          <span className={`text-[10px] font-medium px-2 py-0.5 rounded-full ${statusColor(sol.status)}`}>{statusLabel(sol.status)}</span>
                        </div>
                      </div>

                      {sol.observacao && (
                        <p className="mt-2 text-xs text-gray-500 italic border-t border-gray-50 dark:border-gray-800 pt-2">"{sol.observacao}"</p>
                      )}
                      <div className="mt-2 flex items-center gap-4 text-xs text-gray-400 border-t border-gray-50 dark:border-gray-800 pt-2">
                        <span>Criado: {new Date(sol.createdAt).toLocaleString("pt-BR")}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ═══════════════════ TAB: FINALIZADAS ═══════════════════ */}
      {activeTab === "finalizadas" && (
        <div className="flex-1 min-h-0 overflow-hidden flex flex-col gap-4">
          {/* Filtro período */}
          <div className="bg-white dark:bg-gray-900 rounded-xl border border-gray-100 dark:border-gray-800 p-4 flex flex-wrap items-end gap-3">
            <div className="flex flex-col gap-1">
              <label className="text-xs font-medium text-gray-500 flex items-center gap-1">
                <CalendarBlank size={12} /> Data início
              </label>
              <input type="date" value={finDataInicio}
                onChange={e => setFinDataInicio(e.target.value)}
                className="text-sm border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-400" />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-xs font-medium text-gray-500 flex items-center gap-1">
                <CalendarBlank size={12} /> Data fim
              </label>
              <input type="date" value={finDataFim}
                onChange={e => setFinDataFim(e.target.value)}
                className="text-sm border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-400" />
            </div>
            <button
              onClick={() => { setFinBuscado(true); qc.invalidateQueries({ queryKey: ["separacoes-finalizadas"] }); }}
              className="flex items-center gap-2 bg-orange-500 hover:bg-orange-600 text-white text-sm font-medium px-4 py-2 rounded-lg transition-colors">
              <CheckCircle size={15} /> Selecionar Período
            </button>
            {finalizadasQ.isFetching && (
              <span className="text-xs text-gray-400 animate-pulse">Carregando...</span>
            )}
          </div>

          {/* Listagem */}
          {!finBuscado ? (
            <div className="flex-1 flex items-center justify-center text-gray-400">
              <div className="text-center">
                <ClockCounterClockwise size={48} className="mx-auto mb-3 opacity-30" />
                <p className="text-sm">Selecione um período e clique em <strong>Selecionar Período</strong></p>
              </div>
            </div>
          ) : finalizadas.length === 0 ? (
            <div className="flex-1 flex items-center justify-center text-gray-400">
              <div className="text-center">
                <CheckCircle size={48} className="mx-auto mb-3 opacity-30 text-green-500" />
                <p className="text-sm font-medium">Nenhuma separação finalizada no período</p>
              </div>
            </div>
          ) : (
            <div className="flex-1 overflow-y-auto">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-gray-50 dark:bg-gray-800 z-10">
                  <tr className="text-left text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wide">
                    <th className="px-3 py-2">NF / Separação</th>
                    <th className="px-3 py-2">Depositante</th>
                    <th className="px-3 py-2 text-center">Processada</th>
                    <th className="px-3 py-2 text-center">Separada</th>
                    <th className="px-3 py-2 text-center">Checkout</th>
                    <th className="px-3 py-2 text-center">Etiqueta</th>
                    <th className="px-3 py-2 text-center">Volumes</th>
                    <th className="px-3 py-2 text-center">Reimp.</th>
                    <th className="px-3 py-2 text-center">Status</th>
                    <th className="px-3 py-2 text-center">Ação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                  {finalizadas.map((sep: any) => {
                    const nfeNum = sep.nfe_numero;
                    const nfeSer = sep.nfe_serie;
                    const emitenteNome = sep.emitente_nome;
                    const depositanteNome = sep.depositante_nome ?? "—";
                    const updatedAt = sep.updated_at;
                    const totalVolumes = sep.total_volumes ?? 0;
                    const checkoutStatus = sep.checkout_status;
                    const totalReimpressoes = Number(sep.total_reimpressoes ?? 0);
                    const totalItens = Number(sep.total_itens ?? 0);
                    const itensSeparados = Number(sep.itens_separados ?? 0);
                    const nfeId = sep.nfe_id;

                    const processada = true; // status === finalizada implica processada
                    const separada = itensSeparados > 0 && itensSeparados >= totalItens;
                    const checkout = !!checkoutStatus;
                    const etiquetaGerada = (totalVolumes ?? 0) > 0;

                    const nfeInfo = {
                      numero: nfeNum,
                      emissora: { nome: emitenteNome ?? "—" },
                      destinatario: sep.destinatario_nome ? {
                        nome: sep.destinatario_nome ?? "—",
                        cnpj: sep.destinatario_cnpj,
                        municipio: sep.destinatario_municipio,
                        uf: sep.destinatario_uf,
                      } : undefined,
                    };

                    const allDone = processada && separada && checkout && etiquetaGerada;
                    const titulo = nfeNum ? `NF ${nfeNum}/${nfeSer ?? "—"}` : `Separação #${sep.id}`;

                    const Icon = (ok: boolean) => ok
                      ? <CheckCircle size={16} className="text-green-500 mx-auto" weight="fill" />
                      : <XCircle size={16} className="text-red-400 mx-auto" weight="fill" />;

                    return (
                      <tr key={sep.id} className="bg-white dark:bg-gray-900 hover:bg-gray-50 dark:hover:bg-gray-800/50 transition-colors">
                        <td className="px-3 py-3">
                          <p className="font-semibold text-gray-900 dark:text-white text-xs">{titulo}</p>
                          <p className="text-[10px] text-gray-400 mt-0.5">{emitenteNome ?? "—"}</p>
                          {updatedAt && (
                            <p className="text-[10px] text-gray-400">
                              {new Date(Number(updatedAt) * 1000).toLocaleDateString("pt-BR")}
                            </p>
                          )}
                        </td>
                        <td className="px-3 py-3 text-xs text-gray-600 dark:text-gray-400">{depositanteNome}</td>
                        <td className="px-3 py-3 text-center">{Icon(processada)}</td>
                        <td className="px-3 py-3 text-center">{Icon(separada)}</td>
                        <td className="px-3 py-3 text-center">{Icon(checkout)}</td>
                        <td className="px-3 py-3 text-center">{Icon(etiquetaGerada)}</td>
                        <td className="px-3 py-3 text-center">
                          <span className="text-xs font-semibold text-gray-700 dark:text-gray-300">
                            {etiquetaGerada ? totalVolumes : "—"}
                          </span>
                        </td>
                        <td className="px-3 py-3 text-center">
                          <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${totalReimpressoes > 0 ? "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400" : "text-gray-400"}`}>
                            {totalReimpressoes > 0 ? `${totalReimpressoes}x` : "0x"}
                          </span>
                        </td>
                        <td className="px-3 py-3 text-center">
                          <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${allDone ? "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400" : "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400"}`}>
                            {allDone ? "Concluído" : "Parcial"}
                          </span>
                        </td>
                        <td className="px-3 py-3 text-center">
                          <button
                            onClick={() => setModalReimpressao({
                              separacaoId: String(sep.id),
                              titulo,
                              nfeInfo,
                              totalVolumesOriginal: totalVolumes ?? 1,
                            })}
                            className="flex items-center gap-1 bg-orange-500 hover:bg-orange-600 text-white text-[10px] font-medium px-2 py-1.5 rounded-lg transition-colors mx-auto whitespace-nowrap">
                            <Tag size={11} /> Gerar Etiqueta
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Modal Nova Solicitação */}
      {modalSolicitacao && depositanteId && (
        <ModalNovaSolicitacao
          tipo={modalSolicitacao}
          depositanteId={depositanteId}
          userId={userId}
          onClose={() => setModalSolicitacao(null)}
          onCreated={() => { setModalSolicitacao(null); setActiveTab("solicitacoes"); }}
        />
      )}

      {/* Modal Relatório de Separação */}
      {modalRelatorio && (
        <ModalRelatorioSeparacao
          separacaoId={modalRelatorio.id}
          titulo={modalRelatorio.titulo}
          onClose={() => setModalRelatorio(null)}
        />
      )}

      {/* Modal Separação Manual com Bipagem (NOVO) */}
      {modalSeparacaoManual && (
        <ModalErrorBoundary onReset={() => setModalSeparacaoManual(null)}>
          <ModalSeparacaoManual
            separacaoId={modalSeparacaoManual.id}
            titulo={modalSeparacaoManual.titulo}
            itensOriginais={modalSeparacaoManual.itens}
            userId={userId}
            onClose={() => setModalSeparacaoManual(null)}
            onConcluido={() => {
              setModalSeparacaoManual(null);
              setTimeout(() => {
                qc.invalidateQueries({ queryKey: ["solicitacoes"] });
                qc.invalidateQueries({ queryKey: ["nfes"] });
              }, 500);
            }}
          />
        </ModalErrorBoundary>
      )}

      {/* Modal Confirmar Separação (clássico, mantido) */}
      {modalConfirmar && (
        <ModalErrorBoundary onReset={() => setModalConfirmar(null)}>
          <ModalConfirmarSeparacao
            separacaoId={modalConfirmar.id}
            titulo={modalConfirmar.titulo}
            itensOriginais={modalConfirmar.itens}
            userId={userId}
            onClose={() => setModalConfirmar(null)}
            onConfirmado={() => {
              setModalConfirmar(null);
              setTimeout(() => {
                qc.invalidateQueries({ queryKey: ["solicitacoes"] });
                qc.invalidateQueries({ queryKey: ["nfes"] });
              }, 500);
            }}
          />
        </ModalErrorBoundary>
      )}

      {/* Modal Checkout + Etiquetas (atualizado) */}
      {modalCheckout && (
        <ModalErrorBoundary onReset={() => setModalCheckout(null)}>
          <ModalCheckout
            separacaoId={modalCheckout.id}
            titulo={modalCheckout.titulo}
            userId={userId}
            nfeInfo={modalCheckout.nfeInfo}
            jaFinalizada={modalCheckout.jaFinalizada}
            totalVolumesInicial={modalCheckout.totalVolumesInicial}
            onClose={() => setModalCheckout(null)}
            onDone={() => {
              setModalCheckout(null);
              qc.invalidateQueries({ queryKey: ["solicitacoes"] });
              qc.invalidateQueries({ queryKey: ["nfes"] });
            }}
          />
        </ModalErrorBoundary>
      )}

      {/* Modal Reimpressão de Etiqueta (Finalizadas) */}
      {modalReimpressao && (
        <ModalReimpressaoEtiqueta
          separacaoId={modalReimpressao.separacaoId}
          titulo={modalReimpressao.titulo}
          nfeInfo={modalReimpressao.nfeInfo}
          totalVolumesOriginal={modalReimpressao.totalVolumesOriginal}
          userId={userId}
          onClose={() => setModalReimpressao(null)}
          onDone={() => {
            setModalReimpressao(null);
            qc.invalidateQueries({ queryKey: ["separacoes-finalizadas"] });
          }}
        />
      )}
    </div>
  );
}

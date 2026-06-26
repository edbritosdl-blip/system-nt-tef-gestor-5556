import { useState, useEffect, Component } from "react";
import type { ReactNode } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "../lib/api";
import { getToken } from "../lib/auth";
import { useDepositante } from "../hooks/use-depositante";

// ─── Error Boundary ──────────────────────────────────────────────────────────
class ReportErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  constructor(props: { children: ReactNode }) {
    super(props);
    this.state = { error: null };
  }
  static getDerivedStateFromError(error: Error) { return { error }; }
  componentDidCatch(error: Error, info: any) {
    console.error("[ReportErrorBoundary]", error, info);
  }
  reset() { this.setState({ error: null }); }
  render() {
    if (this.state.error) {
      return (
        <div className="p-6 bg-red-50 border border-red-200 rounded-xl m-4">
          <div className="font-semibold text-red-700 mb-2">Erro ao renderizar relatório</div>
          <pre className="text-xs text-red-600 bg-red-100 rounded p-3 overflow-auto max-h-48 whitespace-pre-wrap">
            {this.state.error.message}
            {"\n\n"}
            {this.state.error.stack}
          </pre>
          <button onClick={() => this.reset()}
            className="mt-3 px-4 py-1.5 bg-red-600 text-white text-sm rounded-lg hover:bg-red-700">
            Tentar novamente
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

// Helper: fetch with Bearer token
async function authFetch(url: string): Promise<Response> {
  const token = getToken();
  return fetch(url, token ? { headers: { Authorization: `Bearer ${token}` } } : {});
}
import {
  ChartBar, TrendUp, CurrencyDollar, FilePdf, FileXls, Camera, Buildings,
  Table, ArrowsDownUp, MagnifyingGlass, ArrowDown, ArrowUp, Package,
  ClipboardText, ListChecks, MapPin, ArrowsLeftRight, CalendarBlank
} from "@phosphor-icons/react";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";

// ─── Sparkline ───────────────────────────────────────────────────────────────
function Sparkline({ data, color = "#E87722", width = 200, height = 50 }: { data: number[]; color?: string; width?: number; height?: number }) {
  if (!data.length) return <div style={{ width, height }} className="text-xs text-gray-400 flex items-center justify-center">Sem dados</div>;
  const max = Math.max(...data, 1);
  const min = Math.min(...data, 0);
  const range = max - min || 1;
  const pts = data.map((v, i) => {
    const x = (i / (data.length - 1 || 1)) * (width - 4) + 2;
    const y = height - 4 - ((v - min) / range) * (height - 8);
    return `${x},${y}`;
  }).join(" ");
  const areaPath = `M ${data.map((v, i) => {
    const x = (i / (data.length - 1 || 1)) * (width - 4) + 2;
    const y = height - 4 - ((v - min) / range) * (height - 8);
    return `${x},${y}`;
  }).join(" L ")} L ${(width - 2)},${height - 4} L 2,${height - 4} Z`;
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
      <path d={areaPath} fill={color} fillOpacity={0.15} />
      <polyline points={pts} fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

const fmt = (n: number) => n?.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }) ?? "R$ 0,00";
const fmtNum = (n: number) => n?.toLocaleString("pt-BR") ?? "0";
function getFirstDayOfMonth() {
  const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`;
}
function getTodayStr() { return new Date().toISOString().slice(0, 10); }
function useCurrentMonth() { return new Date().toISOString().slice(0, 7); }

// ─── Filter Bar Component ─────────────────────────────────────────────────────
function FilterBar({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3 flex-wrap p-4 bg-gray-50 dark:bg-gray-800/60 border-b border-gray-100 dark:border-gray-800">
      {children}
    </div>
  );
}

function DateRange({ inicio, fim, onInicioChange, onFimChange }: {
  inicio: string; fim: string; onInicioChange: (v: string) => void; onFimChange: (v: string) => void;
}) {
  return (
    <div className="flex items-center gap-2 text-sm">
      <span className="text-gray-500 dark:text-gray-400 text-xs">De</span>
      <input type="date" value={inicio} onChange={e => onInicioChange(e.target.value)}
        className="border border-gray-200 dark:border-gray-700 rounded-lg px-2 py-1.5 text-sm bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-400" />
      <span className="text-gray-500 dark:text-gray-400 text-xs">até</span>
      <input type="date" value={fim} onChange={e => onFimChange(e.target.value)}
        className="border border-gray-200 dark:border-gray-700 rounded-lg px-2 py-1.5 text-sm bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-400" />
    </div>
  );
}

function LoadingState() {
  return (
    <div className="p-10 text-center text-gray-400">
      <div className="w-5 h-5 border-2 border-orange-400 border-t-transparent rounded-full animate-spin mx-auto mb-2" />
      <span>Carregando...</span>
    </div>
  );
}


function GerarBtn({ onClick, loading }: { onClick: () => void; loading?: boolean }) {
  return (
    <button onClick={onClick} disabled={loading}
      className="flex items-center gap-2 px-4 py-1.5 bg-orange-500 hover:bg-orange-600 disabled:opacity-50 text-white text-sm font-medium rounded-lg transition-colors">
      {loading
        ? <><div className="w-3 h-3 border-2 border-white border-t-transparent rounded-full animate-spin" /> Carregando...</>
        : <><ArrowsDownUp size={14} /> Gerar</>}
    </button>
  );
}

function ExportBtns({ onPdf, onExcel, disabled }: { onPdf: () => void; onExcel: () => void; disabled?: boolean }) {
  return (
    <>
      <button onClick={onExcel} disabled={disabled}
        className="flex items-center gap-1.5 px-3 py-1.5 border border-green-200 dark:border-green-800 text-green-700 dark:text-green-400 bg-green-50 dark:bg-green-900/10 hover:bg-green-100 rounded-lg text-sm font-medium disabled:opacity-40">
        <FileXls size={14} /> Excel
      </button>
      <button onClick={onPdf} disabled={disabled}
        className="flex items-center gap-1.5 px-3 py-1.5 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-400 bg-red-50 dark:bg-red-900/10 hover:bg-red-100 rounded-lg text-sm font-medium disabled:opacity-40">
        <FilePdf size={14} /> PDF
      </button>
    </>
  );
}

function EmptyState({ icon: Icon, msg }: { icon: any; msg: string }) {
  return (
    <div className="flex flex-col items-center justify-center py-14 text-gray-400 gap-2">
      <Icon size={36} className="opacity-30" />
      <p className="text-sm">{msg}</p>
    </div>
  );
}

function LoadingRow({ cols }: { cols: number }) {
  return <tr><td colSpan={cols} className="text-center py-10 text-gray-400 text-sm">
    <div className="flex items-center justify-center gap-2">
      <div className="w-4 h-4 border-2 border-orange-400 border-t-transparent rounded-full animate-spin" /> Carregando...
    </div>
  </td></tr>;
}

function TableHead({ cols }: { cols: string[] }) {
  return (
    <thead className="bg-gray-50 dark:bg-gray-800 border-b border-gray-100 dark:border-gray-700 sticky top-0 z-10">
      <tr>
        {cols.map(h => (
          <th key={h} className="px-3 py-2.5 text-left text-xs font-semibold text-gray-500 dark:text-gray-400 whitespace-nowrap">{h}</th>
        ))}
      </tr>
    </thead>
  );
}

// ─── PDF helper ──────────────────────────────────────────────────────────────
function makePdf(titulo: string, subtitulo: string, headers: string[], rows: any[][], filename: string) {
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const pageW = doc.internal.pageSize.getWidth();
  doc.setFontSize(15); doc.setFont("helvetica", "bold"); doc.setTextColor(234, 88, 12);
  doc.text(titulo, pageW / 2, 14, { align: "center" });
  doc.setFontSize(9); doc.setFont("helvetica", "normal"); doc.setTextColor(80, 80, 80);
  doc.text(subtitulo, pageW / 2, 21, { align: "center" });
  doc.text(`Gerado em ${new Date().toLocaleDateString("pt-BR")}`, pageW / 2, 27, { align: "center" });
  autoTable(doc, {
    startY: 32, head: [headers], body: rows,
    styles: { fontSize: 7.5, cellPadding: 1.8 },
    headStyles: { fillColor: [234, 88, 12], textColor: 255, fontStyle: "bold" },
    alternateRowStyles: { fillColor: [255, 247, 237] },
    didDrawPage: () => {
      doc.setFontSize(7); doc.setTextColor(160);
      doc.text(`NT-TEF — ${titulo}`, 10, doc.internal.pageSize.getHeight() - 5);
      doc.text(new Date().toLocaleDateString("pt-BR"), pageW - 10, doc.internal.pageSize.getHeight() - 5, { align: "right" });
    }
  });
  doc.save(filename);
}

function makeCsv(headers: string[], rows: any[][], filename: string) {
  const csv = [headers, ...rows].map(r => r.join(";")).join("\n");
  const blob = new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8;" });
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob);
  a.download = filename; a.click();
}

// ─── MAIN PAGE ───────────────────────────────────────────────────────────────
export function RelatoriosPage() {
  const { depositanteId, depositanteNome } = useDepositante();
  const qc = useQueryClient();
  const [mes, setMes] = useState(useCurrentMonth());
  const [mainTab, setMainTab] = useState<"dashboard" | "armazem" | "kardex">("dashboard");

  const nomeDepositante = depositanteNome || `Depositante #${depositanteId}`;

  // ── Dashboard queries ─────────────────────────────────────────────────────
  const valorDiarioQ = useQuery({
    queryKey: ["relatorio-valor-diario", depositanteId],
    queryFn: async () => (await api.relatorios["valor-diario"].$get({ query: { depositanteId: String(depositanteId) } })).json(),
    enabled: !!depositanteId && mainTab === "dashboard",
  });
  const picoEstoqueQ = useQuery({
    queryKey: ["relatorio-pico-estoque", depositanteId, mes],
    queryFn: async () => (await api.relatorios["pico-estoque"].$get({ query: { depositanteId: String(depositanteId), mes } })).json(),
    enabled: !!depositanteId && mainTab === "dashboard",
  });
  const picoMovQ = useQuery({
    queryKey: ["relatorio-pico-movimentacao", depositanteId, mes],
    queryFn: async () => (await api.relatorios["pico-movimentacao"].$get({ query: { depositanteId: String(depositanteId), mes } })).json(),
    enabled: !!depositanteId && mainTab === "dashboard",
  });
  const valorizadoQ = useQuery({
    queryKey: ["relatorio-valorizado", depositanteId],
    queryFn: async () => (await api.relatorios.valorizado.$get({ query: { depositanteId: String(depositanteId) } })).json(),
    enabled: !!depositanteId && mainTab === "dashboard",
  });

  const snaps: any[] = (valorDiarioQ.data as any)?.snapshots ?? [];
  const picoEstoque = (picoEstoqueQ.data as any)?.pico;
  const picoEstoqueSnaps: any[] = (picoEstoqueQ.data as any)?.snapshots ?? [];
  const picoMov = (picoMovQ.data as any)?.pico;
  const diasMov: any[] = (picoMovQ.data as any)?.dias ?? [];
  const valorizadoItens: any[] = (valorizadoQ.data as any)?.itens ?? [];
  const totalCompra = (valorizadoQ.data as any)?.totalCompra ?? 0;
  const totalVenda = (valorizadoQ.data as any)?.totalVenda ?? 0;
  const valorDiarioData = [...snaps].reverse().map(s => s.valorTotalEstoque ?? 0);
  const movDiarioData = diasMov.map(d => d.valorMovimentado ?? 0);

  const snapshot = useMutation({
    mutationFn: async () => (await api.relatorios.snapshot.$post({ json: { depositanteId } })).json(),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["relatorio-valor-diario"] }); },
  });

  // ─── Tab bar ──────────────────────────────────────────────────────────────
  const tabs = [
    { key: "dashboard", label: "Dashboard", icon: ChartBar },
    { key: "armazem", label: "Armazém", icon: Package },
    { key: "kardex", label: "Kardex", icon: Table },
  ] as const;

  return (
    <div className="p-6 flex flex-col gap-0">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3 mb-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Relatórios Gerenciais</h1>
          <div className="flex items-center gap-2 mt-1">
            <p className="text-sm text-gray-500 dark:text-gray-400">Análise completa do estoque</p>
            {nomeDepositante && (
              <>
                <span className="text-gray-300 dark:text-gray-700">·</span>
                <div className="flex items-center gap-1 text-xs text-orange-600 dark:text-orange-400 font-medium">
                  <Buildings size={12} /> {nomeDepositante}
                </div>
              </>
            )}
          </div>
        </div>
        {mainTab === "dashboard" && (
          <div className="flex items-center gap-3 flex-wrap">
            <input type="month" value={mes} onChange={e => setMes(e.target.value)}
              className="border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-sm bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-400" />
            <button onClick={() => snapshot.mutate()} disabled={snapshot.isPending}
              className="flex items-center gap-2 px-4 py-2 border border-gray-200 dark:border-gray-700 rounded-xl text-sm font-medium text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-800">
              <Camera size={16} /> {snapshot.isPending ? "..." : "Snapshot Agora"}
            </button>
          </div>
        )}
      </div>

      {/* Main Tab Nav */}
      <div className="flex border-b border-gray-200 dark:border-gray-700 mb-5">
        {tabs.map(t => (
          <button key={t.key} onClick={() => setMainTab(t.key)}
            className={`flex items-center gap-2 px-5 py-3 text-sm font-semibold border-b-2 transition-colors -mb-px ${mainTab === t.key
              ? "border-orange-500 text-orange-600 dark:text-orange-400"
              : "border-transparent text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300"
              }`}>
            <t.icon size={16} /> {t.label}
          </button>
        ))}
      </div>

      {/* ─── DASHBOARD TAB ──────────────────────────────────────────────────── */}
      {mainTab === "dashboard" && (
        <ReportErrorBoundary>
          <DashboardTab
            snaps={snaps} picoEstoque={picoEstoque} picoEstoqueSnaps={picoEstoqueSnaps}
            picoMov={picoMov} diasMov={diasMov} valorizadoItens={valorizadoItens}
            totalCompra={totalCompra} totalVenda={totalVenda}
            valorDiarioData={valorDiarioData} movDiarioData={movDiarioData}
            mes={mes} nomeDepositante={nomeDepositante} valorizadoQ={valorizadoQ}
            fmt={fmt} fmtNum={fmtNum}
          />
        </ReportErrorBoundary>
      )}

      {/* ─── ARMAZÉM TAB ────────────────────────────────────────────────────── */}
      {mainTab === "armazem" && (
        <ReportErrorBoundary>
          <ArmazemTab depositanteId={depositanteId} nomeDepositante={nomeDepositante} />
        </ReportErrorBoundary>
      )}

      {/* ─── KARDEX TAB ─────────────────────────────────────────────────────── */}
      {mainTab === "kardex" && (
        <ReportErrorBoundary>
          <KardexTab depositanteId={depositanteId} nomeDepositante={nomeDepositante} />
        </ReportErrorBoundary>
      )}
    </div>
  );
}

// ─── DASHBOARD TAB ─────────────────────────────────────────────────────────
function DashboardTab({ snaps, picoEstoque, picoEstoqueSnaps, picoMov, diasMov, valorizadoItens,
  totalCompra, totalVenda, valorDiarioData, movDiarioData, mes, nomeDepositante, valorizadoQ, fmt, fmtNum }: any) {

  const exportarExcel = () => {
    if (!valorizadoItens.length) return;
    const headers = ["Depositante", "Código", "Produto", "Categoria", "Qtd Estoque", "Preço Compra", "Preço Venda", "Valor Custo", "Valor Venda", "Margem %"];
    const rows = valorizadoItens.map((i: any) => [
      nomeDepositante, i.codigo ?? "", i.descricao ?? "", i.categoria ?? "",
      i.estoqueAtual ?? 0, i.precoCompra ?? 0, i.precoVenda ?? 0,
      i.valorEstoqueCompra ?? 0, i.valorEstoqueVenda ?? 0,
      i.precoCompra > 0 ? `${(((i.precoVenda - i.precoCompra) / i.precoCompra) * 100).toFixed(1)}%` : "—"
    ]);
    makeCsv(headers, rows, `relatorio-valorizado-${nomeDepositante.replace(/\s+/g, "-")}-${new Date().toISOString().slice(0, 10)}.csv`);
  };

  const exportarPdf = () => {
    if (!valorizadoItens.length) return;
    const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
    const pageW = doc.internal.pageSize.getWidth();
    doc.setFontSize(16); doc.setFont("helvetica", "bold"); doc.setTextColor(234, 88, 12);
    doc.text("Relatório Valorizado de Estoque", pageW / 2, 15, { align: "center" });
    doc.setFontSize(9); doc.setFont("helvetica", "normal"); doc.setTextColor(80, 80, 80);
    doc.text(`Depositante: ${nomeDepositante}`, pageW / 2, 22, { align: "center" });
    doc.text(`Gerado em ${new Date().toLocaleDateString("pt-BR")} — ${valorizadoItens.length} produto(s) ativos`, pageW / 2, 27, { align: "center" });
    doc.setFontSize(9); doc.setFont("helvetica", "bold"); doc.setTextColor(0, 0, 0);
    doc.text(`Total a Custo: ${fmt(totalCompra)}   |   Total Venda: ${fmt(totalVenda)}`, pageW / 2, 33, { align: "center" });
    autoTable(doc, {
      startY: 38,
      head: [["Depositante", "Código", "Produto", "Categoria", "Qtd", "P. Compra", "P. Venda", "Val. Custo", "Val. Venda", "Margem %"]],
      body: valorizadoItens.map((item: any) => {
        const margem = item.precoCompra > 0 ? `${(((item.precoVenda - item.precoCompra) / item.precoCompra) * 100).toFixed(1)}%` : "—";
        return [nomeDepositante, item.codigo ?? "—", item.descricao ?? "", item.categoria ?? "—",
          fmtNum(item.estoqueAtual ?? 0), item.precoCompra ? `R$ ${Number(item.precoCompra).toFixed(2)}` : "—",
          item.precoVenda ? `R$ ${Number(item.precoVenda).toFixed(2)}` : "—",
          fmt(item.valorEstoqueCompra ?? 0), fmt(item.valorEstoqueVenda ?? 0), margem];
      }),
      styles: { fontSize: 7.5, cellPadding: 2 },
      headStyles: { fillColor: [234, 88, 12], textColor: 255, fontStyle: "bold" },
      alternateRowStyles: { fillColor: [255, 247, 237] },
    });
    doc.save(`relatorio-valorizado-${nomeDepositante.replace(/\s+/g, "-")}-${new Date().toISOString().slice(0, 10)}.pdf`);
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Export row */}
      <div className="flex justify-end gap-3">
        <ExportBtns onPdf={exportarPdf} onExcel={exportarExcel} disabled={!valorizadoItens.length} />
      </div>

      {/* 3 KPI Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white dark:bg-gray-900 rounded-xl shadow-sm border border-gray-100 dark:border-gray-800 p-5">
          <div className="flex items-center justify-between mb-1">
            <div className="text-sm font-semibold text-gray-600 dark:text-gray-400">Valor Total Estoque (Hoje)</div>
            <CurrencyDollar size={20} className="text-orange-500" />
          </div>
          <div className="text-3xl font-bold text-gray-900 dark:text-white mb-1">
            {snaps.length ? fmt(snaps[0]?.valorTotalEstoque ?? 0) : fmt(totalCompra)}
          </div>
          <div className="text-xs text-gray-400 dark:text-gray-600 mb-3">
            {snaps[0]?.quantidadeTotalItens ?? "—"} itens · snapshot {snaps[0]?.data ?? "—"}
          </div>
          <Sparkline data={valorDiarioData} width={220} height={50} color="#E87722" />
          <div className="text-xs text-gray-400 mt-1">Últimos {snaps.length} snapshots</div>
        </div>
        <div className="bg-white dark:bg-gray-900 rounded-xl shadow-sm border border-gray-100 dark:border-gray-800 p-5">
          <div className="flex items-center justify-between mb-1">
            <div className="text-sm font-semibold text-gray-600 dark:text-gray-400">Pico de Estoque</div>
            <TrendUp size={20} className="text-green-500" />
          </div>
          <div className="text-3xl font-bold text-gray-900 dark:text-white mb-1">
            {picoEstoque ? fmt(picoEstoque.valorTotalEstoque ?? 0) : "—"}
          </div>
          <div className="text-xs text-gray-400 dark:text-gray-600 mb-3">
            Data: {picoEstoque?.data ?? "—"} · {picoEstoque?.quantidadeTotalItens ?? "—"} itens
          </div>
          <Sparkline data={picoEstoqueSnaps.map((s: any) => s.valorTotalEstoque ?? 0)} width={220} height={50} color="#2D5016" />
          <div className="text-xs text-gray-400 mt-1">Mês: {mes}</div>
        </div>
        <div className="bg-white dark:bg-gray-900 rounded-xl shadow-sm border border-gray-100 dark:border-gray-800 p-5">
          <div className="flex items-center justify-between mb-1">
            <div className="text-sm font-semibold text-gray-600 dark:text-gray-400">Pico de Movimentação</div>
            <ChartBar size={20} className="text-blue-500" />
          </div>
          <div className="text-3xl font-bold text-gray-900 dark:text-white mb-1">
            {picoMov ? fmt(picoMov.valorMovimentado ?? 0) : "—"}
          </div>
          <div className="text-xs text-gray-400 dark:text-gray-600 mb-3">
            Data: {picoMov?.data ?? "—"} · {picoMov?.entradas ?? 0} ent. / {picoMov?.saidas ?? 0} saídas
          </div>
          <Sparkline data={movDiarioData} width={220} height={50} color="#1d4ed8" />
          <div className="text-xs text-gray-400 mt-1">Mês: {mes}</div>
        </div>
      </div>

      {/* Valorização + Movimentação */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-white dark:bg-gray-900 rounded-xl shadow-sm border border-gray-100 dark:border-gray-800 p-5">
          <div className="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-3">Valorização do Estoque</div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <div className="text-xs text-gray-500 dark:text-gray-400">Valor a Custo</div>
              <div className="text-xl font-bold text-gray-900 dark:text-white mt-1">{fmt(totalCompra)}</div>
            </div>
            <div>
              <div className="text-xs text-gray-500 dark:text-gray-400">Valor de Venda</div>
              <div className="text-xl font-bold text-green-600 mt-1">{fmt(totalVenda)}</div>
            </div>
          </div>
          {totalCompra > 0 && (
            <div className="mt-4">
              <div className="text-xs text-gray-500 dark:text-gray-400 mb-1">Margem Potencial</div>
              <div className="flex items-center gap-2">
                <div className="flex-1 bg-gray-200 dark:bg-gray-700 rounded-full h-2">
                  <div className="bg-green-500 h-2 rounded-full"
                    style={{ width: `${Math.min(100, ((totalVenda - totalCompra) / totalCompra) * 100)}%` }} />
                </div>
                <span className="text-sm font-bold text-green-600">
                  {totalCompra > 0 ? `${(((totalVenda - totalCompra) / totalCompra) * 100).toFixed(1)}%` : "—"}
                </span>
              </div>
            </div>
          )}
        </div>
        <div className="bg-white dark:bg-gray-900 rounded-xl shadow-sm border border-gray-100 dark:border-gray-800 p-5">
          <div className="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-3">Movimentação Diária — {mes}</div>
          {diasMov.length === 0 ? (
            <div className="text-center py-6 text-sm text-gray-400">Sem dados de movimentação para este mês</div>
          ) : (
            <div className="overflow-y-auto max-h-40">
              <table className="w-full text-xs">
                <thead className="sticky top-0 bg-white dark:bg-gray-900">
                  <tr>{["Data", "Entradas", "Saídas", "Valor Movimentado"].map(h => (
                    <th key={h} className="text-left pb-1 text-gray-500 dark:text-gray-400 font-semibold">{h}</th>
                  ))}</tr>
                </thead>
                <tbody>
                  {diasMov.map((d: any) => (
                    <tr key={d.data} className={`border-t border-gray-50 dark:border-gray-800 ${d.data === picoMov?.data ? "bg-orange-50/50 dark:bg-orange-900/5" : ""}`}>
                      <td className="py-1 font-mono">{d.data}</td>
                      <td className="py-1 text-green-600 font-semibold">{fmtNum(d.entradas)}</td>
                      <td className="py-1 text-red-600 font-semibold">{fmtNum(d.saidas)}</td>
                      <td className="py-1 font-semibold text-gray-900 dark:text-white">{fmt(d.valorMovimentado)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Relatório Valorizado */}
      <div className="bg-white dark:bg-gray-900 rounded-xl shadow-sm border border-gray-100 dark:border-gray-800 overflow-hidden">
        <div className="px-5 py-4 border-b border-gray-100 dark:border-gray-800 flex items-center justify-between flex-wrap gap-2">
          <div>
            <div className="font-semibold text-gray-900 dark:text-white">Relatório Valorizado Detalhado</div>
            <div className="text-xs text-gray-400">{valorizadoItens.length} produto(s) ativos</div>
          </div>
          <div className="text-sm font-bold text-orange-600">
            {fmt(totalCompra)} custo · {fmt(totalVenda)} venda
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <TableHead cols={["Código", "Produto", "Depositante", "Categoria", "Qtd Estoque", "Preço Compra", "Preço Venda", "Valor Custo", "Valor Venda", "Margem %"]} />
            <tbody>
              {valorizadoQ.isLoading ? <LoadingRow cols={10} />
                : valorizadoItens.length === 0 ? (
                  <tr><td colSpan={10} className="text-center py-8 text-gray-400">Nenhum produto ativo</td></tr>
                ) : valorizadoItens.map((item: any) => {
                  const margem = item.precoCompra > 0 ? ((item.precoVenda - item.precoCompra) / item.precoCompra * 100) : 0;
                  return (
                    <tr key={item.id} className="border-t border-gray-50 dark:border-gray-800 hover:bg-gray-50/50 dark:hover:bg-gray-800/50">
                      <td className="px-3 py-2 font-mono text-xs text-gray-500">{item.codigo ?? "—"}</td>
                      <td className="px-3 py-2 font-medium text-gray-900 dark:text-white max-w-48 truncate">{item.descricao ?? item.nome}</td>
                      <td className="px-3 py-2 text-xs text-orange-600 font-medium whitespace-nowrap">
                        <div className="flex items-center gap-1"><Buildings size={11} />{item.depositanteNome || nomeDepositante}</div>
                      </td>
                      <td className="px-3 py-2 text-xs text-gray-500">{item.categoria ?? "—"}</td>
                      <td className="px-3 py-2 font-semibold text-gray-900 dark:text-white">{fmtNum(item.estoqueAtual ?? 0)}</td>
                      <td className="px-3 py-2 text-gray-700 dark:text-gray-300">{item.precoCompra ? `R$ ${Number(item.precoCompra).toFixed(2)}` : "—"}</td>
                      <td className="px-3 py-2 text-gray-700 dark:text-gray-300">{item.precoVenda ? `R$ ${Number(item.precoVenda).toFixed(2)}` : "—"}</td>
                      <td className="px-3 py-2 font-medium">{fmt(item.valorEstoqueCompra)}</td>
                      <td className="px-3 py-2 font-medium text-green-600">{fmt(item.valorEstoqueVenda)}</td>
                      <td className="px-3 py-2">
                        <span className={`text-xs font-semibold ${margem > 30 ? "text-green-600" : margem > 0 ? "text-yellow-600" : "text-gray-400"}`}>
                          {item.precoCompra > 0 ? `${margem.toFixed(1)}%` : "—"}
                        </span>
                      </td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// ─── ARMAZÉM TAB ──────────────────────────────────────────────────────────────
const ARMAZEM_REPORTS = [
  { key: "entradas", label: "Entradas de Mercadorias", icon: ArrowDown, color: "green" },
  { key: "entradas-por-notas", label: "Entradas por Notas", icon: ClipboardText, color: "blue" },
  { key: "estoque-por-posicao", label: "Estoque por Posição", icon: MapPin, color: "purple" },
  { key: "extrato-cliente", label: "Extrato por Cliente", icon: ArrowsLeftRight, color: "orange" },
  { key: "inventario-ciclico", label: "Inventário Cíclico", icon: ListChecks, color: "yellow" },
  { key: "saidas", label: "Saídas de Mercadorias", icon: ArrowUp, color: "red" },
  { key: "saldo-data-cliente", label: "Saldo na Data por Cliente", icon: CalendarBlank, color: "teal" },
  { key: "valorizado", label: "Relatório Valorizado", icon: CurrencyDollar, color: "amber" },
] as const;

type ArmazemKey = typeof ARMAZEM_REPORTS[number]["key"];

function ArmazemTab({ depositanteId, nomeDepositante }: { depositanteId: number; nomeDepositante: string }) {
  const [activeReport, setActiveReport] = useState<ArmazemKey | null>(null);

  const colorMap: Record<string, string> = {
    green: "bg-green-50 border-green-200 text-green-700 dark:bg-green-900/10 dark:border-green-800 dark:text-green-400",
    blue: "bg-blue-50 border-blue-200 text-blue-700 dark:bg-blue-900/10 dark:border-blue-800 dark:text-blue-400",
    purple: "bg-purple-50 border-purple-200 text-purple-700 dark:bg-purple-900/10 dark:border-purple-800 dark:text-purple-400",
    orange: "bg-orange-50 border-orange-200 text-orange-700 dark:bg-orange-900/10 dark:border-orange-800 dark:text-orange-400",
    yellow: "bg-yellow-50 border-yellow-200 text-yellow-700 dark:bg-yellow-900/10 dark:border-yellow-800 dark:text-yellow-400",
    red: "bg-red-50 border-red-200 text-red-700 dark:bg-red-900/10 dark:border-red-800 dark:text-red-400",
    teal: "bg-teal-50 border-teal-200 text-teal-700 dark:bg-teal-900/10 dark:border-teal-800 dark:text-teal-400",
    amber: "bg-amber-50 border-amber-200 text-amber-700 dark:bg-amber-900/10 dark:border-amber-800 dark:text-amber-400",
  };

  if (!activeReport) {
    return (
      <div>
        <p className="text-sm text-gray-500 dark:text-gray-400 mb-4">Selecione um relatório para gerar:</p>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {ARMAZEM_REPORTS.map(r => {
            const cls = colorMap[r.color];
            return (
              <button key={r.key} onClick={() => setActiveReport(r.key)}
                className={`flex flex-col items-center justify-center gap-3 p-5 rounded-xl border-2 hover:shadow-md transition-all text-center ${cls}`}>
                <r.icon size={28} weight="duotone" />
                <span className="text-sm font-semibold leading-tight">{r.label}</span>
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  const report = ARMAZEM_REPORTS.find(r => r.key === activeReport)!;

  return (
    <div>
      <button onClick={() => setActiveReport(null)}
        className="flex items-center gap-2 text-sm text-gray-500 hover:text-orange-600 mb-4 transition-colors">
        ← Voltar aos relatórios
      </button>
      <div className="bg-white dark:bg-gray-900 rounded-xl shadow-sm border border-gray-100 dark:border-gray-800 overflow-hidden">
        <div className="px-5 py-4 border-b border-gray-100 dark:border-gray-800 flex items-center gap-3">
          <report.icon size={20} className="text-orange-500" />
          <div>
            <div className="font-semibold text-gray-900 dark:text-white">{report.label}</div>
            <div className="text-xs text-gray-400">{nomeDepositante}</div>
          </div>
        </div>
        <ReportErrorBoundary>
          <ReportContent reportKey={activeReport} depositanteId={depositanteId} nomeDepositante={nomeDepositante} />
        </ReportErrorBoundary>
      </div>
    </div>
  );
}

// ─── Report Content Router ────────────────────────────────────────────────────
function ReportContent({ reportKey, depositanteId, nomeDepositante }: { reportKey: ArmazemKey; depositanteId: number; nomeDepositante: string }) {
  if (!depositanteId) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 py-20 text-gray-400">
        <Buildings size={48} className="opacity-40" />
        <p className="text-base font-medium">Nenhum depositante selecionado</p>
        <p className="text-sm text-gray-500">Selecione um depositante no menu lateral para gerar relatórios.</p>
      </div>
    );
  }
  if (reportKey === "entradas") return <RelatorioEntradas depositanteId={depositanteId} nomeDepositante={nomeDepositante} />;
  if (reportKey === "entradas-por-notas") return <RelatorioEntradasPorNotas depositanteId={depositanteId} nomeDepositante={nomeDepositante} />;
  if (reportKey === "estoque-por-posicao") return <RelatorioEstoquePorPosicao depositanteId={depositanteId} nomeDepositante={nomeDepositante} />;
  if (reportKey === "extrato-cliente") return <RelatorioExtratoCliente depositanteId={depositanteId} nomeDepositante={nomeDepositante} />;
  if (reportKey === "inventario-ciclico") return <RelatorioInventarioCiclico depositanteId={depositanteId} nomeDepositante={nomeDepositante} />;
  if (reportKey === "saidas") return <RelatorioSaidas depositanteId={depositanteId} nomeDepositante={nomeDepositante} />;
  if (reportKey === "saldo-data-cliente") return <RelatorioSaldoDataCliente depositanteId={depositanteId} nomeDepositante={nomeDepositante} />;
  if (reportKey === "valorizado") return <RelatorioValorizado depositanteId={depositanteId} nomeDepositante={nomeDepositante} />;
  return null;
}

// ─── Relatório Entradas ───────────────────────────────────────────────────────
function RelatorioEntradas({ depositanteId, nomeDepositante }: { depositanteId: number; nomeDepositante: string }) {
  const [inicio, setInicio] = useState(getFirstDayOfMonth());
  const [fim, setFim] = useState(getTodayStr());
  const [trigger, setTrigger] = useState(false);

  const q = useQuery({
    queryKey: ["rel-entradas", depositanteId, inicio, fim, trigger],
    queryFn: async () => {
      const res = await authFetch(`/api/relatorios/entradas?depositanteId=${depositanteId}&dataInicio=${inicio}&dataFim=${fim}`);
      return res.json();
    },
    enabled: !!depositanteId && trigger,
  });

  const rows: any[] = (q.data as any)?.rows ?? [];
  const totalQtd = (q.data as any)?.totalQtd ?? 0;

  // Colunas conforme modelo de referência: Cliente|GEM|NF|Data|Código|Descrição|Qtd.Vol|Qtd.Fração|Peso Líq.|Peso Brt.|Estoque
  const COLS_PDF = ["Cliente", "GEM", "NF", "Data", "Código", "Descrição", "Qtd. Vol", "Qtd. Fração", "Peso Líq.", "Peso Brt.", "Estoque"];
  const toRow = (r: any) => [
    nomeDepositante,
    r.nfeNumero ? String(r.nfeNumero).padStart(10, "0") : "—",
    r.nfeNumero ?? r.motivo ?? "—",
    r.createdAt ? new Date(r.createdAt).toLocaleDateString("pt-BR") : "—",
    r.produtoCodigo ?? "—",
    r.produtoDescricao ?? "—",
    fmtNum(r.quantidade ?? 0),
    fmtNum(r.quantidade ?? 0),
    `${Number(r.quantidade ?? 0).toFixed(3)}`,
    `${(Number(r.quantidade ?? 0) * 1.01).toFixed(3)}`,
    r.produtoUnidade ?? "—",
  ];

  const pdfExport = () => {
    makePdf(
      "Relatório de Entradas de Mercadorias",
      `${nomeDepositante}  ·  Período de ${inicio} a ${fim}  ·  Análise por: Produto + GEM`,
      COLS_PDF,
      rows.map(toRow),
      `entradas-${nomeDepositante.replace(/\s+/g, "-")}-${inicio}-${fim}.pdf`
    );
  };
  const csvExport = () => {
    makeCsv(
      COLS_PDF,
      rows.map(toRow),
      `entradas-${nomeDepositante.replace(/\s+/g, "-")}-${inicio}-${fim}.csv`
    );
  };

  return (
    <>
      <FilterBar>
        <DateRange inicio={inicio} fim={fim} onInicioChange={v => { setInicio(v); setTrigger(false); }} onFimChange={v => { setFim(v); setTrigger(false); }} />
        <GerarBtn onClick={() => { setTrigger(true); }} loading={q.isFetching} />
        {rows.length > 0 && <ExportBtns onPdf={pdfExport} onExcel={csvExport} />}
        {rows.length > 0 && (
          <div className="ml-auto flex gap-4 text-xs text-gray-500">
            <span>Qtd total: <strong className="text-green-600">{fmtNum(totalQtd)}</strong></span>
            <span>{rows.length} registros</span>
          </div>
        )}
      </FilterBar>
      <div>
        {!trigger && <EmptyState icon={ArrowDown} msg="Selecione o período e clique em Gerar" />}
        {trigger && q.isLoading && <LoadingState />}
        {trigger && !q.isLoading && (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <TableHead cols={["Cliente", "GEM", "NF", "Data", "Código", "Descrição", "Qtd. Vol", "Qtd. Fração", "Peso Líq.", "Peso Brt.", "Estoque"]} />
                <tbody>
                  {rows.length === 0 ? <tr><td colSpan={11} className="text-center py-10 text-gray-400">Nenhuma entrada no período</td></tr>
                    : rows.map((r: any) => {
                      const gem = r.nfeNumero ? String(r.nfeNumero).padStart(10, "0") : "—";
                      const pesoLiq = Number(r.quantidade ?? 0).toFixed(3);
                      const pesoBrt = (Number(r.quantidade ?? 0) * 1.01).toFixed(3);
                      return (
                        <tr key={r.id} className="border-t border-gray-50 dark:border-gray-800 hover:bg-green-50/30 dark:hover:bg-green-900/5">
                          <td className="px-3 py-2 text-xs text-gray-700 dark:text-gray-300 max-w-36 truncate" title={nomeDepositante}>{nomeDepositante}</td>
                          <td className="px-3 py-2 font-mono text-xs text-gray-500 whitespace-nowrap">{gem}</td>
                          <td className="px-3 py-2 text-xs text-blue-600 dark:text-blue-400 whitespace-nowrap">{r.nfeNumero ?? r.motivo ?? "—"}</td>
                          <td className="px-3 py-2 font-mono text-xs text-gray-500 whitespace-nowrap">
                            {r.createdAt ? new Date(r.createdAt).toLocaleDateString("pt-BR") : "—"}
                          </td>
                          <td className="px-3 py-2 font-mono text-xs text-gray-500">{r.produtoCodigo ?? "—"}</td>
                          <td className="px-3 py-2 font-medium text-gray-900 dark:text-white max-w-60 truncate" title={r.produtoDescricao}>{r.produtoDescricao ?? "—"}</td>
                          <td className="px-3 py-2 font-semibold text-green-600 text-right">{fmtNum(r.quantidade ?? 0)}</td>
                          <td className="px-3 py-2 text-gray-600 text-right">{fmtNum(r.quantidade ?? 0)}</td>
                          <td className="px-3 py-2 text-gray-600 text-right font-mono text-xs">{pesoLiq}</td>
                          <td className="px-3 py-2 text-gray-600 text-right font-mono text-xs">{pesoBrt}</td>
                          <td className="px-3 py-2 text-xs text-gray-500">{r.produtoUnidade ?? "—"}</td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>
          )}
      </div>
    </>
  );
}

// ─── Relatório Entradas por Notas ─────────────────────────────────────────────
function RelatorioEntradasPorNotas({ depositanteId, nomeDepositante }: { depositanteId: number; nomeDepositante: string }) {
  const [inicio, setInicio] = useState(getFirstDayOfMonth());
  const [fim, setFim] = useState(getTodayStr());
  const [trigger, setTrigger] = useState(false);
  const [expanded, setExpanded] = useState<number | null>(null);

  const q = useQuery({
    queryKey: ["rel-entradas-notas", depositanteId, inicio, fim, trigger],
    queryFn: async () => {
      const res = await authFetch(`/api/relatorios/entradas-por-notas?depositanteId=${depositanteId}&dataInicio=${inicio}&dataFim=${fim}`);
      return res.json();
    },
    enabled: !!depositanteId && trigger,
  });

  const notas: any[] = (q.data as any)?.notas ?? [];
  const totalGeral = (q.data as any)?.totalGeral ?? 0;

  const pdfExport = () => {
    const rows: any[] = [];
    notas.forEach(n => {
      const gem = String(n.numero ?? "").padStart(10, "0");
      const entrada = n.createdAt ? new Date(n.createdAt).toLocaleDateString("pt-BR") : "—";
      n.itens?.forEach((i: any) => {
        rows.push([n.numero ?? "—", gem, entrada, i.produtoCodigo ?? "—", i.produtoDescricao ?? "—", nomeDepositante, fmtNum(i.quantidade)]);
      });
    });
    makePdf("Relatório de Entradas por Notas Fiscais", `${nomeDepositante}  ·  ${inicio} a ${fim}`,
      ["NF", "GEM", "Entrada", "Código", "Descrição", "Estoque", "Total"], rows,
      `entradas-notas-${nomeDepositante.replace(/\s+/g, "-")}-${inicio}-${fim}.pdf`);
  };
  const csvExportNotas = () => {
    const rows: any[] = [];
    notas.forEach(n => {
      const gem = String(n.numero ?? "").padStart(10, "0");
      const entrada = n.createdAt ? new Date(n.createdAt).toLocaleDateString("pt-BR") : "";
      n.itens?.forEach((i: any) => {
        rows.push([n.numero ?? "", gem, entrada, i.produtoCodigo ?? "", i.produtoDescricao ?? "", nomeDepositante, i.quantidade ?? 0]);
      });
    });
    makeCsv(["NF", "GEM", "Entrada", "Código", "Descrição", "Estoque", "Total"], rows,
      `entradas-notas-${nomeDepositante.replace(/\s+/g, "-")}-${inicio}-${fim}.csv`);
  };

  return (
    <>
      <FilterBar>
        <DateRange inicio={inicio} fim={fim} onInicioChange={v => { setInicio(v); setTrigger(false); }} onFimChange={v => { setFim(v); setTrigger(false); }} />
        <GerarBtn onClick={() => setTrigger(true)} loading={q.isFetching} />
        {notas.length > 0 && <ExportBtns onPdf={pdfExport} onExcel={csvExportNotas} />}
        {notas.length > 0 && (
          <div className="ml-auto text-xs text-gray-500 flex gap-4">
            <span>{notas.length} notas</span>
            <span>Total geral: <strong className="text-orange-600">{fmt(totalGeral)}</strong></span>
          </div>
        )}
      </FilterBar>
      <div>
        {!trigger && <EmptyState icon={ClipboardText} msg="Selecione o período e clique em Gerar" />}
        {trigger && q.isLoading && <LoadingState />}
        {trigger && !q.isLoading && notas.length === 0 && <EmptyState icon={ClipboardText} msg="Nenhuma nota de entrada no período" />}
        {trigger && !q.isLoading && notas.length > 0 && (
              <div className="divide-y divide-gray-100 dark:divide-gray-800">
                {notas.map((n: any) => (
                  <div key={n.id}>
                    <button onClick={() => setExpanded(expanded === n.id ? null : n.id)}
                      className="w-full flex items-center justify-between px-5 py-3 bg-gray-50 dark:bg-gray-800/40 hover:bg-gray-100 dark:hover:bg-gray-800 text-left transition-colors">
                      <div className="flex items-center gap-3">
                        <span className="font-mono text-xs bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300 px-2 py-0.5 rounded">NF {n.numero ?? "—"}</span>
                        <span className="font-medium text-sm text-gray-900 dark:text-white">{n.emitenteNome ?? "Sem emitente"}</span>
                        <span className={`text-xs px-1.5 py-0.5 rounded ${n.status === "conferida" ? "bg-green-100 text-green-700" : n.status === "pendente" ? "bg-yellow-100 text-yellow-700" : "bg-gray-100 text-gray-600"}`}>{n.status}</span>
                      </div>
                      <div className="flex items-center gap-4 text-xs text-gray-500 shrink-0 ml-4">
                        <span>{n.qtdLinhas} itens · {fmtNum(n.totalItens)} un</span>
                        <span className="font-bold text-orange-600">{fmt(n.totalValor)}</span>
                        <span>{n.createdAt ? new Date(n.createdAt).toLocaleDateString("pt-BR") : "—"}</span>
                        <span className={`text-gray-400 transition-transform ${expanded === n.id ? "rotate-180" : ""}`}>▼</span>
                      </div>
                    </button>
                    {expanded === n.id && (
                      <div className="overflow-x-auto bg-white dark:bg-gray-900">
                        <table className="w-full text-xs">
                          <TableHead cols={["NF", "GEM", "Entrada", "Código", "Descrição", "Estoque", "Total"]} />
                          <tbody>
                            {n.itens?.map((i: any) => {
                              const gem = String(n.numero ?? "").padStart(10, "0");
                              const entrada = n.createdAt ? new Date(n.createdAt).toLocaleDateString("pt-BR") : "—";
                              return (
                                <tr key={i.id} className="border-t border-gray-50 dark:border-gray-800 hover:bg-gray-50/50">
                                  <td className="px-3 py-2 font-mono text-blue-600">{n.numero ?? "—"}</td>
                                  <td className="px-3 py-2 font-mono text-gray-500">{gem}</td>
                                  <td className="px-3 py-2 text-gray-500 whitespace-nowrap">{entrada}</td>
                                  <td className="px-3 py-2 font-mono text-gray-500">{i.produtoCodigo ?? "—"}</td>
                                  <td className="px-3 py-2 font-medium text-gray-900 dark:text-white max-w-52 truncate">{i.produtoDescricao ?? "—"}</td>
                                  <td className="px-3 py-2 text-gray-500">{nomeDepositante}</td>
                                  <td className="px-3 py-2 font-semibold text-green-600 text-right">{fmtNum(i.quantidade)}</td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
      </div>
    </>
  );
}

// ─── Relatório Estoque por Posição ────────────────────────────────────────────
function RelatorioEstoquePorPosicao({ depositanteId, nomeDepositante }: { depositanteId: number; nomeDepositante: string }) {
  const [trigger, setTrigger] = useState(false);

  const q = useQuery({
    queryKey: ["rel-estoque-posicao", depositanteId, trigger],
    queryFn: async () => {
      const res = await authFetch(`/api/relatorios/estoque-por-posicao?depositanteId=${depositanteId}`);
      return res.json();
    },
    enabled: !!depositanteId && trigger,
  });

  const posicoes: any[] = (q.data as any)?.posicoes ?? [];
  const totalPosicoes = (q.data as any)?.totalPosicoes ?? 0;
  const ocupadas = (q.data as any)?.ocupadas ?? 0;
  const totalQtd = (q.data as any)?.totalQtd ?? 0;
  const totalValor = (q.data as any)?.totalValor ?? 0;

  const pdfExport = () => {
    makePdf("Relatório de Estoque por Posição", nomeDepositante,
      ["Endereço", "Rua", "Coluna", "Nível", "Produto", "Un", "Categoria", "Qtd", "Capacidade", "Valor"],
      posicoes.map(p => [
        p.endereco, p.rua, p.coluna, p.nivel,
        p.produtoDescricao ?? "—", p.produtoUnidade ?? "—", p.produtoCategoria ?? "—",
        fmtNum(p.quantidade ?? 0), p.capacidade ? fmtNum(p.capacidade) : "—",
        fmt((p.quantidade ?? 0) * (p.precoCompra ?? 0))
      ]),
      `estoque-posicao-${nomeDepositante.replace(/\s+/g, "-")}-${getTodayStr()}.pdf`);
  };
  const csvExport = () => {
    makeCsv(["Endereço", "Rua", "Coluna", "Nível", "Produto", "Código", "Un", "Categoria", "Qtd", "Capacidade", "P. Compra", "Valor"],
      posicoes.map(p => [
        p.endereco, p.rua, p.coluna, p.nivel,
        p.produtoDescricao ?? "", p.produtoCodigo ?? "", p.produtoUnidade ?? "", p.produtoCategoria ?? "",
        p.quantidade ?? 0, p.capacidade ?? "", p.precoCompra ?? 0, (p.quantidade ?? 0) * (p.precoCompra ?? 0)
      ]),
      `estoque-posicao-${nomeDepositante.replace(/\s+/g, "-")}-${getTodayStr()}.csv`);
  };

  return (
    <>
      <FilterBar>
        <GerarBtn onClick={() => setTrigger(true)} loading={q.isFetching} />
        {posicoes.length > 0 && <ExportBtns onPdf={pdfExport} onExcel={csvExport} />}
        {posicoes.length > 0 && (
          <div className="ml-auto flex gap-4 text-xs text-gray-500">
            <span>Posições: <strong>{totalPosicoes}</strong> (ocupadas: <strong className="text-orange-600">{ocupadas}</strong>)</span>
            <span>Total qtd: <strong>{fmtNum(totalQtd)}</strong></span>
            <span>Valor: <strong className="text-orange-600">{fmt(totalValor)}</strong></span>
          </div>
        )}
      </FilterBar>
      <div>
        {!trigger && <EmptyState icon={MapPin} msg="Clique em Gerar para ver estoque por posição" />}
        {trigger && q.isLoading && <LoadingState />}
        {trigger && !q.isLoading && (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <TableHead cols={["Endereço", "Rua", "Col.", "Nível", "Produto", "Código", "Un", "Categoria", "Qtd", "Capacidade", "Valor Custo"]} />
                <tbody>
                  {posicoes.length === 0 ? <tr><td colSpan={11} className="text-center py-10 text-gray-400">Nenhuma posição cadastrada</td></tr>
                    : posicoes.map((p: any) => (
                      <tr key={p.id} className={`border-t border-gray-50 dark:border-gray-800 hover:bg-purple-50/20 ${(p.quantidade ?? 0) === 0 ? "opacity-50" : ""}`}>
                        <td className="px-3 py-2 font-mono text-xs font-semibold text-purple-700 dark:text-purple-400">{p.endereco}</td>
                        <td className="px-3 py-2 text-xs text-gray-500">{p.rua}</td>
                        <td className="px-3 py-2 text-xs text-gray-500">{p.coluna}</td>
                        <td className="px-3 py-2 text-xs text-gray-500">{p.nivel}</td>
                        <td className="px-3 py-2 font-medium text-gray-900 dark:text-white max-w-48 truncate">{p.produtoDescricao ?? <span className="text-gray-300">Vazia</span>}</td>
                        <td className="px-3 py-2 font-mono text-xs text-gray-500">{p.produtoCodigo ?? "—"}</td>
                        <td className="px-3 py-2 text-xs text-gray-500">{p.produtoUnidade ?? "—"}</td>
                        <td className="px-3 py-2 text-xs text-gray-500">{p.produtoCategoria ?? "—"}</td>
                        <td className={`px-3 py-2 font-semibold ${(p.quantidade ?? 0) > 0 ? "text-green-600" : "text-gray-300"}`}>{fmtNum(p.quantidade ?? 0)}</td>
                        <td className="px-3 py-2 text-xs text-gray-500">{p.capacidade ? fmtNum(p.capacidade) : "—"}</td>
                        <td className="px-3 py-2 font-medium text-orange-600">{(p.quantidade ?? 0) > 0 ? fmt((p.quantidade ?? 0) * (p.precoCompra ?? 0)) : "—"}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          )}
      </div>
    </>
  );
}

// ─── Relatório Extrato por Cliente ────────────────────────────────────────────
function RelatorioExtratoCliente({ depositanteId, nomeDepositante }: { depositanteId: number; nomeDepositante: string }) {
  const [inicio, setInicio] = useState(getFirstDayOfMonth());
  const [fim, setFim] = useState(getTodayStr());
  const [trigger, setTrigger] = useState(false);

  const q = useQuery({
    queryKey: ["rel-extrato-cliente", depositanteId, inicio, fim, trigger],
    queryFn: async () => {
      const res = await authFetch(`/api/relatorios/extrato-movimentacao-cliente?depositanteId=${depositanteId}&dataInicio=${inicio}&dataFim=${fim}`);
      return res.json();
    },
    enabled: !!depositanteId && trigger,
  });

  const dias: any[] = (q.data as any)?.dias ?? [];
  const dep: any = (q.data as any)?.depositante;
  const totalEntVol = (q.data as any)?.totalEntradaVolume ?? 0;
  const totalSaiVol = (q.data as any)?.totalSaidaVolume ?? 0;

  const cols = ["Data","Saldo Volume","Qtde Ent. Volume","Qtde Saí. Volume","Saldo Final Volume",
    "Saldo Peso Líq.","Qtde Ent. Peso Líq.","Qtde Saí. Peso Líq.","Saldo Final Peso Líq.",
    "Saldo Peso Brt","Qtde Ent. Peso Brt","Qtde Saí. Peso Brt","Saldo Final Peso Brt"];

  const pdfExport = () => {
    makePdf("Extrato de Movimentação por Cliente", `${nomeDepositante}  ·  ${inicio} a ${fim}`, cols,
      dias.map(d => [
        d.data, fmtNum(d.saldoVolume), fmtNum(d.entradaVolume), fmtNum(d.saidaVolume), fmtNum(d.saldoFinalVolume),
        fmtNum(d.saldoPesoLiq), fmtNum(d.entradaPesoLiq), fmtNum(d.saidaPesoLiq), fmtNum(d.saldoFinalPesoLiq),
        fmtNum(d.saldoPesoBrt), fmtNum(d.entradaPesoBrt), fmtNum(d.saidaPesoBrt), fmtNum(d.saldoFinalPesoBrt)
      ]),
      `extrato-${nomeDepositante.replace(/\s+/g, "-")}-${inicio}-${fim}.pdf`);
  };
  const csvExport = () => {
    makeCsv(cols,
      dias.map(d => [
        d.data, d.saldoVolume, d.entradaVolume, d.saidaVolume, d.saldoFinalVolume,
        d.saldoPesoLiq, d.entradaPesoLiq, d.saidaPesoLiq, d.saldoFinalPesoLiq,
        d.saldoPesoBrt, d.entradaPesoBrt, d.saidaPesoBrt, d.saldoFinalPesoBrt
      ]),
      `extrato-${nomeDepositante.replace(/\s+/g, "-")}-${inicio}-${fim}.csv`);
  };

  return (
    <>
      <FilterBar>
        <DateRange inicio={inicio} fim={fim} onInicioChange={v => { setInicio(v); setTrigger(false); }} onFimChange={v => { setFim(v); setTrigger(false); }} />
        <GerarBtn onClick={() => setTrigger(true)} loading={q.isFetching} />
        {dias.length > 0 && <ExportBtns onPdf={pdfExport} onExcel={csvExport} />}
        {dias.length > 0 && (
          <div className="ml-auto flex gap-4 text-xs text-gray-500">
            <span>Ent.Volume: <strong className="text-green-600">{fmtNum(totalEntVol)}</strong></span>
            <span>Saí.Volume: <strong className="text-red-600">{fmtNum(totalSaiVol)}</strong></span>
            <span>{dias.length} dias</span>
          </div>
        )}
      </FilterBar>
      {dep && (
        <div className="px-5 py-2 bg-orange-50/50 dark:bg-orange-900/5 border-b border-orange-100 dark:border-orange-900/20 text-xs text-gray-600 dark:text-gray-400 flex gap-4">
          <span>Cliente: <strong className="text-gray-900 dark:text-white">{dep.nomeFantasia || dep.razaoSocial}</strong></span>
          {dep.cnpj && <span>CNPJ: <strong>{dep.cnpj}</strong></span>}
        </div>
      )}
      <div>
        {!trigger && <EmptyState icon={ArrowsLeftRight} msg="Selecione o período e clique em Gerar" />}
        {trigger && q.isLoading && <LoadingState />}
        {trigger && !q.isLoading && dias.length === 0 && <EmptyState icon={ArrowsLeftRight} msg="Sem movimentações no período" />}
        {trigger && !q.isLoading && dias.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <TableHead cols={cols} />
                <tbody>
                  {dias.map((d: any, idx: number) => (
                    <tr key={idx} className="border-t border-gray-50 dark:border-gray-800 hover:bg-gray-50/30">
                      <td className="px-3 py-2 font-mono text-gray-600 whitespace-nowrap">{d.data}</td>
                      <td className="px-3 py-2 text-right text-gray-700">{fmtNum(d.saldoVolume)}</td>
                      <td className="px-3 py-2 text-right text-green-600 font-medium">{fmtNum(d.entradaVolume)}</td>
                      <td className="px-3 py-2 text-right text-red-600 font-medium">{fmtNum(d.saidaVolume)}</td>
                      <td className="px-3 py-2 text-right font-bold text-gray-900 dark:text-white">{fmtNum(d.saldoFinalVolume)}</td>
                      <td className="px-3 py-2 text-right text-gray-700">{fmtNum(d.saldoPesoLiq)}</td>
                      <td className="px-3 py-2 text-right text-green-600">{fmtNum(d.entradaPesoLiq)}</td>
                      <td className="px-3 py-2 text-right text-red-600">{fmtNum(d.saidaPesoLiq)}</td>
                      <td className="px-3 py-2 text-right font-bold text-gray-900 dark:text-white">{fmtNum(d.saldoFinalPesoLiq)}</td>
                      <td className="px-3 py-2 text-right text-gray-700">{fmtNum(d.saldoPesoBrt)}</td>
                      <td className="px-3 py-2 text-right text-green-600">{fmtNum(d.entradaPesoBrt)}</td>
                      <td className="px-3 py-2 text-right text-red-600">{fmtNum(d.saidaPesoBrt)}</td>
                      <td className="px-3 py-2 text-right font-bold text-gray-900 dark:text-white">{fmtNum(d.saldoFinalPesoBrt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
      </div>
    </>
  );
}

// ─── Relatório Inventário Cíclico ─────────────────────────────────────────────
function RelatorioInventarioCiclico({ depositanteId, nomeDepositante }: { depositanteId: number; nomeDepositante: string }) {
  const [inicio, setInicio] = useState(getFirstDayOfMonth());
  const [fim, setFim] = useState(getTodayStr());
  const [trigger, setTrigger] = useState(false);
  const [expanded, setExpanded] = useState<number | null>(null);

  const q = useQuery({
    queryKey: ["rel-inventario-ciclico", depositanteId, inicio, fim, trigger],
    queryFn: async () => {
      const res = await authFetch(`/api/relatorios/inventario-ciclico?depositanteId=${depositanteId}&dataInicio=${inicio}&dataFim=${fim}`);
      return res.json();
    },
    enabled: !!depositanteId && trigger,
  });

  const inventarios: any[] = (q.data as any)?.inventarios ?? [];

  const pdfExport = () => {
    const rows: any[] = [];
    inventarios.forEach(inv => {
      rows.push([`${inv.nome} (${inv.tipo}) — ${inv.status}`, `${inv.totalItens} itens`, `${inv.comDiferenca} dif.`, "", "", "", fmt(inv.valorDiferenca)]);
      inv.itens?.forEach((i: any) => {
        rows.push(["", i.produtoCodigo ?? "—", i.produtoDescricao ?? "—", i.produtoUnidade ?? "—",
          fmtNum(i.quantidadeSistema ?? 0), fmtNum(i.quantidadeContada ?? 0),
          fmtNum(i.diferenca ?? 0)]);
      });
    });
    makePdf("Relatório de Inventário Cíclico", `${nomeDepositante}  ·  ${inicio} a ${fim}`,
      ["Inventário", "Código", "Produto", "Un", "Qtd Sistema", "Qtd Contada", "Diferença"],
      rows, `inventario-ciclico-${nomeDepositante.replace(/\s+/g, "-")}-${inicio}-${fim}.pdf`);
  };

  return (
    <>
      <FilterBar>
        <DateRange inicio={inicio} fim={fim} onInicioChange={v => { setInicio(v); setTrigger(false); }} onFimChange={v => { setFim(v); setTrigger(false); }} />
        <GerarBtn onClick={() => setTrigger(true)} loading={q.isFetching} />
        {inventarios.length > 0 && <ExportBtns onPdf={pdfExport} onExcel={() => { }} />}
        {inventarios.length > 0 && (
          <div className="ml-auto text-xs text-gray-500">{inventarios.length} inventários</div>
        )}
      </FilterBar>
      <div>
        {!trigger && <EmptyState icon={ListChecks} msg="Selecione o período e clique em Gerar" />}
        {trigger && q.isLoading && <LoadingState />}
        {trigger && !q.isLoading && inventarios.length === 0 && <EmptyState icon={ListChecks} msg="Nenhum inventário no período" />}
        {trigger && !q.isLoading && inventarios.length > 0 && (
              <div className="divide-y divide-gray-100 dark:divide-gray-800">
                {inventarios.map((inv: any) => (
                  <div key={inv.id}>
                    <button onClick={() => setExpanded(expanded === inv.id ? null : inv.id)}
                      className="w-full flex items-center justify-between px-5 py-3 bg-gray-50 dark:bg-gray-800/40 hover:bg-gray-100 text-left transition-colors">
                      <div className="flex items-center gap-3">
                        <span className={`text-xs px-2 py-0.5 rounded font-medium ${inv.status === "encerrado" ? "bg-green-100 text-green-700" : inv.status === "aberto" ? "bg-yellow-100 text-yellow-700" : "bg-gray-100 text-gray-600"}`}>{inv.status}</span>
                        <span className="font-semibold text-sm text-gray-900 dark:text-white">{inv.nome}</span>
                        <span className="text-xs text-gray-400">{inv.tipo}</span>
                      </div>
                      <div className="flex items-center gap-4 text-xs text-gray-500 shrink-0 ml-4">
                        <span>{inv.totalItens} itens · {inv.contados} contados</span>
                        {inv.comDiferenca > 0 && <span className="text-red-500 font-semibold">{inv.comDiferenca} com diferença</span>}
                        <span className={`font-bold ${inv.valorDiferenca !== 0 ? "text-red-600" : "text-gray-500"}`}>{fmt(Math.abs(inv.valorDiferenca))}</span>
                        <span>{inv.createdAt ? new Date(inv.createdAt).toLocaleDateString("pt-BR") : "—"}</span>
                        <span className={`text-gray-400 transition-transform ${expanded === inv.id ? "rotate-180" : ""}`}>▼</span>
                      </div>
                    </button>
                    {expanded === inv.id && (
                      <div className="overflow-x-auto bg-white dark:bg-gray-900">
                        <table className="w-full text-xs">
                          <TableHead cols={["Código", "Produto", "Un", "Categoria", "Qtd Sistema", "Qtd Contada", "Diferença", "Valor Dif.", "Ajustado"]} />
                          <tbody>
                            {inv.itens?.map((i: any) => (
                              <tr key={i.id} className={`border-t border-gray-50 dark:border-gray-800 hover:bg-gray-50/50 ${(i.diferenca ?? 0) !== 0 ? "bg-red-50/20" : ""}`}>
                                <td className="px-3 py-2 font-mono text-gray-500">{i.produtoCodigo ?? "—"}</td>
                                <td className="px-3 py-2 font-medium text-gray-900 dark:text-white">{i.produtoDescricao ?? "—"}</td>
                                <td className="px-3 py-2 text-gray-500">{i.produtoUnidade ?? "—"}</td>
                                <td className="px-3 py-2 text-gray-500">{i.produtoCategoria ?? "—"}</td>
                                <td className="px-3 py-2 text-gray-700">{fmtNum(i.quantidadeSistema ?? 0)}</td>
                                <td className="px-3 py-2 font-semibold text-blue-600">{i.quantidadeContada !== null ? fmtNum(i.quantidadeContada) : <span className="text-gray-300">—</span>}</td>
                                <td className={`px-3 py-2 font-bold ${(i.diferenca ?? 0) > 0 ? "text-green-600" : (i.diferenca ?? 0) < 0 ? "text-red-600" : "text-gray-400"}`}>
                                  {(i.diferenca ?? 0) !== 0 ? `${(i.diferenca ?? 0) > 0 ? "+" : ""}${fmtNum(i.diferenca ?? 0)}` : "—"}
                                </td>
                                <td className={`px-3 py-2 font-medium ${(i.diferenca ?? 0) !== 0 ? "text-red-600" : "text-gray-400"}`}>
                                  {(i.diferenca ?? 0) !== 0 ? fmt(Math.abs((i.diferenca ?? 0) * (i.precoCompra ?? 0))) : "—"}
                                </td>
                                <td className="px-3 py-2">
                                  <span className={`px-1.5 py-0.5 rounded text-xs ${i.ajustado ? "bg-green-100 text-green-700" : "bg-gray-100 text-gray-500"}`}>{i.ajustado ? "Sim" : "Não"}</span>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
      </div>
    </>
  );
}

// ─── Relatório Saídas ─────────────────────────────────────────────────────────
function RelatorioSaidas({ depositanteId, nomeDepositante }: { depositanteId: number; nomeDepositante: string }) {
  const [inicio, setInicio] = useState(getFirstDayOfMonth());
  const [fim, setFim] = useState(getTodayStr());
  const [trigger, setTrigger] = useState(false);

  const q = useQuery({
    queryKey: ["rel-saidas", depositanteId, inicio, fim, trigger],
    queryFn: async () => {
      const res = await authFetch(`/api/relatorios/saidas?depositanteId=${depositanteId}&dataInicio=${inicio}&dataFim=${fim}`);
      return res.json();
    },
    enabled: !!depositanteId && trigger,
  });

  const rows: any[] = (q.data as any)?.rows ?? [];
  const totalQtd = (q.data as any)?.totalQtd ?? 0;
  const totalValor = (q.data as any)?.totalValor ?? 0;

  const pdfExport = () => {
    makePdf("Relatório de Saídas de Mercadorias", `${nomeDepositante}  ·  ${inicio} a ${fim}`,
      ["Cliente","GSM","Data","Código","Descrição","Qtd.Vol","Qtd.Fração","Peso Líq.","Peso Brt.","Nº Pedido/NF","NF Retorno","NF Entrada","Estoque"],
      rows.map(r => {
        const gsm = String(r.nfeNumero ?? "").padStart(10, "0");
        const data = r.createdAt ? new Date(r.createdAt).toLocaleDateString("pt-BR") : "—";
        const pesoLiq = Number(r.quantidade ?? 0).toFixed(3);
        const pesoBrt = (Number(r.quantidade ?? 0) * 1.01).toFixed(3);
        return [nomeDepositante, gsm, data, r.produtoCodigo ?? "—", r.produtoDescricao ?? "—",
          fmtNum(r.quantidade), fmtNum(r.quantidade), pesoLiq, pesoBrt,
          r.nfeNumero ?? "—", r.nfeEmitente ?? "—", r.nfeNumeroEntrada ?? "—", r.nomeDepositante ?? nomeDepositante];
      }),
      `saidas-${nomeDepositante.replace(/\s+/g, "-")}-${inicio}-${fim}.pdf`);
  };
  const csvExport = () => {
    makeCsv(["Cliente","GSM","Data","Código","Descrição","Qtd.Vol","Qtd.Fração","Peso Líq.","Peso Brt.","Nº Pedido/NF","NF Retorno","NF Entrada","Estoque"],
      rows.map(r => {
        const gsm = String(r.nfeNumero ?? "").padStart(10, "0");
        const data = r.createdAt ? new Date(r.createdAt).toLocaleDateString("pt-BR") : "";
        const pesoLiq = Number(r.quantidade ?? 0).toFixed(3);
        const pesoBrt = (Number(r.quantidade ?? 0) * 1.01).toFixed(3);
        return [nomeDepositante, gsm, data, r.produtoCodigo ?? "", r.produtoDescricao ?? "",
          r.quantidade ?? 0, r.quantidade ?? 0, pesoLiq, pesoBrt,
          r.nfeNumero ?? "", r.nfeEmitente ?? "", r.nfeNumeroEntrada ?? "", r.nomeDepositante ?? nomeDepositante];
      }),
      `saidas-${nomeDepositante.replace(/\s+/g, "-")}-${inicio}-${fim}.csv`);
  };

  return (
    <>
      <FilterBar>
        <DateRange inicio={inicio} fim={fim} onInicioChange={v => { setInicio(v); setTrigger(false); }} onFimChange={v => { setFim(v); setTrigger(false); }} />
        <GerarBtn onClick={() => setTrigger(true)} loading={q.isFetching} />
        {rows.length > 0 && <ExportBtns onPdf={pdfExport} onExcel={csvExport} />}
        {rows.length > 0 && (
          <div className="ml-auto flex gap-4 text-xs text-gray-500">
            <span>Qtd total: <strong className="text-red-600">{fmtNum(totalQtd)}</strong></span>
            <span>Valor total: <strong className="text-orange-600">{fmt(totalValor)}</strong></span>
            <span>{rows.length} registros</span>
          </div>
        )}
      </FilterBar>
      <div>
        {!trigger && <EmptyState icon={ArrowUp} msg="Selecione o período e clique em Gerar" />}
        {trigger && q.isLoading && <LoadingState />}
        {trigger && !q.isLoading && (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <TableHead cols={["Cliente","GSM","Data","Código","Descrição","Qtd.Vol","Qtd.Fração","Peso Líq.","Peso Brt.","Nº Pedido/NF","NF Retorno","NF Entrada","Estoque"]} />
                <tbody>
                  {rows.length === 0 ? <tr><td colSpan={13} className="text-center py-10 text-gray-400">Nenhuma saída no período</td></tr>
                    : rows.map((r: any) => {
                      const gsm = String(r.nfeNumero ?? "").padStart(10, "0");
                      const data = r.createdAt ? new Date(r.createdAt).toLocaleDateString("pt-BR") : "—";
                      const pesoLiq = Number(r.quantidade ?? 0).toFixed(3);
                      const pesoBrt = (Number(r.quantidade ?? 0) * 1.01).toFixed(3);
                      return (
                        <tr key={r.id} className="border-t border-gray-50 dark:border-gray-800 hover:bg-red-50/20 dark:hover:bg-red-900/5">
                          <td className="px-3 py-2 text-gray-700 max-w-32 truncate">{nomeDepositante}</td>
                          <td className="px-3 py-2 font-mono text-gray-500">{gsm}</td>
                          <td className="px-3 py-2 font-mono text-xs text-gray-500 whitespace-nowrap">{data}</td>
                          <td className="px-3 py-2 font-mono text-xs text-gray-500">{r.produtoCodigo ?? "—"}</td>
                          <td className="px-3 py-2 font-medium text-gray-900 dark:text-white max-w-44 truncate" title={r.produtoDescricao}>{r.produtoDescricao ?? "—"}</td>
                          <td className="px-3 py-2 font-semibold text-red-600 text-right">{fmtNum(r.quantidade)}</td>
                          <td className="px-3 py-2 text-gray-600 text-right">{fmtNum(r.quantidade)}</td>
                          <td className="px-3 py-2 text-gray-600 text-right font-mono">{pesoLiq}</td>
                          <td className="px-3 py-2 text-gray-600 text-right font-mono">{pesoBrt}</td>
                          <td className="px-3 py-2 text-blue-600">{r.nfeNumero ?? "—"}</td>
                          <td className="px-3 py-2 text-gray-500">{r.nfeEmitente ?? "—"}</td>
                          <td className="px-3 py-2 text-gray-500">{r.nfeNumeroEntrada ?? "—"}</td>
                          <td className="px-3 py-2 text-gray-500 max-w-32 truncate">{r.nomeDepositante ?? nomeDepositante}</td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>
          )}
      </div>
    </>
  );
}

// ─── Relatório Saldo na Data por Cliente ──────────────────────────────────────
function RelatorioSaldoDataCliente({ depositanteId, nomeDepositante }: { depositanteId: number; nomeDepositante: string }) {
  const [dataRef, setDataRef] = useState(getTodayStr());
  const [trigger, setTrigger] = useState(false);

  const q = useQuery({
    queryKey: ["rel-saldo-data", depositanteId, dataRef, trigger],
    queryFn: async () => {
      const res = await authFetch(`/api/relatorios/saldo-data-cliente?depositanteId=${depositanteId}&dataRef=${dataRef}`);
      return res.json();
    },
    enabled: !!depositanteId && trigger,
  });

  const itens: any[] = (q.data as any)?.itens ?? [];
  const dep: any = (q.data as any)?.depositante;
  const totalQtd = (q.data as any)?.totalQtd ?? 0;
  const totalValorCompra = (q.data as any)?.totalValorCompra ?? 0;
  const totalValorVenda = (q.data as any)?.totalValorVenda ?? 0;

  const pdfExport = () => {
    makePdf("Relatório de Saldo na Data por Cliente", `${nomeDepositante}  ·  Posição em ${dataRef}`,
      ["Cód.Prod.","Produto","Sld.Estoque","Emb.Estoque","Sld.Volume","Emb.Volume","Sld.Fração","Emb.Fração","Peso Líq.","Peso Bruto","Valor","Média Pallets"],
      itens.map(i => {
        const sld = Number(i.saldoNaData ?? 0);
        const pesoLiq = sld.toFixed(3);
        const pesoBruto = (sld * 1.01).toFixed(3);
        const valor = fmt(sld * Number(i.precoCompra ?? 0));
        const mediaPallets = (sld / 108).toFixed(2);
        return [i.codigo ?? "—", i.descricao ?? "—", fmtNum(sld), i.unidade ?? "—",
          fmtNum(sld), i.unidade ?? "—", fmtNum(sld), i.unidade ?? "—",
          pesoLiq, pesoBruto, valor, mediaPallets];
      }),
      `saldo-data-${nomeDepositante.replace(/\s+/g, "-")}-${dataRef}.pdf`);
  };
  const csvExport = () => {
    makeCsv(["Cód.Prod.","Produto","Sld.Estoque","Emb.Estoque","Sld.Volume","Emb.Volume","Sld.Fração","Emb.Fração","Peso Líq.","Peso Bruto","Valor","Média Pallets"],
      itens.map(i => {
        const sld = Number(i.saldoNaData ?? 0);
        return [i.codigo ?? "", i.descricao ?? "", sld, i.unidade ?? "",
          sld, i.unidade ?? "", sld, i.unidade ?? "",
          (sld).toFixed(3), (sld * 1.01).toFixed(3),
          sld * Number(i.precoCompra ?? 0), (sld / 108).toFixed(2)];
      }),
      `saldo-data-${nomeDepositante.replace(/\s+/g, "-")}-${dataRef}.csv`);
  };

  return (
    <>
      <FilterBar>
        <div className="flex items-center gap-2 text-sm">
          <CalendarBlank size={16} className="text-gray-400" />
          <span className="text-xs text-gray-500">Posição na data:</span>
          <input type="date" value={dataRef} onChange={e => { setDataRef(e.target.value); setTrigger(false); }}
            className="border border-gray-200 dark:border-gray-700 rounded-lg px-2 py-1.5 text-sm bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-400" />
        </div>
        <GerarBtn onClick={() => setTrigger(true)} loading={q.isFetching} />
        {itens.length > 0 && <ExportBtns onPdf={pdfExport} onExcel={csvExport} />}
        {itens.length > 0 && (
          <div className="ml-auto flex gap-4 text-xs text-gray-500">
            <span>Qtd total: <strong>{fmtNum(totalQtd)}</strong></span>
            <span>Custo: <strong className="text-orange-600">{fmt(totalValorCompra)}</strong></span>
            <span>Venda: <strong className="text-green-600">{fmt(totalValorVenda)}</strong></span>
            <span>{itens.length} produtos</span>
          </div>
        )}
      </FilterBar>
      {dep && (
        <div className="px-5 py-2 bg-teal-50/50 dark:bg-teal-900/5 border-b border-teal-100 dark:border-teal-900/20 text-xs text-gray-600 dark:text-gray-400 flex gap-4">
          <span>Cliente: <strong className="text-gray-900 dark:text-white">{dep.nomeFantasia || dep.razaoSocial}</strong></span>
          {dep.cnpj && <span>CNPJ: <strong>{dep.cnpj}</strong></span>}
          <span>Posição em: <strong className="text-teal-700 dark:text-teal-300">{dataRef}</strong></span>
        </div>
      )}
      <div>
        {!trigger && <EmptyState icon={CalendarBlank} msg="Selecione a data de referência e clique em Gerar" />}
        {trigger && q.isLoading && <LoadingState />}
        {trigger && !q.isLoading && (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <TableHead cols={["Cód.Prod.","Produto","Sld.Estoque","Emb.Estoque","Sld.Volume","Emb.Volume","Sld.Fração","Emb.Fração","Peso Líq.","Peso Bruto","Valor","Média Pallets"]} />
                <tbody>
                  {itens.length === 0 ? <tr><td colSpan={12} className="text-center py-10 text-gray-400">Sem estoque nesta data</td></tr>
                    : itens.map((i: any, idx: number) => {
                      const sld = Number(i.saldoNaData ?? 0);
                      const pesoLiq = sld.toFixed(3);
                      const pesoBruto = (sld * 1.01).toFixed(3);
                      const valor = fmt(sld * Number(i.precoCompra ?? 0));
                      const mediaPallets = (sld / 108).toFixed(2);
                      return (
                        <tr key={idx} className="border-t border-gray-50 dark:border-gray-800 hover:bg-teal-50/20">
                          <td className="px-3 py-2 font-mono text-gray-500">{i.codigo ?? "—"}</td>
                          <td className="px-3 py-2 font-medium text-gray-900 dark:text-white max-w-44 truncate">{i.descricao ?? "—"}</td>
                          <td className="px-3 py-2 font-bold text-teal-700 dark:text-teal-400 text-right">{fmtNum(sld)}</td>
                          <td className="px-3 py-2 text-gray-500">{i.unidade ?? "—"}</td>
                          <td className="px-3 py-2 font-semibold text-right text-gray-700">{fmtNum(sld)}</td>
                          <td className="px-3 py-2 text-gray-500">{i.unidade ?? "—"}</td>
                          <td className="px-3 py-2 text-right text-gray-700">{fmtNum(sld)}</td>
                          <td className="px-3 py-2 text-gray-500">{i.unidade ?? "—"}</td>
                          <td className="px-3 py-2 text-right font-mono text-gray-600">{pesoLiq}</td>
                          <td className="px-3 py-2 text-right font-mono text-gray-600">{pesoBruto}</td>
                          <td className="px-3 py-2 font-medium text-orange-600 text-right">{valor}</td>
                          <td className="px-3 py-2 text-right text-gray-500">{mediaPallets}</td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>
          )}
      </div>
    </>
  );
}

// ─── Relatório Valorizado (dentro de Armazém) ─────────────────────────────────
function RelatorioValorizado({ depositanteId, nomeDepositante }: { depositanteId: number; nomeDepositante: string }) {
  const [modoData, setModoData] = useState<"atual" | "retroativo">("atual");
  const [dataRef, setDataRef] = useState(getTodayStr());
  const [trigger, setTrigger] = useState(false); // aguarda clique em Gerar

  // Lista todos os depositantes para seleção
  const depQ = useQuery({
    queryKey: ["todos-depositantes-valorizado"],
    queryFn: async () => {
      const res = await authFetch("/api/depositantes");
      return res.json();
    },
  });
  const todosDepositantes: any[] = (depQ.data as any)?.depositantes ?? (Array.isArray(depQ.data) ? depQ.data : []);

  const [depSelecionadoId, setDepSelecionadoId] = useState<number>(depositanteId);
  const [depSelecionadoNome, setDepSelecionadoNome] = useState<string>(nomeDepositante);

  // Sincroniza quando depositante global muda
  useEffect(() => {
    setDepSelecionadoId(depositanteId);
    setDepSelecionadoNome(nomeDepositante);
  }, [depositanteId, nomeDepositante]);

  const url = modoData === "retroativo"
    ? `/api/relatorios/valorizado?depositanteId=${depSelecionadoId}&dataRef=${dataRef}`
    : `/api/relatorios/valorizado?depositanteId=${depSelecionadoId}`;

  const q = useQuery({
    queryKey: ["relatorio-valorizado-armazem", depSelecionadoId, modoData, modoData === "retroativo" ? dataRef : "atual", trigger],
    queryFn: async () => {
      const res = await authFetch(url);
      return res.json();
    },
    enabled: !!depSelecionadoId && trigger,
  });

  const itens: any[] = (q.data as any)?.itens ?? [];
  const totalCompra = (q.data as any)?.totalCompra ?? 0;
  const totalVenda = (q.data as any)?.totalVenda ?? 0;
  const dataRefRetornada = (q.data as any)?.dataRef;

  const subtitulo = dataRefRetornada
    ? `${depSelecionadoNome}  ·  Posição em ${dataRefRetornada}`
    : depSelecionadoNome;

  const pdfExport = () => {
    makePdf("Relatório Valorizado de Estoque", subtitulo,
      ["Código", "Produto", "Categoria", "Qtd", "P. Compra", "P. Venda", "Val. Custo", "Val. Venda", "Margem %"],
      itens.map(i => {
        const margem = i.precoCompra > 0 ? `${(((i.precoVenda - i.precoCompra) / i.precoCompra) * 100).toFixed(1)}%` : "—";
        return [i.codigo ?? "—", i.descricao ?? "—", i.categoria ?? "—",
          fmtNum(i.estoqueAtual ?? 0), i.precoCompra ? `R$ ${Number(i.precoCompra).toFixed(2)}` : "—",
          i.precoVenda ? `R$ ${Number(i.precoVenda).toFixed(2)}` : "—",
          fmt(i.valorEstoqueCompra ?? 0), fmt(i.valorEstoqueVenda ?? 0), margem];
      }),
      `valorizado-${depSelecionadoNome.replace(/\s+/g, "-")}-${dataRefRetornada ?? getTodayStr()}.pdf`);
  };
  const csvExport = () => {
    makeCsv(["Depositante", "Código", "Produto", "Categoria", "Qtd", "P. Compra", "P. Venda", "Val. Custo", "Val. Venda", "Margem %"],
      itens.map(i => {
        const margem = i.precoCompra > 0 ? `${(((i.precoVenda - i.precoCompra) / i.precoCompra) * 100).toFixed(1)}%` : "—";
        return [depSelecionadoNome, i.codigo ?? "", i.descricao ?? "", i.categoria ?? "",
          i.estoqueAtual ?? 0, i.precoCompra ?? 0, i.precoVenda ?? 0,
          i.valorEstoqueCompra ?? 0, i.valorEstoqueVenda ?? 0, margem];
      }),
      `valorizado-${depSelecionadoNome.replace(/\s+/g, "-")}-${dataRefRetornada ?? getTodayStr()}.csv`);
  };

  return (
    <>
      <FilterBar>
        {/* Seleção de depositante */}
        <div className="flex items-center gap-2 text-sm">
          <Buildings size={15} className="text-gray-400" />
          <span className="text-xs text-gray-500 whitespace-nowrap">Depositante:</span>
          <select
            value={depSelecionadoId}
            onChange={e => {
              const id = Number(e.target.value);
              const dep = todosDepositantes.find((d: any) => d.id === id);
              setDepSelecionadoId(id);
              setDepSelecionadoNome(dep?.nomeFantasia || dep?.razaoSocial || `#${id}`);
              setTrigger(false);
            }}
            className="border border-gray-200 dark:border-gray-700 rounded-lg px-2 py-1.5 text-sm bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-400 max-w-48"
          >
            {todosDepositantes.length === 0 && <option value={depositanteId}>{nomeDepositante}</option>}
            {todosDepositantes.map((d: any) => (
              <option key={d.id} value={d.id}>{d.nomeFantasia || d.razaoSocial || `#${d.id}`}</option>
            ))}
          </select>
        </div>

        {/* Modo data */}
        <div className="flex items-center gap-1 border border-gray-200 dark:border-gray-700 rounded-lg overflow-hidden text-xs">
          <button onClick={() => { setModoData("atual"); setTrigger(true); }}
            className={`px-3 py-1.5 font-medium transition-colors ${modoData === "atual" ? "bg-orange-500 text-white" : "bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-400 hover:bg-gray-50"}`}>
            Estoque Atual
          </button>
          <button onClick={() => { setModoData("retroativo"); setTrigger(false); }}
            className={`px-3 py-1.5 font-medium transition-colors ${modoData === "retroativo" ? "bg-orange-500 text-white" : "bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-400 hover:bg-gray-50"}`}>
            Data Retroativa
          </button>
        </div>

        {/* Datepicker — só aparece no modo retroativo */}
        {modoData === "retroativo" && (
          <div className="flex items-center gap-2 text-sm">
            <CalendarBlank size={15} className="text-gray-400" />
            <span className="text-xs text-gray-500">Posição em:</span>
            <input type="date" value={dataRef} onChange={e => { setDataRef(e.target.value); setTrigger(false); }}
              max={getTodayStr()}
              className="border border-gray-200 dark:border-gray-700 rounded-lg px-2 py-1.5 text-sm bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-400" />
          </div>
        )}

        <GerarBtn onClick={() => setTrigger(true)} loading={q.isFetching} />
        {itens.length > 0 && <ExportBtns onPdf={pdfExport} onExcel={csvExport} />}
        {itens.length > 0 && (
          <div className="ml-auto flex gap-4 text-xs text-gray-500">
            <span>Custo: <strong className="text-orange-600">{fmt(totalCompra)}</strong></span>
            <span>Venda: <strong className="text-green-600">{fmt(totalVenda)}</strong></span>
            <span>{itens.length} produtos</span>
          </div>
        )}
      </FilterBar>

      {/* Banner de data retroativa */}
      {dataRefRetornada && (
        <div className="px-5 py-2 bg-amber-50 dark:bg-amber-900/10 border-b border-amber-200 dark:border-amber-800 text-xs text-amber-700 dark:text-amber-400 flex items-center gap-2">
          <CalendarBlank size={13} />
          <span>Estoque valorizado calculado com base nas movimentações até <strong>{new Date(dataRefRetornada + "T12:00:00").toLocaleDateString("pt-BR")}</strong> — saldo histórico, não o estoque atual do cadastro.</span>
        </div>
      )}

      {!trigger && !q.data ? (
        <EmptyState icon={CurrencyDollar} msg="Selecione o depositante/data e clique em Gerar" />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <TableHead cols={["Código", "Produto", "Categoria", "Qtd", "P. Compra", "P. Venda", "Val. Custo", "Val. Venda", "Margem %"]} />
            <tbody>
              {q.isLoading ? <LoadingRow cols={9} />
                : itens.length === 0 ? <tr><td colSpan={9} className="text-center py-10 text-gray-400">Nenhum produto com saldo{dataRefRetornada ? ` em ${dataRefRetornada}` : ""}</td></tr>
                  : itens.map((i: any) => {
                    const margem = i.precoCompra > 0 ? ((i.precoVenda - i.precoCompra) / i.precoCompra * 100) : 0;
                    return (
                      <tr key={i.id} className="border-t border-gray-50 dark:border-gray-800 hover:bg-amber-50/20">
                        <td className="px-3 py-2 font-mono text-xs text-gray-500">{i.codigo ?? "—"}</td>
                        <td className="px-3 py-2 font-medium text-gray-900 dark:text-white max-w-52 truncate">{i.descricao ?? "—"}</td>
                        <td className="px-3 py-2 text-xs text-gray-500">{i.categoria ?? "—"}</td>
                        <td className="px-3 py-2 font-semibold text-right">{fmtNum(i.estoqueAtual ?? 0)}</td>
                        <td className="px-3 py-2 text-xs text-gray-600">{i.precoCompra ? `R$ ${Number(i.precoCompra).toFixed(2)}` : "—"}</td>
                        <td className="px-3 py-2 text-xs text-gray-600">{i.precoVenda ? `R$ ${Number(i.precoVenda).toFixed(2)}` : "—"}</td>
                        <td className="px-3 py-2 font-medium text-orange-600 text-right">{fmt(i.valorEstoqueCompra ?? 0)}</td>
                        <td className="px-3 py-2 font-medium text-green-600 text-right">{fmt(i.valorEstoqueVenda ?? 0)}</td>
                        <td className="px-3 py-2">
                          <span className={`text-xs font-semibold ${margem > 30 ? "text-green-600" : margem > 0 ? "text-yellow-600" : "text-gray-400"}`}>
                            {i.precoCompra > 0 ? `${margem.toFixed(1)}%` : "—"}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

// ─── KARDEX TAB ───────────────────────────────────────────────────────────────
function KardexTab({ depositanteId, nomeDepositante }: { depositanteId: number; nomeDepositante: string }) {
  const qc = useQueryClient();
  const [kardexModo, setKardexModo] = useState<"sintetico" | "analitico">("sintetico");
  const [kardexInicio, setKardexInicio] = useState(getFirstDayOfMonth());
  const [kardexFim, setKardexFim] = useState(getTodayStr());
  const [kardexBuscar, setKardexBuscar] = useState(false);
  const [kardexFiltroDesc, setKardexFiltroDesc] = useState("");
  const [kardexProdutoExpanded, setKardexProdutoExpanded] = useState<number | null>(null);

  const kardexQ = useQuery({
    queryKey: ["kardex", depositanteId, kardexInicio, kardexFim, kardexModo, kardexBuscar],
    queryFn: async () => {
      const res = await authFetch(
        `/api/relatorios/kardex?depositanteId=${depositanteId}&dataInicio=${kardexInicio}&dataFim=${kardexFim}&modo=${kardexModo}`);
      return res.json();
    },
    enabled: !!depositanteId && kardexBuscar,
  });

  const exportarKardexPdf = () => {
    const data = kardexQ.data as any;
    if (!data) return;
    const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
    const pageW = doc.internal.pageSize.getWidth();
    const titulo = `Kardex ${kardexModo === "sintetico" ? "Sintético" : "Analítico"}`;
    doc.setFontSize(16); doc.setFont("helvetica", "bold"); doc.setTextColor(234, 88, 12);
    doc.text(titulo, pageW / 2, 14, { align: "center" });
    doc.setFontSize(9); doc.setFont("helvetica", "normal"); doc.setTextColor(80, 80, 80);
    doc.text(`Depositante: ${nomeDepositante}   ·   Período: ${data.dataInicio} a ${data.dataFim}`, pageW / 2, 21, { align: "center" });
    doc.text(`Gerado em ${new Date().toLocaleDateString("pt-BR")}`, pageW / 2, 27, { align: "center" });
    if (kardexModo === "sintetico") {
      const linhas = (data.linhas ?? []).filter((l: any) => !kardexFiltroDesc || l.descricao?.toLowerCase().includes(kardexFiltroDesc.toLowerCase()));
      const body = linhas.map((l: any) => [
        l.codigo ?? "—", l.descricao ?? "—", l.unidade ?? "—", l.categoria ?? "—",
        fmtNum(l.saldoInicial), fmt(l.vlrSaldoInicial), fmtNum(l.qtdEntradas), fmt(l.vlrEntradas),
        fmtNum(l.qtdSaidas), fmt(l.vlrSaidas), fmtNum(l.saldoFinal), fmt(l.vlrSaldoFinal),
      ]);
      const t = data.totais ?? {};
      body.push(["", "TOTAIS", "", "", "", fmt(t.saldoInicial ?? 0), "", fmt(t.entradas ?? 0), "", fmt(t.saidas ?? 0), "", fmt(t.saldoFinal ?? 0)]);
      autoTable(doc, {
        startY: 32,
        head: [["Código", "Produto", "Un", "Categoria", "Saldo Ini Qtd", "Saldo Ini R$", "Ent Qtd", "Ent R$", "Saí Qtd", "Saí R$", "Saldo Fin Qtd", "Saldo Fin R$"]],
        body,
        styles: { fontSize: 7, cellPadding: 1.5 },
        headStyles: { fillColor: [234, 88, 12], textColor: 255, fontStyle: "bold" },
        alternateRowStyles: { fillColor: [255, 247, 237] },
      });
    } else {
      let y = 32;
      const grupos = (data.grupos ?? []).filter((g: any) => !kardexFiltroDesc || g.descricao?.toLowerCase().includes(kardexFiltroDesc.toLowerCase()));
      for (const g of grupos) {
        if (y > 170) { doc.addPage(); y = 15; }
        doc.setFontSize(9); doc.setFont("helvetica", "bold"); doc.setTextColor(40, 40, 40);
        doc.text(`${g.codigo} — ${g.descricao}  (Saldo inicial: ${fmtNum(g.saldoInicial)} | Saldo final: ${fmtNum(g.saldoFinal)})`, 10, y);
        y += 5;
        autoTable(doc, {
          startY: y,
          head: [["Data", "Hora", "Tipo", "Entrada", "Saída", "Saldo", "Pr. Unit.", "Valor", "Referência"]],
          body: g.lancamentos.map((l: any) => [
            l.data, l.hora, l.descricaoTipo,
            l.qtdEntrada > 0 ? fmtNum(l.qtdEntrada) : "—", l.qtdSaida > 0 ? fmtNum(l.qtdSaida) : "—",
            fmtNum(l.saldoCorrido), `R$ ${Number(l.valorUnitario).toFixed(2)}`, fmt(l.valorLancamento),
            l.nfeNumero ?? l.motivo ?? "—",
          ]),
          styles: { fontSize: 7, cellPadding: 1.2 },
          headStyles: { fillColor: [60, 60, 60], textColor: 255, fontStyle: "bold" },
          alternateRowStyles: { fillColor: [248, 248, 248] },
          margin: { left: 10, right: 10 },
        });
        y = (doc as any).lastAutoTable.finalY + 8;
      }
    }
    doc.save(`kardex-${kardexModo}-${nomeDepositante.replace(/\s+/g, "-")}-${kardexInicio}-${kardexFim}.pdf`);
  };

  const exportarKardexExcel = () => {
    const data = kardexQ.data as any;
    if (!data) return;
    let rows: any[] = [];
    let header: string[] = [];
    if (kardexModo === "sintetico") {
      header = ["Código", "Produto", "Unidade", "Categoria", "Saldo Ini Qtd", "Saldo Ini R$", "Entradas Qtd", "Entradas R$", "Saídas Qtd", "Saídas R$", "Saldo Fin Qtd", "Saldo Fin R$"];
      rows = (data.linhas ?? []).filter((l: any) => !kardexFiltroDesc || l.descricao?.toLowerCase().includes(kardexFiltroDesc.toLowerCase())).map((l: any) => [
        l.codigo ?? "", l.descricao ?? "", l.unidade ?? "", l.categoria ?? "",
        l.saldoInicial, l.vlrSaldoInicial, l.qtdEntradas, l.vlrEntradas, l.qtdSaidas, l.vlrSaidas, l.saldoFinal, l.vlrSaldoFinal
      ]);
    } else {
      header = ["Produto Código", "Produto Descrição", "Data", "Hora", "Tipo", "Entrada Qtd", "Saída Qtd", "Saldo", "Pr. Unit.", "Valor", "Referência"];
      for (const g of (data.grupos ?? []).filter((g: any) => !kardexFiltroDesc || g.descricao?.toLowerCase().includes(kardexFiltroDesc.toLowerCase()))) {
        for (const l of g.lancamentos) {
          rows.push([g.codigo, g.descricao, l.data, l.hora, l.descricaoTipo, l.qtdEntrada, l.qtdSaida, l.saldoCorrido, l.valorUnitario, l.valorLancamento, l.nfeNumero ?? l.motivo ?? ""]);
        }
      }
    }
    makeCsv(header, rows, `kardex-${kardexModo}-${nomeDepositante.replace(/\s+/g, "-")}-${kardexInicio}-${kardexFim}.csv`);
  };

  if (!depositanteId) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 py-20 text-gray-400">
        <Buildings size={48} className="opacity-40" />
        <p className="text-base font-medium">Nenhum depositante selecionado</p>
        <p className="text-sm text-gray-500">Selecione um depositante no menu lateral para gerar o Kardex.</p>
      </div>
    );
  }

  return (
    <div className="bg-white dark:bg-gray-900 rounded-xl shadow-sm border border-gray-100 dark:border-gray-800 overflow-hidden">
      {/* Header */}
      <div className="px-5 py-4 border-b border-gray-100 dark:border-gray-800">
        <div className="flex items-center gap-3 mb-3 flex-wrap">
          <div className="flex items-center gap-2">
            <Table size={18} className="text-orange-500" />
            <span className="font-semibold text-gray-900 dark:text-white text-base">Relatório Kardex</span>
          </div>
          <span className="text-xs text-gray-400">Controle de movimentações por produto no período</span>
        </div>
        <div className="flex items-center gap-3 flex-wrap">
          {/* Modo */}
          <div className="flex rounded-lg overflow-hidden border border-gray-200 dark:border-gray-700 text-sm">
            <button onClick={() => { setKardexModo("sintetico"); setKardexBuscar(false); }}
              className={`px-3 py-1.5 font-medium transition-colors ${kardexModo === "sintetico" ? "bg-orange-500 text-white" : "text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-800"}`}>
              Sintético
            </button>
            <button onClick={() => { setKardexModo("analitico"); setKardexBuscar(false); }}
              className={`px-3 py-1.5 font-medium transition-colors ${kardexModo === "analitico" ? "bg-orange-500 text-white" : "text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-800"}`}>
              Analítico
            </button>
          </div>
          <DateRange inicio={kardexInicio} fim={kardexFim}
            onInicioChange={v => { setKardexInicio(v); setKardexBuscar(false); }}
            onFimChange={v => { setKardexFim(v); setKardexBuscar(false); }} />
          {/* Busca produto */}
          <div className="flex items-center gap-1.5 border border-gray-200 dark:border-gray-700 rounded-lg px-2 py-1.5 bg-white dark:bg-gray-800">
            <MagnifyingGlass size={14} className="text-gray-400" />
            <input type="text" placeholder="Filtrar produto..." value={kardexFiltroDesc}
              onChange={e => setKardexFiltroDesc(e.target.value)}
              className="text-sm bg-transparent outline-none text-gray-900 dark:text-white w-36 placeholder:text-gray-400" />
          </div>
          <button onClick={() => { setKardexBuscar(true); qc.invalidateQueries({ queryKey: ["kardex"] }); }}
            className="flex items-center gap-2 px-4 py-1.5 bg-orange-500 hover:bg-orange-600 text-white text-sm font-medium rounded-lg transition-colors">
            <ArrowsDownUp size={15} /> Gerar Kardex
          </button>
          {kardexQ.data && (
            <>
              <button onClick={exportarKardexExcel}
                className="flex items-center gap-1.5 px-3 py-1.5 border border-green-200 dark:border-green-800 text-green-700 dark:text-green-400 bg-green-50 dark:bg-green-900/10 hover:bg-green-100 rounded-lg text-sm font-medium">
                <FileXls size={14} /> Excel
              </button>
              <button onClick={exportarKardexPdf}
                className="flex items-center gap-1.5 px-3 py-1.5 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-400 bg-red-50 dark:bg-red-900/10 hover:bg-red-100 rounded-lg text-sm font-medium">
                <FilePdf size={14} /> PDF
              </button>
            </>
          )}
        </div>
      </div>

      {/* Conteúdo */}
      {!kardexBuscar ? (
        <EmptyState icon={Table} msg="Selecione o período e clique em Gerar Kardex" />
      ) : kardexQ.isLoading ? (
        <div className="flex items-center justify-center py-12 text-gray-400 text-sm gap-2">
          <div className="w-4 h-4 border-2 border-orange-400 border-t-transparent rounded-full animate-spin" /> Carregando movimentações...
        </div>
      ) : kardexQ.isError ? (
        <div className="flex items-center justify-center py-10 text-red-500 text-sm">Erro ao carregar Kardex.</div>
      ) : kardexModo === "sintetico" ? (
        (() => {
          const data = kardexQ.data as any;
          const linhas = (data?.linhas ?? []).filter((l: any) =>
            !kardexFiltroDesc || l.descricao?.toLowerCase().includes(kardexFiltroDesc.toLowerCase())
          );
          const t = data?.totais ?? {};
          return (
            <div className="overflow-x-auto">
              <div className="px-5 py-2 text-xs text-gray-400 bg-gray-50 dark:bg-gray-800/60 border-b border-gray-100 dark:border-gray-800 flex items-center gap-4">
                <span>Período: <strong className="text-gray-700 dark:text-gray-300">{data?.dataInicio} a {data?.dataFim}</strong></span>
                <span>Produtos: <strong className="text-gray-700 dark:text-gray-300">{linhas.length}</strong></span>
                <span>Saldo Final: <strong className="text-orange-600">{fmt(t.saldoFinal ?? 0)}</strong></span>
              </div>
              <table className="w-full text-sm">
                <TableHead cols={["Código", "Produto", "Un", "Categoria", "Saldo Inicial", "R$ Inicial", "Entradas Qtd", "Entradas R$", "Saídas Qtd", "Saídas R$", "Saldo Final", "R$ Final"]} />
                <tbody>
                  {linhas.length === 0 ? (
                    <tr><td colSpan={12} className="text-center py-8 text-gray-400 text-sm">Nenhuma movimentação no período</td></tr>
                  ) : (
                    <>
                      {linhas.map((l: any) => (
                        <tr key={l.produtoId} className="border-t border-gray-50 dark:border-gray-800 hover:bg-gray-50/50">
                          <td className="px-3 py-2 font-mono text-xs text-gray-500">{l.codigo ?? "—"}</td>
                          <td className="px-3 py-2 font-medium text-gray-900 dark:text-white max-w-48 truncate">{l.descricao}</td>
                          <td className="px-3 py-2 text-xs text-gray-500">{l.unidade ?? "UN"}</td>
                          <td className="px-3 py-2 text-xs text-gray-500">{l.categoria ?? "—"}</td>
                          <td className="px-3 py-2 text-gray-700 dark:text-gray-300">{fmtNum(l.saldoInicial)}</td>
                          <td className="px-3 py-2 text-gray-600 text-xs">{fmt(l.vlrSaldoInicial)}</td>
                          <td className="px-3 py-2 font-semibold text-green-600">{l.qtdEntradas > 0 ? fmtNum(l.qtdEntradas) : <span className="text-gray-300">—</span>}</td>
                          <td className="px-3 py-2 text-green-600 text-xs">{l.qtdEntradas > 0 ? fmt(l.vlrEntradas) : <span className="text-gray-300">—</span>}</td>
                          <td className="px-3 py-2 font-semibold text-red-500">{l.qtdSaidas > 0 ? fmtNum(l.qtdSaidas) : <span className="text-gray-300">—</span>}</td>
                          <td className="px-3 py-2 text-red-500 text-xs">{l.qtdSaidas > 0 ? fmt(l.vlrSaidas) : <span className="text-gray-300">—</span>}</td>
                          <td className="px-3 py-2 font-bold text-gray-900 dark:text-white">{fmtNum(l.saldoFinal)}</td>
                          <td className="px-3 py-2 font-semibold text-orange-600">{fmt(l.vlrSaldoFinal)}</td>
                        </tr>
                      ))}
                      <tr className="border-t-2 border-orange-200 bg-orange-50/40 font-bold">
                        <td colSpan={4} className="px-3 py-2 text-xs font-bold text-gray-700 uppercase">Totais</td>
                        <td className="px-3 py-2"></td>
                        <td className="px-3 py-2 text-xs">{fmt(t.saldoInicial ?? 0)}</td>
                        <td className="px-3 py-2 text-green-600"></td>
                        <td className="px-3 py-2 text-green-600 text-xs">{fmt(t.entradas ?? 0)}</td>
                        <td className="px-3 py-2 text-red-500"></td>
                        <td className="px-3 py-2 text-red-500 text-xs">{fmt(t.saidas ?? 0)}</td>
                        <td className="px-3 py-2"></td>
                        <td className="px-3 py-2 text-orange-600">{fmt(t.saldoFinal ?? 0)}</td>
                      </tr>
                    </>
                  )}
                </tbody>
              </table>
            </div>
          );
        })()
      ) : (
        (() => {
          const data = kardexQ.data as any;
          const grupos = (data?.grupos ?? []).filter((g: any) =>
            !kardexFiltroDesc || g.descricao?.toLowerCase().includes(kardexFiltroDesc.toLowerCase())
          );
          return (
            <div className="divide-y divide-gray-100 dark:divide-gray-800">
              {grupos.length === 0 ? (
                <EmptyState icon={Table} msg="Nenhuma movimentação no período" />
              ) : grupos.map((g: any) => (
                <div key={g.produtoId}>
                  <button onClick={() => setKardexProdutoExpanded(kardexProdutoExpanded === g.produtoId ? null : g.produtoId)}
                    className="w-full flex items-center justify-between px-5 py-3 bg-gray-50 dark:bg-gray-800/60 hover:bg-gray-100 text-left transition-colors">
                    <div className="flex items-center gap-3 flex-wrap">
                      <span className="font-mono text-xs text-gray-500 bg-gray-200 dark:bg-gray-700 px-2 py-0.5 rounded">{g.codigo}</span>
                      <span className="font-semibold text-gray-900 dark:text-white text-sm">{g.descricao}</span>
                      <span className="text-xs text-gray-500 bg-gray-100 dark:bg-gray-700 px-2 py-0.5 rounded">{g.unidade ?? "UN"}</span>
                    </div>
                    <div className="flex items-center gap-4 text-xs ml-4 shrink-0">
                      <span className="text-gray-500">Abertura: <strong>{fmtNum(g.saldoInicial)}</strong></span>
                      <span className="text-green-600 font-semibold">+{fmtNum(g.lancamentos.reduce((a: number, l: any) => a + l.qtdEntrada, 0))} ent</span>
                      <span className="text-red-500 font-semibold">-{fmtNum(g.lancamentos.reduce((a: number, l: any) => a + l.qtdSaida, 0))} saí</span>
                      <span className="text-orange-600 font-bold">Saldo: {fmtNum(g.saldoFinal)}</span>
                      <span className="text-gray-400">{g.lancamentos.length} lançamentos</span>
                      <span className={`text-gray-400 transition-transform ${kardexProdutoExpanded === g.produtoId ? "rotate-180" : ""}`}>▼</span>
                    </div>
                  </button>
                  {kardexProdutoExpanded === g.produtoId && (
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead className="bg-gray-800 text-white">
                          <tr>{["Data", "Hora", "Tipo", "Entrada", "Saída", "Saldo", "Pr. Unit.", "Valor", "NF / Motivo"].map(h => (
                            <th key={h} className="px-3 py-2 text-left font-medium whitespace-nowrap">{h}</th>
                          ))}</tr>
                        </thead>
                        <tbody>
                          <tr className="bg-blue-50/60 border-b border-blue-100">
                            <td colSpan={2} className="px-3 py-1.5 text-blue-700 font-semibold">Saldo Abertura</td>
                            <td className="px-3 py-1.5 text-blue-600 italic">abertura</td>
                            <td className="px-3 py-1.5 text-gray-400">—</td>
                            <td className="px-3 py-1.5 text-gray-400">—</td>
                            <td className="px-3 py-1.5 font-bold text-blue-700">{fmtNum(g.saldoInicial)}</td>
                            <td colSpan={3} className="px-3 py-1.5 text-blue-600">{fmt(g.vlrSaldoInicial)}</td>
                          </tr>
                          {g.lancamentos.map((l: any, idx: number) => (
                            <tr key={l.id ?? idx} className={`border-t border-gray-50 ${l.qtdEntrada > 0 ? "bg-green-50/30" : "bg-red-50/20"}`}>
                              <td className="px-3 py-1.5 font-mono text-gray-600">{l.data}</td>
                              <td className="px-3 py-1.5 text-gray-400">{l.hora}</td>
                              <td className="px-3 py-1.5">
                                <span className={`px-1.5 py-0.5 rounded text-xs font-medium ${l.qtdEntrada > 0 ? "bg-green-100 text-green-700" : "bg-red-100 text-red-700"}`}>{l.descricaoTipo}</span>
                              </td>
                              <td className="px-3 py-1.5 font-semibold text-green-600">{l.qtdEntrada > 0 ? fmtNum(l.qtdEntrada) : <span className="text-gray-300">—</span>}</td>
                              <td className="px-3 py-1.5 font-semibold text-red-500">{l.qtdSaida > 0 ? fmtNum(l.qtdSaida) : <span className="text-gray-300">—</span>}</td>
                              <td className="px-3 py-1.5 font-bold text-gray-900">{fmtNum(l.saldoCorrido)}</td>
                              <td className="px-3 py-1.5 text-gray-500">R$ {Number(l.valorUnitario).toFixed(2)}</td>
                              <td className="px-3 py-1.5 font-medium">{fmt(l.valorLancamento)}</td>
                              <td className="px-3 py-1.5 text-gray-500 max-w-xs truncate">
                                {l.nfeNumero ? <span className="text-blue-600">NF {l.nfeNumero}</span> : l.motivo ?? "—"}
                              </td>
                            </tr>
                          ))}
                          <tr className="bg-orange-50/60 border-t-2 border-orange-200">
                            <td colSpan={2} className="px-3 py-1.5 text-orange-700 font-bold">Saldo Final</td>
                            <td colSpan={2} className="px-3 py-1.5 text-gray-400">{g.lancamentos.length} lançamentos</td>
                            <td className="px-3 py-1.5 text-gray-400">—</td>
                            <td className="px-3 py-1.5 font-bold text-orange-700">{fmtNum(g.saldoFinal)}</td>
                            <td className="px-3 py-1.5"></td>
                            <td className="px-3 py-1.5 font-bold text-orange-600">{fmt(g.vlrSaldoFinal)}</td>
                            <td className="px-3 py-1.5"></td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              ))}
            </div>
          );
        })()
      )}
    </div>
  );
}

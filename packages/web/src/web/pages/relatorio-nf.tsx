import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "../lib/api";
import { useDepositante } from "../hooks/use-depositante";
import {
  FileText, MagnifyingGlass, Download, X, CheckCircle,
  Clock, Warning, Prohibit, ArrowLeft, Eye
} from "@phosphor-icons/react";
import { toast } from "sonner";

const STATUS_LABELS: Record<string, { label: string; color: string }> = {
  pendente:         { label: "Pendente",         color: "bg-yellow-100 text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-400" },
  processando:      { label: "Processando",      color: "bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-400" },
  concluida:        { label: "Concluída",         color: "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400" },
  devolvida:        { label: "Devolvida",         color: "bg-purple-100 text-purple-800 dark:bg-purple-900/30 dark:text-purple-400" },
  devolvida_parcial:{ label: "Dev. Parcial",      color: "bg-orange-100 text-orange-800 dark:bg-orange-900/30 dark:text-orange-400" },
  cancelada:        { label: "Cancelada",         color: "bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-400" },
};

function StatusBadge({ status }: { status: string }) {
  const s = STATUS_LABELS[status] ?? { label: status, color: "bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300" };
  return <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${s.color}`}>{s.label}</span>;
}

function StatusIcon({ status }: { status: string }) {
  if (status === "concluida") return <CheckCircle size={15} className="text-green-500" weight="fill" />;
  if (status === "pendente") return <Clock size={15} className="text-yellow-500" weight="fill" />;
  if (status === "cancelada") return <Prohibit size={15} className="text-red-500" weight="fill" />;
  if (status.startsWith("devolv")) return <ArrowLeft size={15} className="text-purple-500" weight="fill" />;
  return <Warning size={15} className="text-orange-500" weight="fill" />;
}

export function RelatorioNfPage() {
  const { depositanteId } = useDepositante();
  const [search, setSearch] = useState("");
  const [filtroStatus, setFiltroStatus] = useState("");
  const [dataInicio, setDataInicio] = useState("");
  const [dataFim, setDataFim] = useState("");
  const [selectedNf, setSelectedNf] = useState<any>(null);
  const [showDetail, setShowDetail] = useState(false);

  const nfesQ = useQuery({
    queryKey: ["nfes-relatorio", depositanteId],
    queryFn: async () => {
      const res = await api.nfes.$get({ query: { depositanteId: String(depositanteId) } });
      return res.json();
    },
    enabled: !!depositanteId,
  });

  const nfes: any[] = (nfesQ.data as any)?.nfes ?? [];

  // Filter
  const filtered = nfes.filter(nf => {
    const matchSearch = !search || 
      nf.numero?.includes(search) ||
      nf.chaveAcesso?.includes(search) ||
      nf.emitenteNome?.toLowerCase().includes(search.toLowerCase()) ||
      nf.emitenteCnpj?.includes(search);
    const matchStatus = !filtroStatus || nf.status === filtroStatus;
    const matchInicio = !dataInicio || new Date(nf.dataEmissao ?? nf.createdAt) >= new Date(dataInicio);
    const matchFim = !dataFim || new Date(nf.dataEmissao ?? nf.createdAt) <= new Date(dataFim + "T23:59:59");
    return matchSearch && matchStatus && matchInicio && matchFim;
  });

  // Stats
  const stats = {
    total: nfes.length,
    pendentes: nfes.filter(n => n.status === "pendente").length,
    concluidas: nfes.filter(n => n.status === "concluida").length,
    devolvidas: nfes.filter(n => n.status?.startsWith("devolv")).length,
    valorTotal: nfes.reduce((acc, n) => acc + (n.valorTotal ?? 0), 0),
  };

  function exportCSV() {
    const header = ["Nº NF", "Chave Acesso", "Emitente", "CNPJ Emitente", "Data Emissão", "Valor Total", "Status", "Tipo"];
    const rows = filtered.map(nf => [
      nf.numero ?? "",
      nf.chaveAcesso ?? "",
      nf.emitenteNome ?? "",
      nf.emitenteCnpj ?? "",
      nf.dataEmissao ? new Date(nf.dataEmissao).toLocaleDateString("pt-BR") : "",
      (nf.valorTotal ?? 0).toFixed(2),
      STATUS_LABELS[nf.status]?.label ?? nf.status,
      nf.tipo ?? "entrada",
    ]);
    const csv = [header, ...rows].map(r => r.map(v => `"${v}"`).join(";")).join("\n");
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `relatorio-nf-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success("CSV exportado com sucesso");
  }

  function clearFilters() {
    setSearch("");
    setFiltroStatus("");
    setDataInicio("");
    setDataFim("");
  }

  const hasFilters = search || filtroStatus || dataInicio || dataFim;

  if (!depositanteId) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="text-center">
          <FileText size={64} className="text-gray-300 dark:text-gray-700 mx-auto mb-4" />
          <h2 className="text-gray-600 dark:text-gray-400 text-lg font-medium">Selecione um depositante</h2>
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-xl font-bold text-gray-900 dark:text-white flex items-center gap-2">
            <FileText size={22} className="text-orange-500" weight="fill" />
            Relatório de NF-e
          </h1>
          <p className="text-gray-500 dark:text-gray-400 text-sm mt-0.5">
            Histórico e status de todas as notas fiscais
          </p>
        </div>
        <button
          onClick={exportCSV}
          className="flex items-center gap-2 bg-orange-500 hover:bg-orange-600 text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors"
        >
          <Download size={16} weight="bold" />
          Exportar CSV
        </button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        {[
          { label: "Total NF-e", value: stats.total, color: "text-gray-900 dark:text-white" },
          { label: "Pendentes", value: stats.pendentes, color: "text-yellow-600 dark:text-yellow-400" },
          { label: "Concluídas", value: stats.concluidas, color: "text-green-600 dark:text-green-400" },
          { label: "Devolvidas", value: stats.devolvidas, color: "text-purple-600 dark:text-purple-400" },
          {
            label: "Valor Total",
            value: `R$ ${stats.valorTotal.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}`,
            color: "text-blue-600 dark:text-blue-400",
          },
        ].map(({ label, value, color }) => (
          <div key={label} className="bg-white dark:bg-gray-900 border border-gray-100 dark:border-gray-800 rounded-xl p-4">
            <p className="text-xs text-gray-500 dark:text-gray-400 mb-1">{label}</p>
            <p className={`text-lg font-bold ${color}`}>{value}</p>
          </div>
        ))}
      </div>

      {/* Filters */}
      <div className="bg-white dark:bg-gray-900 border border-gray-100 dark:border-gray-800 rounded-xl p-4">
        <div className="flex flex-wrap gap-3 items-end">
          <div className="flex-1 min-w-[200px]">
            <label className="text-xs text-gray-500 dark:text-gray-400 mb-1 block">Buscar NF</label>
            <div className="relative">
              <MagnifyingGlass size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Nº, chave, emitente..."
                className="w-full pl-9 pr-3 py-2 text-sm bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-400 dark:text-white"
              />
            </div>
          </div>
          <div className="min-w-[150px]">
            <label className="text-xs text-gray-500 dark:text-gray-400 mb-1 block">Status</label>
            <select
              value={filtroStatus}
              onChange={e => setFiltroStatus(e.target.value)}
              className="w-full py-2 px-3 text-sm bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-400 dark:text-white"
            >
              <option value="">Todos</option>
              {Object.entries(STATUS_LABELS).map(([k, v]) => (
                <option key={k} value={k}>{v.label}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-xs text-gray-500 dark:text-gray-400 mb-1 block">Data Início</label>
            <input
              type="date"
              value={dataInicio}
              onChange={e => setDataInicio(e.target.value)}
              className="py-2 px-3 text-sm bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-400 dark:text-white"
            />
          </div>
          <div>
            <label className="text-xs text-gray-500 dark:text-gray-400 mb-1 block">Data Fim</label>
            <input
              type="date"
              value={dataFim}
              onChange={e => setDataFim(e.target.value)}
              className="py-2 px-3 text-sm bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-400 dark:text-white"
            />
          </div>
          {hasFilters && (
            <button
              onClick={clearFilters}
              className="flex items-center gap-1 text-sm text-gray-500 dark:text-gray-400 hover:text-red-500 dark:hover:text-red-400 transition-colors py-2"
            >
              <X size={14} weight="bold" />
              Limpar
            </button>
          )}
        </div>
        <p className="text-xs text-gray-400 dark:text-gray-500 mt-2">
          Exibindo {filtered.length} de {nfes.length} notas fiscais
        </p>
      </div>

      {/* Table */}
      <div className="bg-white dark:bg-gray-900 border border-gray-100 dark:border-gray-800 rounded-xl overflow-hidden">
        {nfesQ.isLoading ? (
          <div className="p-8 text-center text-gray-400 dark:text-gray-500">
            <div className="w-8 h-8 border-3 border-orange-500 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
            Carregando notas fiscais...
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-12 text-center">
            <FileText size={48} className="text-gray-200 dark:text-gray-700 mx-auto mb-3" />
            <p className="text-gray-500 dark:text-gray-400">Nenhuma NF-e encontrada</p>
            {hasFilters && (
              <button onClick={clearFilters} className="mt-2 text-sm text-orange-500 hover:underline">
                Limpar filtros
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-gray-50 dark:bg-gray-800/50 text-left text-gray-500 dark:text-gray-400">
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium">Nº NF</th>
                  <th className="px-4 py-3 font-medium">Emitente</th>
                  <th className="px-4 py-3 font-medium hidden md:table-cell">CNPJ</th>
                  <th className="px-4 py-3 font-medium">Data Emissão</th>
                  <th className="px-4 py-3 font-medium text-right">Valor Total</th>
                  <th className="px-4 py-3 font-medium hidden lg:table-cell">Tipo</th>
                  <th className="px-4 py-3 font-medium">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50 dark:divide-gray-800">
                {filtered.map((nf: any) => (
                  <tr key={nf.id} className="hover:bg-gray-50/50 dark:hover:bg-gray-800/30 transition-colors">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1.5">
                        <StatusIcon status={nf.status} />
                        <StatusBadge status={nf.status} />
                      </div>
                    </td>
                    <td className="px-4 py-3 font-mono font-semibold text-gray-900 dark:text-white">
                      {nf.numero ? `NF-e ${nf.numero}` : "—"}
                      {nf.serie && <span className="text-gray-400 ml-1">S.{nf.serie}</span>}
                    </td>
                    <td className="px-4 py-3 text-gray-700 dark:text-gray-300 max-w-[180px] truncate">
                      {nf.emitenteNome ?? "—"}
                    </td>
                    <td className="px-4 py-3 font-mono text-gray-500 dark:text-gray-400 hidden md:table-cell">
                      {nf.emitenteCnpj ?? "—"}
                    </td>
                    <td className="px-4 py-3 text-gray-600 dark:text-gray-400">
                      {nf.dataEmissao ? new Date(nf.dataEmissao).toLocaleDateString("pt-BR") : "—"}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-semibold text-green-700 dark:text-green-400">
                      {nf.valorTotal != null
                        ? `R$ ${nf.valorTotal.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}`
                        : "—"}
                    </td>
                    <td className="px-4 py-3 hidden lg:table-cell">
                      <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                        nf.tipo === "saida"
                          ? "bg-red-50 text-red-700 dark:bg-red-900/20 dark:text-red-400"
                          : "bg-blue-50 text-blue-700 dark:bg-blue-900/20 dark:text-blue-400"
                      }`}>
                        {nf.tipo === "saida" ? "Saída" : "Entrada"}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <button
                        onClick={() => { setSelectedNf(nf); setShowDetail(true); }}
                        className="flex items-center gap-1 text-xs text-orange-500 hover:text-orange-600 font-medium transition-colors"
                      >
                        <Eye size={14} weight="bold" />
                        Ver
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Detail Modal */}
      {showDetail && selectedNf && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
          <div className="bg-white dark:bg-gray-900 rounded-2xl shadow-2xl w-full max-w-xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between p-5 border-b border-gray-100 dark:border-gray-800">
              <div>
                <h2 className="font-bold text-gray-900 dark:text-white">
                  Detalhes da NF-e
                </h2>
                <p className="text-xs text-gray-400 mt-0.5">
                  {selectedNf.numero ? `NF-e ${selectedNf.numero}` : "Sem número"}
                </p>
              </div>
              <button
                onClick={() => setShowDetail(false)}
                className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 transition-colors"
              >
                <X size={20} weight="bold" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div className="flex items-center gap-2">
                <StatusIcon status={selectedNf.status} />
                <StatusBadge status={selectedNf.status} />
                <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                  selectedNf.tipo === "saida"
                    ? "bg-red-50 text-red-700 dark:bg-red-900/20 dark:text-red-400"
                    : "bg-blue-50 text-blue-700 dark:bg-blue-900/20 dark:text-blue-400"
                }`}>
                  {selectedNf.tipo === "saida" ? "Saída" : "Entrada"}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <p className="text-xs text-gray-500 dark:text-gray-400">Número NF</p>
                  <p className="font-semibold text-gray-900 dark:text-white font-mono">
                    {selectedNf.numero ?? "—"}{selectedNf.serie && ` / S.${selectedNf.serie}`}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-gray-500 dark:text-gray-400">Data Emissão</p>
                  <p className="font-semibold text-gray-900 dark:text-white">
                    {selectedNf.dataEmissao ? new Date(selectedNf.dataEmissao).toLocaleDateString("pt-BR") : "—"}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-gray-500 dark:text-gray-400">Emitente</p>
                  <p className="font-semibold text-gray-900 dark:text-white text-sm">{selectedNf.emitenteNome ?? "—"}</p>
                </div>
                <div>
                  <p className="text-xs text-gray-500 dark:text-gray-400">CNPJ Emitente</p>
                  <p className="font-semibold text-gray-900 dark:text-white font-mono text-sm">{selectedNf.emitenteCnpj ?? "—"}</p>
                </div>
                <div>
                  <p className="text-xs text-gray-500 dark:text-gray-400">Destinatário</p>
                  <p className="font-semibold text-gray-900 dark:text-white text-sm">{selectedNf.destinatarioNome ?? "—"}</p>
                </div>
                <div>
                  <p className="text-xs text-gray-500 dark:text-gray-400">Valor Total</p>
                  <p className="font-bold text-green-700 dark:text-green-400 text-lg">
                    {selectedNf.valorTotal != null
                      ? `R$ ${selectedNf.valorTotal.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}`
                      : "—"}
                  </p>
                </div>
              </div>
              {selectedNf.chaveAcesso && (
                <div>
                  <p className="text-xs text-gray-500 dark:text-gray-400 mb-1">Chave de Acesso</p>
                  <p className="font-mono text-xs text-gray-700 dark:text-gray-300 bg-gray-50 dark:bg-gray-800 rounded-lg p-2 break-all">
                    {selectedNf.chaveAcesso}
                  </p>
                </div>
              )}
              <div className="flex gap-2 pt-2">
                <a
                  href={`/nfe`}
                  className="flex-1 text-center bg-orange-500 hover:bg-orange-600 text-white py-2 rounded-lg text-sm font-medium transition-colors"
                  onClick={() => setShowDetail(false)}
                >
                  Abrir no módulo NF-e
                </a>
                <a
                  href={`/devolucao-nf`}
                  className="flex-1 text-center bg-purple-500 hover:bg-purple-600 text-white py-2 rounded-lg text-sm font-medium transition-colors"
                  onClick={() => setShowDetail(false)}
                >
                  Registrar Devolução
                </a>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

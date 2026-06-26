import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "../lib/api";
import { useDepositante } from "../hooks/use-depositante";
import { ArrowsLeftRight, Download, MagnifyingGlass, CalendarBlank } from "@phosphor-icons/react";
import { toast } from "sonner";

export function KardexPage() {
  const { depositanteId } = useDepositante();
  const [dataInicio, setDataInicio] = useState(() => {
    const d = new Date(); d.setDate(1);
    return d.toISOString().slice(0, 10);
  });
  const [dataFim, setDataFim] = useState(() => new Date().toISOString().slice(0, 10));
  const [produtoFiltro, setProdutoFiltro] = useState("");
  const [gerado, setGerado] = useState(false);

  const movQ = useQuery({
    queryKey: ["kardex", depositanteId, dataInicio, dataFim],
    queryFn: async () => {
      const res = await fetch(
        `/api/movimentacoes?depositanteId=${depositanteId}&dataInicio=${dataInicio}&dataFim=${dataFim}&limit=2000`,
        { credentials: "include" }
      );
      return res.json() as any;
    },
    enabled: !!depositanteId && gerado,
  });

  const movs = ((movQ.data as any)?.movimentacoes ?? []) as any[];

  const filtradas = movs.filter(m =>
    !produtoFiltro || m.produtoCodigo?.toLowerCase().includes(produtoFiltro.toLowerCase()) ||
    m.produtoDescricao?.toLowerCase().includes(produtoFiltro.toLowerCase())
  );

  const exportarCSV = () => {
    const header = "Data,Produto Código,Produto Descrição,Tipo,Qtd,Saldo Anterior,Saldo Após,Vlr. Unit.,NF Número,Motivo\n";
    const rows = filtradas.map(m => {
      const data = m.createdAt ? new Date(m.createdAt).toLocaleString("pt-BR") : "";
      return `"${data}","${m.produtoCodigo ?? ""}","${m.produtoDescricao ?? ""}","${m.tipo}",${m.quantidade},${m.quantidadeAnterior ?? 0},${m.quantidadePos ?? 0},${m.valorUnitario ?? 0},"${m.nfeNumero ?? ""}","${m.motivo ?? ""}"`;
    }).join("\n");
    const blob = new Blob([header + rows], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a"); a.href = url;
    a.download = `kardex_${dataInicio}_${dataFim}.csv`; a.click();
    toast.success("Kardex exportado!");
  };

  if (!depositanteId) return (
    <div className="flex items-center justify-center h-full">
      <div className="text-center">
        <ArrowsLeftRight size={64} className="text-gray-300 dark:text-gray-700 mx-auto mb-4" />
        <h2 className="text-gray-600 dark:text-gray-400 text-lg font-medium">Selecione um depositante</h2>
      </div>
    </div>
  );

  return (
    <div className="p-6 flex flex-col gap-4 h-full">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-xl font-bold text-gray-900 dark:text-white">Kardex</h1>
          <p className="text-sm text-gray-500 dark:text-gray-400">Histórico completo de movimentações por período</p>
        </div>
        {gerado && movs.length > 0 && (
          <button onClick={exportarCSV}
            className="flex items-center gap-2 bg-green-600 hover:bg-green-700 text-white text-sm font-medium px-4 py-2 rounded-lg">
            <Download size={16} /> Exportar CSV
          </button>
        )}
      </div>

      {/* Painel de filtros */}
      <div className="bg-white dark:bg-gray-900 rounded-xl border border-gray-100 dark:border-gray-800 p-4 flex flex-wrap gap-4 items-end">
        <div className="flex flex-col gap-1">
          <label className="text-xs text-gray-500 dark:text-gray-400 font-medium">Data Início</label>
          <input type="date" value={dataInicio} onChange={e => { setDataInicio(e.target.value); setGerado(false); }}
            className="border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-sm bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-400" />
        </div>
        <div className="flex flex-col gap-1">
          <label className="text-xs text-gray-500 dark:text-gray-400 font-medium">Data Fim</label>
          <input type="date" value={dataFim} onChange={e => { setDataFim(e.target.value); setGerado(false); }}
            className="border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-sm bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-400" />
        </div>
        <div className="flex flex-col gap-1 flex-1 min-w-[180px]">
          <label className="text-xs text-gray-500 dark:text-gray-400 font-medium">Filtrar Produto</label>
          <div className="relative">
            <MagnifyingGlass size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input value={produtoFiltro} onChange={e => setProdutoFiltro(e.target.value)}
              placeholder="Código ou descrição..."
              className="w-full pl-8 pr-4 py-2 border border-gray-200 dark:border-gray-700 rounded-lg text-sm bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-400" />
          </div>
        </div>
        <button onClick={() => setGerado(true)} disabled={movQ.isFetching}
          className="flex items-center gap-2 bg-orange-500 hover:bg-orange-600 text-white text-sm font-medium px-5 py-2 rounded-lg disabled:opacity-60">
          <CalendarBlank size={16} />
          {movQ.isFetching ? "Gerando..." : "Gerar Kardex"}
        </button>
      </div>

      {/* Resultado */}
      {!gerado ? (
        <div className="flex-1 flex items-center justify-center text-gray-400 dark:text-gray-600">
          <div className="text-center">
            <ArrowsLeftRight size={48} className="mx-auto mb-3 opacity-30" />
            <p className="text-sm">Selecione o período e clique em Gerar Kardex</p>
          </div>
        </div>
      ) : movQ.isLoading ? (
        <div className="flex-1 flex items-center justify-center">
          <div className="w-8 h-8 border-4 border-orange-500 border-t-transparent rounded-full animate-spin" />
        </div>
      ) : (
        <div className="bg-white dark:bg-gray-900 rounded-xl border border-gray-100 dark:border-gray-800 flex-1 overflow-hidden flex flex-col">
          <div className="px-4 py-3 border-b border-gray-100 dark:border-gray-800 flex items-center gap-3">
            <span className="text-sm font-semibold text-gray-900 dark:text-white">{filtradas.length} movimentações</span>
            <span className="text-xs text-gray-400">{dataInicio} → {dataFim}</span>
          </div>
          <div className="overflow-auto flex-1">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-gray-50 dark:bg-gray-800/80">
                <tr className="text-xs text-gray-500 dark:text-gray-400">
                  <th className="px-4 py-3 text-left font-medium">Data/Hora</th>
                  <th className="px-4 py-3 text-left font-medium">Código</th>
                  <th className="px-4 py-3 text-left font-medium">Descrição</th>
                  <th className="px-4 py-3 text-center font-medium">Tipo</th>
                  <th className="px-4 py-3 text-right font-medium">Qtd.</th>
                  <th className="px-4 py-3 text-right font-medium">Saldo Ant.</th>
                  <th className="px-4 py-3 text-right font-medium">Saldo Após</th>
                  <th className="px-4 py-3 text-right font-medium">Vlr.Unit.</th>
                  <th className="px-4 py-3 text-left font-medium">NF</th>
                  <th className="px-4 py-3 text-left font-medium">Motivo</th>
                </tr>
              </thead>
              <tbody>
                {filtradas.length === 0 ? (
                  <tr><td colSpan={10} className="text-center py-12 text-gray-400">Nenhuma movimentação no período</td></tr>
                ) : filtradas.map((m: any, i: number) => (
                  <tr key={m.id} className={`border-t border-gray-50 dark:border-gray-800 ${i % 2 === 0 ? "" : "bg-gray-50/30 dark:bg-gray-800/20"}`}>
                    <td className="px-4 py-2 text-xs text-gray-500 whitespace-nowrap">
                      {m.createdAt ? new Date(m.createdAt).toLocaleString("pt-BR") : "—"}
                    </td>
                    <td className="px-4 py-2 font-mono text-xs text-gray-600 dark:text-gray-400">{m.produtoCodigo ?? "—"}</td>
                    <td className="px-4 py-2 max-w-[160px] truncate">{m.produtoDescricao ?? "—"}</td>
                    <td className="px-4 py-2 text-center">
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${m.tipo === "entrada" ? "bg-green-100 text-green-700 dark:bg-green-900/20 dark:text-green-400" : "bg-red-100 text-red-700 dark:bg-red-900/20 dark:text-red-400"}`}>
                        {m.tipo === "entrada" ? "▲ ENT" : "▼ SAÍ"}
                      </span>
                    </td>
                    <td className={`px-4 py-2 text-right font-mono font-bold ${m.tipo === "entrada" ? "text-green-600" : "text-red-600"}`}>
                      {m.tipo === "entrada" ? "+" : "-"}{m.quantidade?.toLocaleString("pt-BR")}
                    </td>
                    <td className="px-4 py-2 text-right font-mono text-xs text-gray-500">{(m.quantidadeAnterior ?? 0).toLocaleString("pt-BR")}</td>
                    <td className="px-4 py-2 text-right font-mono text-xs font-semibold text-gray-700 dark:text-gray-300">{(m.quantidadePos ?? 0).toLocaleString("pt-BR")}</td>
                    <td className="px-4 py-2 text-right font-mono text-xs">R$ {(m.valorUnitario ?? 0).toFixed(4)}</td>
                    <td className="px-4 py-2 text-xs font-mono text-blue-600 dark:text-blue-400">{m.nfeNumero ?? "—"}</td>
                    <td className="px-4 py-2 text-xs text-gray-500 max-w-[150px] truncate">{m.motivo ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

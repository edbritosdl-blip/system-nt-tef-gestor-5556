import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "../lib/api";
import { useDepositante } from "../hooks/use-depositante";
import { Package, Warning, ArrowDown, ArrowUp, Download, MagnifyingGlass } from "@phosphor-icons/react";
import { toast } from "sonner";

export function SaldoPage() {
  const { depositanteId } = useDepositante();
  const [search, setSearch] = useState("");
  const [filtroAlerta, setFiltroAlerta] = useState<"todos" | "abaixo" | "zerado">("todos");

  const produtosQ = useQuery({
    queryKey: ["saldo-produtos", depositanteId],
    queryFn: async () => {
      const res = await api.produtos.$get({ query: { depositanteId: String(depositanteId) } });
      return res.json() as any;
    },
    enabled: !!depositanteId,
  });

  const produtos = ((produtosQ.data as any)?.produtos ?? []) as any[];

  const filtrados = produtos.filter(p => {
    const matchSearch = !search || p.codigo?.toLowerCase().includes(search.toLowerCase()) ||
      p.descricao?.toLowerCase().includes(search.toLowerCase());
    const matchFiltro = filtroAlerta === "todos" ? true
      : filtroAlerta === "zerado" ? (p.estoqueAtual ?? 0) === 0
      : (p.estoqueAtual ?? 0) <= (p.estoqueMinimo ?? 0) && (p.estoqueAtual ?? 0) > 0;
    return matchSearch && matchFiltro;
  });

  const totalValor = filtrados.reduce((acc, p) => acc + ((p.estoqueAtual ?? 0) * (p.precoCompra ?? 0)), 0);
  const alertasMin = produtos.filter(p => (p.estoqueAtual ?? 0) <= (p.estoqueMinimo ?? 0) && (p.estoqueMinimo ?? 0) > 0).length;
  const zerados = produtos.filter(p => (p.estoqueAtual ?? 0) === 0).length;

  const exportarCSV = () => {
    const header = "Código,Descrição,Unidade,Saldo Atual,Mínimo,Máximo,Valor Unit.,Valor Total,Status\n";
    const rows = filtrados.map(p => {
      const status = (p.estoqueAtual ?? 0) === 0 ? "ZERADO"
        : (p.estoqueAtual ?? 0) <= (p.estoqueMinimo ?? 0) ? "ABAIXO MIN"
        : (p.estoqueMaximo ?? 0) > 0 && (p.estoqueAtual ?? 0) >= (p.estoqueMaximo ?? 0) ? "ACIMA MAX"
        : "OK";
      const vt = ((p.estoqueAtual ?? 0) * (p.precoCompra ?? 0)).toFixed(2);
      return `"${p.codigo}","${p.descricao}","${p.unidade ?? "UN"}",${p.estoqueAtual ?? 0},${p.estoqueMinimo ?? 0},${p.estoqueMaximo ?? 0},${(p.precoCompra ?? 0).toFixed(4)},${vt},${status}`;
    }).join("\n");
    const blob = new Blob([header + rows], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a"); a.href = url; a.download = `saldo_estoque_${new Date().toISOString().slice(0,10)}.csv`; a.click();
    toast.success("CSV exportado!");
  };

  if (!depositanteId) return (
    <div className="flex items-center justify-center h-full">
      <div className="text-center">
        <Package size={64} className="text-gray-300 dark:text-gray-700 mx-auto mb-4" />
        <h2 className="text-gray-600 dark:text-gray-400 text-lg font-medium">Selecione um depositante</h2>
      </div>
    </div>
  );

  return (
    <div className="p-6 flex flex-col gap-4 h-full">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-gray-900 dark:text-white">Saldo de Estoque</h1>
          <p className="text-sm text-gray-500 dark:text-gray-400">Posição atual por produto</p>
        </div>
        <button onClick={exportarCSV}
          className="flex items-center gap-2 bg-green-600 hover:bg-green-700 text-white text-sm font-medium px-4 py-2 rounded-lg">
          <Download size={16} /> Exportar CSV
        </button>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-gray-900 rounded-xl border border-gray-100 dark:border-gray-800 p-4">
          <p className="text-xs text-gray-500 mb-1">Total Produtos</p>
          <p className="text-2xl font-bold text-gray-900 dark:text-white">{produtos.length}</p>
        </div>
        <div className="bg-white dark:bg-gray-900 rounded-xl border border-gray-100 dark:border-gray-800 p-4">
          <p className="text-xs text-gray-500 mb-1">Valor Total</p>
          <p className="text-2xl font-bold text-green-600">R$ {totalValor.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}</p>
        </div>
        <div className={`bg-white dark:bg-gray-900 rounded-xl border p-4 ${alertasMin > 0 ? "border-yellow-300 dark:border-yellow-800" : "border-gray-100 dark:border-gray-800"}`}>
          <p className="text-xs text-gray-500 mb-1">Abaixo do Mínimo</p>
          <p className={`text-2xl font-bold ${alertasMin > 0 ? "text-yellow-600" : "text-gray-900 dark:text-white"}`}>{alertasMin}</p>
        </div>
        <div className={`bg-white dark:bg-gray-900 rounded-xl border p-4 ${zerados > 0 ? "border-red-300 dark:border-red-800" : "border-gray-100 dark:border-gray-800"}`}>
          <p className="text-xs text-gray-500 mb-1">Zerados</p>
          <p className={`text-2xl font-bold ${zerados > 0 ? "text-red-600" : "text-gray-900 dark:text-white"}`}>{zerados}</p>
        </div>
      </div>

      {/* Filtros */}
      <div className="flex gap-3 flex-wrap">
        <div className="relative flex-1 min-w-[200px]">
          <MagnifyingGlass size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input value={search} onChange={e => setSearch(e.target.value)}
            placeholder="Buscar por código ou descrição..."
            className="w-full pl-9 pr-4 py-2 border border-gray-200 dark:border-gray-700 rounded-lg text-sm bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-400" />
        </div>
        {(["todos","abaixo","zerado"] as const).map(f => (
          <button key={f} onClick={() => setFiltroAlerta(f)}
            className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${filtroAlerta === f ? "bg-orange-500 text-white" : "bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-300 hover:bg-gray-50"}`}>
            {f === "todos" ? "Todos" : f === "abaixo" ? "⚠ Abaixo Min." : "🔴 Zerados"}
          </button>
        ))}
      </div>

      {/* Tabela */}
      <div className="bg-white dark:bg-gray-900 rounded-xl border border-gray-100 dark:border-gray-800 flex-1 overflow-hidden flex flex-col">
        {produtosQ.isLoading ? (
          <div className="flex items-center justify-center flex-1">
            <div className="w-8 h-8 border-4 border-orange-500 border-t-transparent rounded-full animate-spin" />
          </div>
        ) : (
          <div className="overflow-y-auto flex-1">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-gray-50 dark:bg-gray-800/80">
                <tr className="text-xs text-gray-500 dark:text-gray-400">
                  <th className="px-4 py-3 text-left font-medium">Código</th>
                  <th className="px-4 py-3 text-left font-medium">Descrição</th>
                  <th className="px-4 py-3 text-left font-medium">Un.</th>
                  <th className="px-4 py-3 text-right font-medium">Saldo</th>
                  <th className="px-4 py-3 text-right font-medium">Mínimo</th>
                  <th className="px-4 py-3 text-right font-medium">Máximo</th>
                  <th className="px-4 py-3 text-right font-medium">Vlr. Unit.</th>
                  <th className="px-4 py-3 text-right font-medium">Vlr. Total</th>
                  <th className="px-4 py-3 text-center font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {filtrados.length === 0 ? (
                  <tr><td colSpan={9} className="text-center py-12 text-gray-400">Nenhum produto encontrado</td></tr>
                ) : filtrados.map((p: any) => {
                  const saldo = p.estoqueAtual ?? 0;
                  const min = p.estoqueMinimo ?? 0;
                  const max = p.estoqueMaximo ?? 0;
                  const zerado = saldo === 0;
                  const abaixo = min > 0 && saldo <= min;
                  const acima = max > 0 && saldo >= max;
                  const vTotal = saldo * (p.precoCompra ?? 0);
                  return (
                    <tr key={p.id} className={`border-t border-gray-50 dark:border-gray-800 ${zerado ? "bg-red-50/40 dark:bg-red-900/10" : abaixo ? "bg-yellow-50/40 dark:bg-yellow-900/10" : ""}`}>
                      <td className="px-4 py-3 font-mono text-xs text-gray-600 dark:text-gray-400">{p.codigo}</td>
                      <td className="px-4 py-3 max-w-[200px] truncate text-gray-900 dark:text-white">{p.descricao}</td>
                      <td className="px-4 py-3 text-gray-500">{p.unidade ?? "UN"}</td>
                      <td className={`px-4 py-3 text-right font-bold font-mono ${zerado ? "text-red-600" : abaixo ? "text-yellow-600" : "text-gray-900 dark:text-white"}`}>{saldo.toLocaleString("pt-BR")}</td>
                      <td className="px-4 py-3 text-right font-mono text-gray-500">{min > 0 ? min.toLocaleString("pt-BR") : "—"}</td>
                      <td className="px-4 py-3 text-right font-mono text-gray-500">{max > 0 ? max.toLocaleString("pt-BR") : "—"}</td>
                      <td className="px-4 py-3 text-right font-mono text-xs text-gray-600 dark:text-gray-400">R$ {(p.precoCompra ?? 0).toFixed(4)}</td>
                      <td className="px-4 py-3 text-right font-mono font-semibold text-green-700 dark:text-green-400">R$ {vTotal.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}</td>
                      <td className="px-4 py-3 text-center">
                        {zerado ? (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-red-100 text-red-700 dark:bg-red-900/20 dark:text-red-400">ZERADO</span>
                        ) : abaixo ? (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-yellow-100 text-yellow-700 dark:bg-yellow-900/20 dark:text-yellow-400">ABAIXO MIN</span>
                        ) : acima ? (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-100 text-blue-700 dark:bg-blue-900/20 dark:text-blue-400">ACIMA MAX</span>
                        ) : (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-green-100 text-green-700 dark:bg-green-900/20 dark:text-green-400">OK</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

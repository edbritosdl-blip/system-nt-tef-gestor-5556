import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "../lib/api";
import { useDepositante } from "../hooks/use-depositante";
import {
  Package, Warehouse, FileText, Warning, CurrencyDollar,
  TrendUp, ArrowsLeftRight, ShoppingCart, Scales, ChartBar,
  ClipboardText, Tag, MagnifyingGlass, ArrowUUpLeft, CaretDown, FilePlus
} from "@phosphor-icons/react";

function ActionCard({ icon: Icon, label, color, primary, sub }: {
  icon: any; label: string; color: string;
  primary: { href: string; label: string };
  sub?: { href: string; label: string; icon?: any }[];
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="bg-white dark:bg-gray-900 border border-gray-100 dark:border-gray-800 rounded-xl overflow-hidden shadow-sm hover:shadow-md transition-shadow">
      <a href={primary.href} className="flex items-center gap-3 p-4 cursor-pointer">
        <div className={`${color} p-2 rounded-lg flex-shrink-0`}>
          <Icon size={18} weight="fill" color="white" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-xs text-gray-400 dark:text-gray-500">{label}</p>
          <p className="text-sm font-semibold text-gray-700 dark:text-gray-200 truncate">{primary.label}</p>
        </div>
      </a>
      {sub && sub.length > 0 && (
        <div className="border-t border-gray-50 dark:border-gray-800">
          <button
            onClick={() => setOpen(v => !v)}
            className="w-full flex items-center justify-between px-4 py-1.5 text-xs text-gray-400 dark:text-gray-500 hover:text-orange-500 dark:hover:text-orange-400 transition-colors"
          >
            <span>Mais ações</span>
            <CaretDown size={12} className={`transition-transform ${open ? "rotate-180" : ""}`} />
          </button>
          {open && (
            <div className="px-3 pb-2 space-y-1">
              {sub.map(s => {
                const SubIcon = s.icon;
                return (
                  <a
                    key={s.href + s.label}
                    href={s.href}
                    className="flex items-center gap-2 px-2 py-1.5 rounded-lg text-xs text-gray-600 dark:text-gray-400 hover:bg-orange-50 dark:hover:bg-orange-900/20 hover:text-orange-600 dark:hover:text-orange-400 transition-colors"
                  >
                    {SubIcon && <SubIcon size={12} weight="fill" />}
                    {s.label}
                  </a>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function MetricCard({ icon: Icon, label, value, sub, color = "orange", alert = false }: any) {
  const colors: any = {
    orange: "bg-orange-500",
    green: "bg-green-600",
    red: "bg-red-500",
    blue: "bg-blue-500",
    yellow: "bg-yellow-500",
  };
  return (
    <div className={`bg-white dark:bg-gray-900 rounded-xl p-5 shadow-sm border ${alert ? "border-red-300 dark:border-red-800" : "border-gray-100 dark:border-gray-800"}`}>
      <div className="flex items-start justify-between">
        <div>
          <p className="text-xs text-gray-500 dark:text-gray-400 mb-1">{label}</p>
          <p className="text-2xl font-bold text-gray-900 dark:text-white">{value}</p>
          {sub && <p className="text-xs text-gray-400 dark:text-gray-500 mt-1">{sub}</p>}
        </div>
        <div className={`${colors[color]} p-2.5 rounded-xl`}>
          <Icon size={22} weight="fill" color="white" />
        </div>
      </div>
    </div>
  );
}

export function DashboardPage() {
  const { depositanteId } = useDepositante();

  const dashQ = useQuery({
    queryKey: ["dashboard", depositanteId],
    queryFn: async () => (await api.relatorios.dashboard.$get({ query: { depositanteId: String(depositanteId) } })).json(),
    enabled: !!depositanteId,
    refetchInterval: 30000,
  });

  const snapsQ = useQuery({
    queryKey: ["snapshots", depositanteId],
    queryFn: async () => (await api.relatorios["valor-diario"].$get({ query: { depositanteId: String(depositanteId) } })).json(),
    enabled: !!depositanteId,
  });

  const data = dashQ.data as any;
  const snaps = (snapsQ.data as any)?.snapshots ?? [];

  if (!depositanteId) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="text-center">
          <Warehouse size={64} className="text-gray-300 dark:text-gray-700 mx-auto mb-4" />
          <h2 className="text-gray-600 dark:text-gray-400 text-lg font-medium">Selecione um depositante</h2>
          <p className="text-gray-400 dark:text-gray-600 text-sm mt-1">Use o menu lateral para selecionar o depositante ativo</p>
        </div>
      </div>
    );
  }

  return (
    <div className="p-6">
      <div className="mb-6">
        <h1 className="text-xl font-bold text-gray-900 dark:text-white">Dashboard</h1>
        <p className="text-gray-500 dark:text-gray-400 text-sm">Visão geral do estoque</p>
      </div>

      {dashQ.isLoading ? (
        <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {[...Array(6)].map((_, i) => (
            <div key={i} className="bg-white dark:bg-gray-900 rounded-xl p-5 shadow-sm border border-gray-100 dark:border-gray-800 animate-pulse">
              <div className="h-4 bg-gray-200 dark:bg-gray-700 rounded mb-3 w-24" />
              <div className="h-7 bg-gray-200 dark:bg-gray-700 rounded w-16" />
            </div>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          <MetricCard icon={Package} label="Total de Produtos" value={data?.totalProdutos ?? 0} color="blue" />
          <MetricCard icon={CurrencyDollar} label="Valor do Estoque" value={`R$ ${(data?.valorTotalEstoque ?? 0).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}`} color="green" />
          <MetricCard icon={Warning} label="Abaixo do Mínimo" value={data?.alertasMin ?? 0} color={data?.alertasMin > 0 ? "red" : "green"} alert={data?.alertasMin > 0} />
          <MetricCard icon={Package} label="Produtos Zerados" value={data?.zerados ?? 0} color={data?.zerados > 0 ? "yellow" : "green"} />
          <MetricCard icon={FileText} label="NF-e Pendentes" value={data?.nfesPendentes ?? 0} color="orange" />
          <MetricCard icon={ArrowsLeftRight} label="Movim. Hoje" value={data?.movimentacoesHoje ?? 0} color="blue" />
        </div>
      )}

      {/* Últimos snapshots */}
      {snaps.length > 0 && (
        <div className="mt-8 bg-white dark:bg-gray-900 rounded-xl shadow-sm border border-gray-100 dark:border-gray-800 p-5">
          <h2 className="font-semibold text-gray-900 dark:text-white mb-4 flex items-center gap-2">
            <TrendUp size={18} className="text-orange-500" />
            Valor do Estoque — Últimos 30 dias
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-gray-500 dark:text-gray-400 border-b border-gray-100 dark:border-gray-800">
                  <th className="pb-2 font-medium">Data</th>
                  <th className="pb-2 font-medium text-right">Valor Total</th>
                  <th className="pb-2 font-medium text-right">Qtd. Itens</th>
                  <th className="pb-2 font-medium text-right">Entradas</th>
                  <th className="pb-2 font-medium text-right">Saídas</th>
                </tr>
              </thead>
              <tbody>
                {snaps.slice(0, 10).map((s: any, i: number) => (
                  <tr key={s.id} className={`border-b border-gray-50 dark:border-gray-800/50 ${i % 2 === 0 ? "" : "bg-gray-50/50 dark:bg-gray-800/20"}`}>
                    <td className="py-2">{s.data}</td>
                    <td className="py-2 text-right font-mono text-green-600 dark:text-green-400">
                      R$ {(s.valorTotalEstoque ?? 0).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
                    </td>
                    <td className="py-2 text-right">{s.quantidadeTotalItens?.toLocaleString("pt-BR")}</td>
                    <td className="py-2 text-right text-blue-600 dark:text-blue-400">{s.totalEntradas?.toLocaleString("pt-BR")}</td>
                    <td className="py-2 text-right text-red-500 dark:text-red-400">{s.totalSaidas?.toLocaleString("pt-BR")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Quick Actions + Módulos */}
      <div className="mt-6">
        <h2 className="text-sm font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wide mb-3">
          Acesso Rápido
        </h2>
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3">
          {/* Notas Fiscais */}
          <ActionCard
            icon={FileText}
            label="Notas Fiscais"
            color="bg-orange-500"
            primary={{ href: "/nfe", label: "Importar NF-e" }}
            sub={[
              { href: "/devolucao-nf", label: "Registrar Devolução", icon: ArrowUUpLeft },
              { href: "/relatorio-nf", label: "Relatório NF-e", icon: ChartBar },
            ]}
          />
          {/* Estoque */}
          <ActionCard
            icon={Scales}
            label="Saldo Estoque"
            color="bg-green-600"
            primary={{ href: "/saldo", label: "Ver Saldo" }}
            sub={[
              { href: "/kardex", label: "Kardex", icon: TrendUp },
              { href: "/ajustes", label: "Ajuste Estoque", icon: ArrowsLeftRight },
            ]}
          />
          {/* Separação */}
          <ActionCard
            icon={ClipboardText}
            label="Separação"
            color="bg-blue-500"
            primary={{ href: "/separacao", label: "Nova Separação" }}
            sub={[
              { href: "/separacao", label: "Conferência", icon: Package },
              { href: "/separacao/importar-xml", label: "Importar XML de Venda", icon: FilePlus },
            ]}
          />
          {/* Etiquetas */}
          <ActionCard
            icon={Tag}
            label="Etiquetas"
            color="bg-purple-500"
            primary={{ href: "/etiquetas", label: "Imprimir Etiquetas" }}
            sub={[
              { href: "/produtos", label: "Cadastro Produtos", icon: Package },
              { href: "/pedidos", label: "Pedidos Reposição", icon: ShoppingCart },
            ]}
          />
          {/* Consulta */}
          <ActionCard
            icon={MagnifyingGlass}
            label="Consulta Produto"
            color="bg-teal-500"
            primary={{ href: "/consulta", label: "Consultar" }}
            sub={[
              { href: "/relatorios", label: "Relatórios", icon: TrendUp },
              { href: "/fiscal", label: "Fiscal 3PL", icon: FileText },
            ]}
          />
          {/* Inventário */}
          <ActionCard
            icon={Warehouse}
            label="Inventário"
            color="bg-amber-500"
            primary={{ href: "/inventario", label: "Novo Inventário" }}
            sub={[
              { href: "/posicoes", label: "Posições", icon: Package },
            ]}
          />
          {/* Pedidos */}
          <ActionCard
            icon={ShoppingCart}
            label="Pedidos"
            color="bg-indigo-500"
            primary={{ href: "/pedidos", label: "Gerar Pedido" }}
            sub={[
              { href: "/relatorios", label: "Relatórios", icon: ChartBar },
            ]}
          />
        </div>
      </div>
    </div>
  );
}

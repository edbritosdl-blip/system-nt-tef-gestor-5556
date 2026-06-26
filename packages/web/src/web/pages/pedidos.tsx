import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "../lib/api";
import { useDepositante } from "../hooks/use-depositante";
import { ShoppingCart, Robot, Eye, CheckCircle, Warning } from "@phosphor-icons/react";
import { authClient } from "../lib/auth";

const STATUS_CFG: Record<string, { label: string; color: string }> = {
  rascunho:  { label: "Rascunho",  color: "bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400" },
  enviado:   { label: "Enviado",   color: "bg-blue-100 text-blue-700 dark:bg-blue-900/20 dark:text-blue-400" },
  parcial:   { label: "Parcial",   color: "bg-yellow-100 text-yellow-700 dark:bg-yellow-900/20 dark:text-yellow-400" },
  recebido:  { label: "Recebido",  color: "bg-green-100 text-green-700 dark:bg-green-900/20 dark:text-green-400" },
  cancelado: { label: "Cancelado", color: "bg-red-100 text-red-700 dark:bg-red-900/20 dark:text-red-400" },
};

const STATUS_FLOW = ["rascunho", "enviado", "parcial", "recebido"];

function PedidoDetalhe({ pedidoId, onBack, depositanteId }: any) {
  const qc = useQueryClient();

  const pedidoQ = useQuery({
    queryKey: ["pedido", pedidoId],
    queryFn: async () => (await api.pedidos[":id"].$get({ param: { id: String(pedidoId) } })).json(),
  });

  const produtosQ = useQuery({
    queryKey: ["produtos", depositanteId],
    queryFn: async () => (await api.produtos.$get({ query: { depositanteId: String(depositanteId) } })).json(),
    enabled: !!depositanteId,
  });

  const atualizarStatus = useMutation({
    mutationFn: async (status: string) =>
      (await api.pedidos[":id"].status.$put({ param: { id: String(pedidoId) }, json: { status } })).json(),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["pedido", pedidoId] }); qc.invalidateQueries({ queryKey: ["pedidos"] }); },
  });

  const pedido = (pedidoQ.data as any)?.pedido;
  const itens: any[] = (pedidoQ.data as any)?.itens ?? [];
  const produtos: any[] = (produtosQ.data as any)?.produtos ?? [];

  const totalPedido = itens.reduce((a, i) => a + (i.quantidadeSolicitada ?? 0) * (i.valorUnitario ?? 0), 0);

  if (pedidoQ.isLoading) return <div className="p-10 text-center text-gray-400">Carregando...</div>;

  const cfg = STATUS_CFG[pedido?.status] ?? STATUS_CFG.rascunho;
  const nextStatus = STATUS_FLOW[STATUS_FLOW.indexOf(pedido?.status) + 1];
  const prevStatus = STATUS_FLOW[STATUS_FLOW.indexOf(pedido?.status) - 1];

  return (
    <div className="p-6 flex flex-col gap-5">
      <div className="flex items-center gap-4 flex-wrap">
        <button onClick={onBack} className="text-gray-500 hover:text-gray-900 dark:hover:text-white text-sm font-medium">&larr; Voltar</button>
        <div className="flex-1">
          <div className="flex items-center gap-3">
            <h1 className="font-bold text-gray-900 dark:text-white text-lg">{pedido?.numero}</h1>
            <span className={`px-2.5 py-0.5 text-xs rounded-full font-medium ${cfg.color}`}>{cfg.label}</span>
            {pedido?.tipo === "automatico" && (
              <span className="px-2 py-0.5 text-xs rounded-full font-medium bg-purple-100 text-purple-700 dark:bg-purple-900/20 dark:text-purple-400">Auto</span>
            )}
          </div>
          <div className="text-xs text-gray-400 mt-0.5">Criado em {pedido?.createdAt ? new Date(pedido.createdAt).toLocaleString("pt-BR") : "—"}</div>
        </div>
        <div className="flex gap-2">
          {prevStatus && (
            <button onClick={() => atualizarStatus.mutate(prevStatus)} disabled={atualizarStatus.isPending}
              className="px-3 py-2 text-sm rounded-lg border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-800">
              &larr; {STATUS_CFG[prevStatus]?.label}
            </button>
          )}
          {nextStatus && (
            <button onClick={() => atualizarStatus.mutate(nextStatus)} disabled={atualizarStatus.isPending}
              className="px-3 py-2 text-sm rounded-lg bg-orange-500 hover:bg-orange-600 text-white font-medium">
              {STATUS_CFG[nextStatus]?.label} &rarr;
            </button>
          )}
          {pedido?.status !== "cancelado" && (
            <button onClick={() => { if (confirm("Cancelar pedido?")) atualizarStatus.mutate("cancelado"); }}
              className="px-3 py-2 text-sm rounded-lg border border-red-200 text-red-600 hover:bg-red-50 dark:hover:bg-red-900/10">
              Cancelar
            </button>
          )}
        </div>
      </div>

      {/* Status pipeline */}
      <div className="bg-white dark:bg-gray-900 rounded-xl shadow-sm border border-gray-100 dark:border-gray-800 p-4">
        <div className="flex items-center gap-2 overflow-x-auto">
          {STATUS_FLOW.map((s, i) => {
            const ci = STATUS_FLOW.indexOf(pedido?.status);
            const isActive = i <= ci;
            const isCurrent = s === pedido?.status;
            return (
              <div key={s} className="flex items-center gap-2">
                {i > 0 && <div className={`h-0.5 w-8 rounded ${isActive ? "bg-orange-400" : "bg-gray-200 dark:bg-gray-700"}`} />}
                <div className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium ${isCurrent ? "bg-orange-500 text-white" : isActive ? "bg-orange-100 text-orange-700 dark:bg-orange-900/20 dark:text-orange-400" : "bg-gray-100 text-gray-400 dark:bg-gray-800"}`}>
                  {STATUS_CFG[s]?.label}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Items */}
      <div className="bg-white dark:bg-gray-900 rounded-xl shadow-sm border border-gray-100 dark:border-gray-800 overflow-hidden">
        <div className="px-4 py-3 border-b border-gray-100 dark:border-gray-800 flex items-center justify-between">
          <span className="text-sm font-semibold text-gray-900 dark:text-white">Itens do Pedido ({itens.length})</span>
          <span className="text-sm font-bold text-orange-600">Total: R$ {totalPedido.toFixed(2)}</span>
        </div>
        <table className="w-full text-sm">
          <thead className="bg-gray-50 dark:bg-gray-800">
            <tr>
              {["Produto", "Código", "Qtd. Solicitada", "Qtd. Recebida", "Valor Unit.", "Total", "Status"].map(h => (
                <th key={h} className="px-4 py-2 text-left text-xs font-semibold text-gray-500 dark:text-gray-400">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {itens.map((item: any) => {
              const prod = produtos.find(p => p.id === item.produtoId);
              const total = (item.quantidadeSolicitada ?? 0) * (item.valorUnitario ?? 0);
              const recebido = item.quantidadeRecebida ?? 0;
              const solicitado = item.quantidadeSolicitada ?? 0;
              const itemStatus = recebido === 0 ? "pendente" : recebido < solicitado ? "parcial" : "completo";
              return (
                <tr key={item.id} className="border-t border-gray-50 dark:border-gray-800 hover:bg-gray-50/50 dark:hover:bg-gray-800/50">
                  <td className="px-4 py-2.5 font-medium text-gray-900 dark:text-white">{prod?.nome ?? `#${item.produtoId}`}</td>
                  <td className="px-4 py-2.5 font-mono text-xs text-gray-400">{prod?.codigo ?? "—"}</td>
                  <td className="px-4 py-2.5 font-semibold text-gray-900 dark:text-white">{solicitado}</td>
                  <td className="px-4 py-2.5 text-gray-700 dark:text-gray-300">{recebido}</td>
                  <td className="px-4 py-2.5 text-gray-700 dark:text-gray-300">{item.valorUnitario ? `R$ ${Number(item.valorUnitario).toFixed(2)}` : "—"}</td>
                  <td className="px-4 py-2.5 font-medium text-gray-900 dark:text-white">R$ {total.toFixed(2)}</td>
                  <td className="px-4 py-2.5">
                    <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${itemStatus === "completo" ? "bg-green-100 text-green-700" : itemStatus === "parcial" ? "bg-yellow-100 text-yellow-700" : "bg-gray-100 text-gray-500"}`}>
                      {itemStatus === "completo" ? "Recebido" : itemStatus === "parcial" ? "Parcial" : "Pendente"}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function PedidosPage() {
  const { depositanteId } = useDepositante();
  const { data: session } = authClient.useSession();
  const userId = (session?.user as any)?.id ?? "";
  const qc = useQueryClient();
  const [selectedId, setSelectedId] = useState<number | null>(null);

  const pedidosQ = useQuery({
    queryKey: ["pedidos", depositanteId],
    queryFn: async () => (await api.pedidos.$get({ query: { depositanteId: String(depositanteId) } })).json(),
    enabled: !!depositanteId,
    refetchInterval: 30000,
  });

  const produtosQ = useQuery({
    queryKey: ["produtos-alertas", depositanteId],
    queryFn: async () => (await api.produtos.$get({ query: { depositanteId: String(depositanteId) } })).json(),
    enabled: !!depositanteId,
  });

  const gerarAuto = useMutation({
    mutationFn: async () =>
      (await api.pedidos["gerar-automatico"].$post({ json: { depositanteId, userId } })).json(),
    onSuccess: (data: any) => {
      qc.invalidateQueries({ queryKey: ["pedidos"] });
      if (data?.pedido?.id) setSelectedId(data.pedido.id);
    },
  });

  const pedidos: any[] = (pedidosQ.data as any)?.pedidos ?? [];
  const produtos: any[] = (produtosQ.data as any)?.produtos ?? [];
  const abaixoMin = produtos.filter(p => (p.estoqueAtual ?? 0) <= (p.estoqueMinimo ?? 0) && p.ativo);

  if (selectedId) return <PedidoDetalhe pedidoId={selectedId} depositanteId={depositanteId} onBack={() => setSelectedId(null)} />;

  return (
    <div className="p-6 flex flex-col gap-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Pedidos de Compra</h1>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">Gestão de reposição de estoque</p>
        </div>
        <div className="flex gap-3">
          <button onClick={() => gerarAuto.mutate()} disabled={gerarAuto.isPending || abaixoMin.length === 0}
            title={abaixoMin.length === 0 ? "Nenhum produto abaixo do mínimo" : `Gerar pedido para ${abaixoMin.length} produtos abaixo do mínimo`}
            className="flex items-center gap-2 px-4 py-2.5 border border-orange-300 dark:border-orange-700 text-orange-600 dark:text-orange-400 bg-orange-50 dark:bg-orange-900/10 hover:bg-orange-100 dark:hover:bg-orange-900/20 disabled:opacity-40 rounded-xl font-medium text-sm transition-colors">
            <Robot size={16} />
            {gerarAuto.isPending ? "Gerando..." : `Auto-Reposição ${abaixoMin.length > 0 ? `(${abaixoMin.length})` : ""}`}
          </button>
        </div>
      </div>

      {/* Alert bar */}
      {abaixoMin.length > 0 && (
        <div className="bg-yellow-50 dark:bg-yellow-900/10 border border-yellow-200 dark:border-yellow-800 rounded-xl px-4 py-3 flex items-center gap-3">
          <Warning size={20} className="text-yellow-600 dark:text-yellow-400 flex-shrink-0" />
          <div className="flex-1 text-sm">
            <span className="font-semibold text-yellow-800 dark:text-yellow-300">{abaixoMin.length} produto{abaixoMin.length > 1 ? "s" : ""} abaixo do estoque mínimo.</span>
            <span className="text-yellow-700 dark:text-yellow-400 ml-1">Use Auto-Reposição para gerar pedido automaticamente.</span>
          </div>
          <button onClick={() => gerarAuto.mutate()} disabled={gerarAuto.isPending}
            className="px-3 py-1.5 bg-yellow-600 hover:bg-yellow-700 text-white text-xs font-medium rounded-lg disabled:opacity-60">
            {gerarAuto.isPending ? "Gerando..." : "Gerar Agora"}
          </button>
        </div>
      )}

      {/* Status summary */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        {Object.entries(STATUS_CFG).map(([s, cfg]) => (
          <div key={s} className="bg-white dark:bg-gray-900 rounded-xl shadow-sm border border-gray-100 dark:border-gray-800 px-4 py-3">
            <div className="text-2xl font-bold text-gray-900 dark:text-white">{pedidos.filter(p => p.status === s).length}</div>
            <span className={`text-xs px-2 py-0.5 rounded-full font-medium mt-1 inline-block ${cfg.color}`}>{cfg.label}</span>
          </div>
        ))}
      </div>

      {/* List */}
      {pedidosQ.isLoading ? (
        <div className="text-center py-16 text-gray-400">Carregando...</div>
      ) : pedidos.length === 0 ? (
        <div className="text-center py-16">
          <ShoppingCart size={48} className="mx-auto text-gray-300 dark:text-gray-700 mb-3" />
          <p className="text-gray-500 dark:text-gray-400 font-medium">Nenhum pedido de compra</p>
          <p className="text-sm text-gray-400 dark:text-gray-600 mt-1">Use Auto-Reposição para gerar pedidos automaticamente</p>
        </div>
      ) : (
        <div className="bg-white dark:bg-gray-900 rounded-xl shadow-sm border border-gray-100 dark:border-gray-800 overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 dark:bg-gray-800">
              <tr>
                {["Número", "Tipo", "Status", "Itens", "Criado em", ""].map(h => (
                  <th key={h} className="px-4 py-3 text-left text-xs font-semibold text-gray-500 dark:text-gray-400">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {pedidos.map((p: any) => {
                const cfg = STATUS_CFG[p.status] ?? STATUS_CFG.rascunho;
                return (
                  <tr key={p.id} className="border-t border-gray-50 dark:border-gray-800 hover:bg-gray-50/50 dark:hover:bg-gray-800/50">
                    <td className="px-4 py-3 font-mono text-sm font-medium text-gray-900 dark:text-white">{p.numero}</td>
                    <td className="px-4 py-3">
                      <span className={`text-xs px-2 py-0.5 rounded-full ${p.tipo === "automatico" ? "bg-purple-100 text-purple-700 dark:bg-purple-900/20 dark:text-purple-400" : "bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400"}`}>
                        {p.tipo === "automatico" ? "Automático" : "Manual"}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${cfg.color}`}>{cfg.label}</span>
                    </td>
                    <td className="px-4 py-3 text-gray-700 dark:text-gray-300">—</td>
                    <td className="px-4 py-3 text-xs text-gray-400 font-mono">
                      {p.createdAt ? new Date(p.createdAt).toLocaleString("pt-BR") : "—"}
                    </td>
                    <td className="px-4 py-3">
                      <button onClick={() => setSelectedId(p.id)}
                        className="flex items-center gap-1 px-3 py-1.5 text-xs bg-gray-100 dark:bg-gray-800 hover:bg-orange-100 dark:hover:bg-orange-900/20 text-gray-600 dark:text-gray-400 hover:text-orange-600 dark:hover:text-orange-400 rounded-lg font-medium transition-colors">
                        <Eye size={12} /> Ver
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
  );
}

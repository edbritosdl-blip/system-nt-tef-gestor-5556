import { useState, useRef } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "../lib/api";
import { useDepositante } from "../hooks/use-depositante";
import { authClient } from "../lib/auth";
import { Barcode, Plus, CheckCircle, Package, Trash, ShoppingCart, ArrowRight } from "@phosphor-icons/react";
import { toast } from "sonner";

type Modo = "lista" | "nova" | "executar";

export function SeparacaoPage() {
  const { depositanteId } = useDepositante();
  const { data: session } = authClient.useSession();
  const qc = useQueryClient();
  const [modo, setModo] = useState<Modo>("lista");
  const [selectedSep, setSelectedSep] = useState<number | null>(null);
  const [novaSepDescricao, setNovaSepDescricao] = useState("");
  const [novaSepItens, setNovaSepItens] = useState<{ produtoId: number | null; codigo: string; descricao: string; quantidade: number }[]>([]);
  const [biparCodigo, setBiparCodigo] = useState("");
  const biparRef = useRef<HTMLInputElement>(null);

  const sepsQ = useQuery({
    queryKey: ["separacoes", depositanteId],
    queryFn: async () => {
      const res = await fetch(`/api/separacoes?depositanteId=${depositanteId}`, { credentials: "include" });
      return res.json();
    },
    enabled: !!depositanteId,
  });

  const sepDetailQ = useQuery({
    queryKey: ["separacao", selectedSep],
    queryFn: async () => {
      const res = await fetch(`/api/separacoes/${selectedSep}`, { credentials: "include" });
      return res.json();
    },
    enabled: !!selectedSep,
  });

  const produtosQ = useQuery({
    queryKey: ["produtos-sep", depositanteId],
    queryFn: async () => {
      const res = await api.produtos.$get({ query: { depositanteId: String(depositanteId) } });
      return res.json() as any;
    },
    enabled: !!depositanteId && modo === "nova",
  });

  const criarSep = useMutation({
    mutationFn: async () => {
      const res = await fetch("/api/separacoes", {
        method: "POST", credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          depositanteId,
          descricao: novaSepDescricao || undefined,
          itens: novaSepItens,
          userId: session?.user?.id ?? "",
        }),
      });
      if (!res.ok) throw new Error("Erro ao criar separação");
      return res.json();
    },
    onSuccess: (data: any) => {
      qc.invalidateQueries({ queryKey: ["separacoes"] });
      toast.success("Pedido de separação criado!");
      setSelectedSep(data.separacao?.id);
      setModo("executar");
      setNovaSepItens([]);
      setNovaSepDescricao("");
    },
    onError: () => toast.error("Erro ao criar separação"),
  });

  const biparMutation = useMutation({
    mutationFn: async ({ codigo, qtd }: { codigo: string; qtd: number }) => {
      const res = await fetch(`/api/separacoes/${selectedSep}/bipar`, {
        method: "POST", credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ codigo, quantidade: qtd }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error((data as any).message ?? "Erro");
      return data;
    },
    onSuccess: (data: any) => {
      qc.invalidateQueries({ queryKey: ["separacao", selectedSep] });
      if (data.todosConcluidos) toast.success("Separação concluída!");
      else toast.success("Item bipado!");
      setBiparCodigo("");
      biparRef.current?.focus();
    },
    onError: (err: Error) => {
      toast.error(err.message);
      setBiparCodigo("");
      biparRef.current?.focus();
    },
  });

  const checkoutMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch(`/api/separacoes/${selectedSep}/checkout`, {
        method: "POST", credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: session?.user?.id ?? "" }),
      });
      if (!res.ok) throw new Error("Erro no checkout");
      return res.json();
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["separacoes"] });
      qc.invalidateQueries({ queryKey: ["separacao", selectedSep] });
      toast.success("Checkout realizado! Estoque atualizado.");
      setModo("lista");
      setSelectedSep(null);
    },
    onError: () => toast.error("Erro no checkout"),
  });

  const addItemNova = (produto: any) => {
    if (novaSepItens.find(i => i.codigo === produto.codigo)) {
      toast.warning("Produto já adicionado");
      return;
    }
    setNovaSepItens(prev => [...prev, { produtoId: produto.id, codigo: produto.codigo, descricao: produto.descricao, quantidade: 1 }]);
  };

  const separacoes = (sepsQ.data as any)?.separacoes ?? [];
  const sepDetail = sepDetailQ.data as any;
  const produtos = (produtosQ.data as any)?.produtos ?? [];

  const statusColor = (s: string) => ({
    aberta: "bg-blue-100 text-blue-700 dark:bg-blue-900/20 dark:text-blue-400",
    concluida: "bg-yellow-100 text-yellow-700 dark:bg-yellow-900/20 dark:text-yellow-400",
    finalizada: "bg-green-100 text-green-700 dark:bg-green-900/20 dark:text-green-400",
    cancelada: "bg-gray-100 text-gray-500",
  }[s] ?? "bg-gray-100 text-gray-500");

  if (!depositanteId) return (
    <div className="flex items-center justify-center h-full">
      <div className="text-center">
        <Package size={64} className="text-gray-300 dark:text-gray-700 mx-auto mb-4" />
        <h2 className="text-gray-600 dark:text-gray-400 text-lg font-medium">Selecione um depositante</h2>
      </div>
    </div>
  );

  return (
    <div className="p-6 flex gap-4 h-full">
      {/* Lista de Separações */}
      <div className="w-80 flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <h1 className="text-lg font-bold text-gray-900 dark:text-white">Separações</h1>
          <button onClick={() => { setModo("nova"); setSelectedSep(null); }}
            className="flex items-center gap-1.5 bg-orange-500 hover:bg-orange-600 text-white text-xs font-medium px-3 py-1.5 rounded-lg">
            <Plus size={14} /> Nova
          </button>
        </div>

        <div className="bg-white dark:bg-gray-900 rounded-xl border border-gray-100 dark:border-gray-800 flex-1 overflow-y-auto">
          {separacoes.length === 0 ? (
            <div className="text-center py-10 text-gray-400">
              <ShoppingCart size={32} className="mx-auto mb-2 opacity-30" />
              <p className="text-xs">Nenhuma separação</p>
            </div>
          ) : separacoes.map((s: any) => (
            <button key={s.id} onClick={() => { setSelectedSep(s.id); setModo("executar"); }}
              className={`w-full text-left p-4 border-b border-gray-50 dark:border-gray-800 hover:bg-gray-50 dark:hover:bg-gray-800/50 transition-colors ${selectedSep === s.id ? "bg-orange-50 dark:bg-orange-900/10 border-l-2 border-l-orange-500" : ""}`}>
              <div className="flex items-center justify-between mb-1">
                <span className="text-xs font-mono text-gray-500">#{s.id}</span>
                <span className={`text-[10px] font-medium px-2 py-0.5 rounded-full ${statusColor(s.status)}`}>{s.status}</span>
              </div>
              <p className="text-sm font-medium text-gray-700 dark:text-gray-300 truncate">{s.descricao ?? `Separação #${s.id}`}</p>
              <p className="text-xs text-gray-400 mt-1">{s.createdAt ? new Date(s.createdAt).toLocaleString("pt-BR") : ""}</p>
            </button>
          ))}
        </div>
      </div>

      {/* Painel principal */}
      <div className="flex-1 bg-white dark:bg-gray-900 rounded-xl border border-gray-100 dark:border-gray-800 flex flex-col overflow-hidden">
        {modo === "lista" && !selectedSep && (
          <div className="flex items-center justify-center h-full text-gray-400 dark:text-gray-600">
            <div className="text-center">
              <ShoppingCart size={48} className="mx-auto mb-3 opacity-30" />
              <p className="text-sm">Selecione uma separação ou crie uma nova</p>
            </div>
          </div>
        )}

        {/* Criar nova separação */}
        {modo === "nova" && (
          <div className="p-5 flex flex-col gap-4 overflow-y-auto">
            <h2 className="font-bold text-gray-900 dark:text-white">Nova Separação</h2>
            <input value={novaSepDescricao} onChange={e => setNovaSepDescricao(e.target.value)}
              placeholder="Descrição (opcional)"
              className="border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-sm bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-400" />

            <div className="flex flex-col gap-2">
              <p className="text-xs font-medium text-gray-500">Adicionar produtos:</p>
              <input placeholder="Buscar produto..."
                onChange={e => {/* just visual */}}
                className="border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-sm bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-400" />
              <div className="border border-gray-100 dark:border-gray-800 rounded-lg max-h-40 overflow-y-auto">
                {produtos.slice(0, 50).map((p: any) => (
                  <button key={p.id} onClick={() => addItemNova(p)}
                    className="w-full text-left px-3 py-2 hover:bg-orange-50 dark:hover:bg-orange-900/10 border-b border-gray-50 dark:border-gray-800 flex items-center justify-between">
                    <span className="text-xs truncate">{p.codigo} — {p.descricao}</span>
                    <Plus size={12} className="text-orange-500 shrink-0" />
                  </button>
                ))}
              </div>
            </div>

            {novaSepItens.length > 0 && (
              <div className="flex flex-col gap-2">
                <p className="text-xs font-medium text-gray-500">Itens selecionados ({novaSepItens.length}):</p>
                {novaSepItens.map((it, idx) => (
                  <div key={idx} className="flex items-center gap-2 bg-gray-50 dark:bg-gray-800 rounded-lg px-3 py-2">
                    <span className="flex-1 text-xs truncate">{it.codigo} — {it.descricao}</span>
                    <input type="number" min={1} value={it.quantidade}
                      onChange={e => setNovaSepItens(prev => prev.map((i, j) => j === idx ? { ...i, quantidade: Number(e.target.value) } : i))}
                      className="w-16 text-right border border-gray-200 dark:border-gray-700 rounded px-2 py-1 text-xs bg-white dark:bg-gray-700 focus:outline-none" />
                    <button onClick={() => setNovaSepItens(prev => prev.filter((_, j) => j !== idx))}>
                      <Trash size={14} className="text-red-400 hover:text-red-600" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="flex gap-2">
              <button onClick={() => setModo("lista")}
                className="flex-1 border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-400 py-2 rounded-lg text-sm">
                Cancelar
              </button>
              <button onClick={() => criarSep.mutate()} disabled={novaSepItens.length === 0 || criarSep.isPending}
                className="flex-1 bg-orange-500 hover:bg-orange-600 text-white py-2 rounded-lg text-sm font-medium disabled:opacity-50">
                {criarSep.isPending ? "Criando..." : "Criar Separação"}
              </button>
            </div>
          </div>
        )}

        {/* Executar separação */}
        {modo === "executar" && selectedSep && (
          <>
            <div className="p-5 border-b border-gray-100 dark:border-gray-800">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="font-bold text-gray-900 dark:text-white">{sepDetail?.separacao?.descricao ?? `Separação #${selectedSep}`}</h2>
                  <span className={`text-[10px] font-medium px-2 py-0.5 rounded-full mt-1 inline-block ${statusColor(sepDetail?.separacao?.status)}`}>
                    {sepDetail?.separacao?.status}
                  </span>
                </div>
                {(sepDetail?.separacao?.status === "concluida" || sepDetail?.separacao?.status === "aberta") && (
                  <button onClick={() => checkoutMutation.mutate()} disabled={checkoutMutation.isPending}
                    className="flex items-center gap-2 bg-green-600 hover:bg-green-700 text-white text-sm font-medium px-4 py-2 rounded-lg disabled:opacity-60">
                    <ArrowRight size={16} />
                    {checkoutMutation.isPending ? "Processando..." : "Finalizar Checkout"}
                  </button>
                )}
              </div>

              {/* Bipar */}
              {sepDetail?.separacao?.status !== "finalizada" && (
                <div className="mt-3 flex gap-2">
                  <div className="relative flex-1">
                    <Barcode size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                    <input ref={biparRef} value={biparCodigo}
                      onChange={e => setBiparCodigo(e.target.value)}
                      onKeyDown={e => { if (e.key === "Enter" && biparCodigo.trim()) biparMutation.mutate({ codigo: biparCodigo.trim(), qtd: 1 }); }}
                      placeholder="Bipar código ou Enter para confirmar..."
                      className="w-full pl-9 pr-4 py-2 border border-orange-300 rounded-lg text-sm bg-orange-50 dark:bg-orange-900/10 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500" />
                  </div>
                  <button onClick={() => { if (biparCodigo.trim()) biparMutation.mutate({ codigo: biparCodigo.trim(), qtd: 1 }); }}
                    disabled={!biparCodigo.trim() || biparMutation.isPending}
                    className="bg-orange-500 hover:bg-orange-600 text-white px-4 py-2 rounded-lg text-sm disabled:opacity-50">
                    {biparMutation.isPending ? "..." : "Bipar"}
                  </button>
                </div>
              )}
            </div>

            {/* Itens */}
            <div className="flex-1 overflow-y-auto">
              {sepDetailQ.isLoading ? (
                <div className="flex items-center justify-center h-32">
                  <div className="w-6 h-6 border-4 border-orange-500 border-t-transparent rounded-full animate-spin" />
                </div>
              ) : (
                <table className="w-full text-sm">
                  <thead className="bg-gray-50 dark:bg-gray-800/50">
                    <tr className="text-xs text-gray-500 dark:text-gray-400">
                      <th className="px-4 py-3 text-left font-medium">Código</th>
                      <th className="px-4 py-3 text-left font-medium">Descrição</th>
                      <th className="px-4 py-3 text-right font-medium">Solicitado</th>
                      <th className="px-4 py-3 text-right font-medium">Separado</th>
                      <th className="px-4 py-3 text-center font-medium">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(sepDetail?.itens ?? []).map((item: any) => {
                      const pct = item.quantidadeSolicitada > 0 ? (item.quantidadeSeparada / item.quantidadeSolicitada) * 100 : 0;
                      return (
                        <tr key={item.id} className="border-t border-gray-50 dark:border-gray-800">
                          <td className="px-4 py-3 font-mono text-xs text-gray-600 dark:text-gray-400">{item.codigo}</td>
                          <td className="px-4 py-3 max-w-[180px] truncate">{item.descricao}</td>
                          <td className="px-4 py-3 text-right font-mono">{item.quantidadeSolicitada}</td>
                          <td className="px-4 py-3 text-right font-mono">
                            <span className={item.quantidadeSeparada >= item.quantidadeSolicitada ? "text-green-600 font-bold" : "text-orange-600 font-bold"}>
                              {item.quantidadeSeparada}
                            </span>
                            <div className="w-full bg-gray-100 dark:bg-gray-800 rounded-full h-1 mt-1">
                              <div className={`h-1 rounded-full transition-all ${pct >= 100 ? "bg-green-500" : "bg-orange-400"}`} style={{ width: `${Math.min(100, pct)}%` }} />
                            </div>
                          </td>
                          <td className="px-4 py-3 text-center">
                            <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                              item.status === "ok" ? "bg-green-100 text-green-700 dark:bg-green-900/20 dark:text-green-400"
                              : item.status === "parcial" ? "bg-yellow-100 text-yellow-700 dark:bg-yellow-900/20 dark:text-yellow-400"
                              : "bg-gray-100 text-gray-500"
                            }`}>{item.status}</span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "../lib/api";
import { useDepositante } from "../hooks/use-depositante";
import { authClient } from "../lib/auth";
import { FileText, Warning, CheckCircle, ArrowCounterClockwise, MagnifyingGlass } from "@phosphor-icons/react";
import { toast } from "sonner";

type Etapa = "lista" | "modalidade" | "itens" | "confirmacao";

export function DevolucaoNfPage() {
  const { depositanteId } = useDepositante();
  const { data: session } = authClient.useSession();
  const qc = useQueryClient();

  const [selectedNfe, setSelectedNfe] = useState<number | null>(null);
  const [etapa, setEtapa] = useState<Etapa>("lista");
  const [tipoDevol, setTipoDevol] = useState<"total" | "parcial">("total");
  const [motivo, setMotivo] = useState("");
  const [itensDevolvidos, setItensDevolvidos] = useState<{ nfeItemId: number; quantidadeDevolvida: number }[]>([]);
  const [searchNf, setSearchNf] = useState("");

  const nfesQ = useQuery({
    queryKey: ["nfes-devolucao", depositanteId],
    queryFn: async () => {
      const res = await api.nfes.$get({ query: { depositanteId: String(depositanteId) } });
      return res.json() as any;
    },
    enabled: !!depositanteId,
  });

  const nfeDetailQ = useQuery({
    queryKey: ["nfe-dev", selectedNfe],
    queryFn: async () => {
      const res = await api.nfes[":id"].$get({ param: { id: String(selectedNfe) } });
      return res.json() as any;
    },
    enabled: !!selectedNfe,
  });

  const confirmarDevolucao = useMutation({
    mutationFn: async () => {
      const res = await fetch("/api/devolucoes/confirmar", {
        method: "POST", credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nfeId: selectedNfe,
          depositanteId,
          tipo: tipoDevol,
          motivo,
          itens: tipoDevol === "total"
            ? (nfeDetailQ.data as any)?.itens?.map((i: any) => ({ nfeItemId: i.id, quantidadeDevolvida: i.quantidade }))
            : itensDevolvidos.filter(i => i.quantidadeDevolvida > 0),
          userId: session?.user?.id ?? "",
        }),
      });
      if (!res.ok) throw new Error("Erro ao confirmar devolução");
      return res.json();
    },
    onSuccess: (data: any) => {
      qc.invalidateQueries({ queryKey: ["nfes-devolucao"] });
      qc.invalidateQueries({ queryKey: ["nfes"] });
      toast.success(`Devolução confirmada! ${data.estornosRealizados} item(ns) estornado(s).`);
      setEtapa("lista");
      setSelectedNfe(null);
      setItensDevolvidos([]);
      setMotivo("");
    },
    onError: () => toast.error("Erro ao confirmar devolução"),
  });

  const nfes = ((nfesQ.data as any)?.nfes ?? []).filter((n: any) =>
    ["processada", "devolvida_parcial"].includes(n.status)
  ).filter((n: any) =>
    !searchNf || n.numero?.includes(searchNf) || n.emitenteNome?.toLowerCase().includes(searchNf.toLowerCase())
  );

  const nfeDetail = nfeDetailQ.data as any;
  const itensNfe = nfeDetail?.itens ?? [];

  const iniciarDevolucao = (tipo: "total" | "parcial") => {
    setTipoDevol(tipo);
    if (tipo === "total") {
      setEtapa("confirmacao");
    } else {
      // Inicializa itens com qtd 0
      setItensDevolvidos(itensNfe.map((i: any) => ({ nfeItemId: i.id, quantidadeDevolvida: 0 })));
      setEtapa("itens");
    }
  };

  const statusColor = (s: string) => ({
    processada: "bg-green-100 text-green-700 dark:bg-green-900/20 dark:text-green-400",
    devolvida_parcial: "bg-orange-100 text-orange-700 dark:bg-orange-900/20 dark:text-orange-400",
    devolvida: "bg-gray-100 text-gray-500",
    pendente: "bg-yellow-100 text-yellow-700 dark:bg-yellow-900/20 dark:text-yellow-400",
  }[s] ?? "bg-gray-100 text-gray-500");

  if (!depositanteId) return (
    <div className="flex items-center justify-center h-full">
      <div className="text-center">
        <ArrowCounterClockwise size={64} className="text-gray-300 dark:text-gray-700 mx-auto mb-4" />
        <h2 className="text-gray-600 dark:text-gray-400 text-lg font-medium">Selecione um depositante</h2>
      </div>
    </div>
  );

  return (
    <div className="p-6 flex gap-4 h-full">
      {/* Lista de NFs */}
      <div className="w-80 flex flex-col gap-3">
        <h1 className="text-lg font-bold text-gray-900 dark:text-white">Devolução / Cancelamento</h1>

        <div className="relative">
          <MagnifyingGlass size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input value={searchNf} onChange={e => setSearchNf(e.target.value)}
            placeholder="Buscar NF ou emitente..."
            className="w-full pl-8 pr-4 py-2 border border-gray-200 dark:border-gray-700 rounded-lg text-sm bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-400" />
        </div>

        <div className="bg-white dark:bg-gray-900 rounded-xl border border-gray-100 dark:border-gray-800 flex-1 overflow-y-auto">
          {nfesQ.isLoading ? (
            <div className="flex items-center justify-center py-8">
              <div className="w-6 h-6 border-4 border-orange-500 border-t-transparent rounded-full animate-spin" />
            </div>
          ) : nfes.length === 0 ? (
            <div className="text-center py-10 text-gray-400">
              <FileText size={32} className="mx-auto mb-2 opacity-30" />
              <p className="text-xs">Nenhuma NF processada</p>
              <p className="text-xs opacity-60 mt-1">Apenas NFs com status "processada"</p>
            </div>
          ) : nfes.map((nf: any) => (
            <button key={nf.id} onClick={() => { setSelectedNfe(nf.id); setEtapa("modalidade"); }}
              className={`w-full text-left p-4 border-b border-gray-50 dark:border-gray-800 hover:bg-gray-50 dark:hover:bg-gray-800/50 transition-colors ${selectedNfe === nf.id ? "bg-orange-50 dark:bg-orange-900/10 border-l-2 border-l-orange-500" : ""}`}>
              <div className="flex items-center justify-between mb-1">
                <span className="font-mono text-xs text-gray-600 dark:text-gray-400">NF {nf.numero}/{nf.serie}</span>
                <span className={`text-[10px] font-medium px-2 py-0.5 rounded-full ${statusColor(nf.status)}`}>{nf.status}</span>
              </div>
              <p className="text-xs text-gray-500 truncate">{nf.emitenteNome ?? "—"}</p>
              <p className="text-xs font-semibold text-gray-700 dark:text-gray-300 mt-1">
                R$ {(nf.valorTotal ?? 0).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
              </p>
            </button>
          ))}
        </div>
      </div>

      {/* Painel de devolução */}
      <div className="flex-1 bg-white dark:bg-gray-900 rounded-xl border border-gray-100 dark:border-gray-800 flex flex-col overflow-hidden">
        {!selectedNfe || etapa === "lista" ? (
          <div className="flex items-center justify-center h-full text-gray-400 dark:text-gray-600">
            <div className="text-center">
              <ArrowCounterClockwise size={48} className="mx-auto mb-3 opacity-30" />
              <p className="text-sm">Selecione uma NF para iniciar devolução</p>
            </div>
          </div>
        ) : (
          <>
            {/* Header NF */}
            <div className="p-5 border-b border-gray-100 dark:border-gray-800">
              <h2 className="font-bold text-gray-900 dark:text-white">
                NF {nfeDetail?.nfe?.numero ?? "—"}/{nfeDetail?.nfe?.serie ?? "—"}
              </h2>
              <p className="text-sm text-gray-500">{nfeDetail?.nfe?.emitenteNome ?? "—"}</p>
              <p className="text-xs text-gray-400 mt-1 font-mono">{nfeDetail?.nfe?.chaveAcesso}</p>
            </div>

            {/* Etapa: Escolher modalidade */}
            {etapa === "modalidade" && (
              <div className="p-6 flex flex-col gap-5">
                <div className="flex items-center gap-2 text-orange-600">
                  <Warning size={20} />
                  <h3 className="font-semibold">Escolha o tipo de devolução</h3>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <button onClick={() => iniciarDevolucao("total")}
                    className="border-2 border-red-300 hover:border-red-500 hover:bg-red-50 dark:hover:bg-red-900/10 rounded-xl p-5 text-left transition-colors">
                    <ArrowCounterClockwise size={28} className="text-red-500 mb-2" />
                    <h4 className="font-bold text-gray-900 dark:text-white">Devolução Total</h4>
                    <p className="text-xs text-gray-500 mt-1">Todos os itens são devolvidos com as quantidades originais da NF</p>
                  </button>
                  <button onClick={() => iniciarDevolucao("parcial")}
                    className="border-2 border-orange-300 hover:border-orange-500 hover:bg-orange-50 dark:hover:bg-orange-900/10 rounded-xl p-5 text-left transition-colors">
                    <FileText size={28} className="text-orange-500 mb-2" />
                    <h4 className="font-bold text-gray-900 dark:text-white">Devolução Parcial</h4>
                    <p className="text-xs text-gray-500 mt-1">Escolha quais itens e quantidades serão devolvidos</p>
                  </button>
                </div>
                <div className="flex flex-col gap-1">
                  <label className="text-xs font-medium text-gray-500">Motivo (opcional)</label>
                  <input value={motivo} onChange={e => setMotivo(e.target.value)}
                    placeholder="Ex: Mercadoria avariada, produto errado..."
                    className="border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-sm bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-400" />
                </div>
              </div>
            )}

            {/* Etapa: Escolher itens parciais */}
            {etapa === "itens" && (
              <div className="flex flex-col flex-1 overflow-hidden">
                <div className="px-5 py-3 bg-orange-50 dark:bg-orange-900/10 flex items-center gap-2">
                  <Warning size={16} className="text-orange-500" />
                  <p className="text-sm text-orange-700 dark:text-orange-400">Informe a quantidade a devolver por item (deixe 0 para não devolver)</p>
                </div>
                <div className="flex-1 overflow-y-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-gray-50 dark:bg-gray-800/50 sticky top-0">
                      <tr className="text-xs text-gray-500 dark:text-gray-400">
                        <th className="px-4 py-3 text-left font-medium">Código</th>
                        <th className="px-4 py-3 text-left font-medium">Descrição</th>
                        <th className="px-4 py-3 text-right font-medium">Qtd. NF</th>
                        <th className="px-4 py-3 text-right font-medium">Qtd. Devolver</th>
                      </tr>
                    </thead>
                    <tbody>
                      {itensNfe.map((item: any) => {
                        const itemDev = itensDevolvidos.find(i => i.nfeItemId === item.id);
                        return (
                          <tr key={item.id} className="border-t border-gray-50 dark:border-gray-800">
                            <td className="px-4 py-3 font-mono text-xs text-gray-600 dark:text-gray-400">{item.codigo}</td>
                            <td className="px-4 py-3 max-w-[200px] truncate">{item.descricao}</td>
                            <td className="px-4 py-3 text-right font-mono">{item.quantidade}</td>
                            <td className="px-4 py-3 text-right">
                              <input type="number" min={0} max={item.quantidade} step={0.001}
                                value={itemDev?.quantidadeDevolvida ?? 0}
                                onChange={e => {
                                  const val = Math.min(item.quantidade, Math.max(0, Number(e.target.value)));
                                  setItensDevolvidos(prev => prev.map(i => i.nfeItemId === item.id ? { ...i, quantidadeDevolvida: val } : i));
                                }}
                                className="w-24 text-right border border-gray-200 dark:border-gray-700 rounded px-2 py-1 text-xs font-mono focus:outline-none focus:ring-1 focus:ring-orange-400 dark:bg-gray-800 dark:text-white" />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <div className="p-4 border-t border-gray-100 dark:border-gray-800 flex justify-between gap-3">
                  <button onClick={() => setEtapa("modalidade")}
                    className="flex-1 border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-400 py-2 rounded-lg text-sm">
                    Voltar
                  </button>
                  <button onClick={() => setEtapa("confirmacao")}
                    disabled={itensDevolvidos.every(i => i.quantidadeDevolvida === 0)}
                    className="flex-1 bg-orange-500 hover:bg-orange-600 text-white py-2 rounded-lg text-sm font-medium disabled:opacity-50">
                    Revisar e Confirmar
                  </button>
                </div>
              </div>
            )}

            {/* Etapa: Confirmação final */}
            {etapa === "confirmacao" && (
              <div className="p-6 flex flex-col gap-4 overflow-y-auto">
                <div className="flex items-center gap-2 text-red-600">
                  <Warning size={20} />
                  <h3 className="font-bold">Confirmação Final de Devolução</h3>
                </div>
                <div className="bg-red-50 dark:bg-red-900/10 border border-red-200 dark:border-red-800 rounded-xl p-4">
                  <p className="text-sm font-semibold text-red-700 dark:text-red-400 mb-3">
                    {tipoDevol === "total" ? "Devolução TOTAL — todos os itens serão estornados:" : "Devolução PARCIAL — itens a estornar:"}
                  </p>
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="text-gray-500 border-b border-red-200 dark:border-red-800">
                        <th className="py-1 text-left">Produto</th>
                        <th className="py-1 text-right">Qtd. Original</th>
                        <th className="py-1 text-right">Qtd. Devolver</th>
                      </tr>
                    </thead>
                    <tbody>
                      {tipoDevol === "total"
                        ? itensNfe.map((i: any) => (
                          <tr key={i.id} className="border-b border-red-100 dark:border-red-900">
                            <td className="py-1.5">{i.codigo} — {i.descricao}</td>
                            <td className="py-1.5 text-right font-mono">{i.quantidade}</td>
                            <td className="py-1.5 text-right font-mono font-bold text-red-600">{i.quantidade}</td>
                          </tr>
                        ))
                        : itensDevolvidos.filter(i => i.quantidadeDevolvida > 0).map(itemDev => {
                          const nfeItem = itensNfe.find((i: any) => i.id === itemDev.nfeItemId);
                          return (
                            <tr key={itemDev.nfeItemId} className="border-b border-red-100 dark:border-red-900">
                              <td className="py-1.5">{nfeItem?.codigo} — {nfeItem?.descricao}</td>
                              <td className="py-1.5 text-right font-mono">{nfeItem?.quantidade}</td>
                              <td className="py-1.5 text-right font-mono font-bold text-red-600">{itemDev.quantidadeDevolvida}</td>
                            </tr>
                          );
                        })
                      }
                    </tbody>
                  </table>
                  {motivo && <p className="text-xs text-gray-500 mt-3">Motivo: <strong>{motivo}</strong></p>}
                </div>

                <div className="bg-yellow-50 dark:bg-yellow-900/10 border border-yellow-200 dark:border-yellow-800 rounded-lg p-3">
                  <p className="text-xs text-yellow-800 dark:text-yellow-400">
                    <strong>Atenção:</strong> Esta ação irá estornar o saldo no estoque e marcar a NF como "{tipoDevol === "total" ? "devolvida" : "devolvida_parcial"}". Esta operação não pode ser desfeita.
                  </p>
                </div>

                <div className="flex gap-3">
                  <button onClick={() => setEtapa(tipoDevol === "total" ? "modalidade" : "itens")}
                    className="flex-1 border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-400 py-2.5 rounded-lg text-sm">
                    Voltar
                  </button>
                  <button onClick={() => confirmarDevolucao.mutate()} disabled={confirmarDevolucao.isPending}
                    className="flex-1 bg-red-600 hover:bg-red-700 text-white py-2.5 rounded-lg text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-60">
                    <CheckCircle size={16} />
                    {confirmarDevolucao.isPending ? "Estornando..." : "CONFIRMAR DEVOLUÇÃO"}
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "../lib/api";
import { useDepositante } from "../hooks/use-depositante";
import { authClient } from "../lib/auth";
import {
  DeviceMobile, CheckCircle, XCircle, Scales, ArrowsLeftRight, Clock, User,
} from "@phosphor-icons/react";

const STATUS_TABS = [
  { value: "pendente", label: "Pendentes" },
  { value: "aprovada", label: "Aprovadas" },
  { value: "rejeitada", label: "Rejeitadas" },
];

export function AprovacoesColetorPage() {
  const { depositanteId } = useDepositante();
  const qc = useQueryClient();
  const { data: session } = authClient.useSession();
  const user = session?.user as any;
  const [status, setStatus] = useState("pendente");
  const [rejeitando, setRejeitando] = useState<number | null>(null);
  const [motivoRej, setMotivoRej] = useState("");

  const q = useQuery({
    queryKey: ["aprovacoes-coletor", depositanteId, status],
    queryFn: async () =>
      (await api["aprovacoes-coletor"].$get({ query: { depositanteId: String(depositanteId || 0), status } })).json(),
  });

  const aprovar = useMutation({
    mutationFn: async (id: number) =>
      (await api["aprovacoes-coletor"][":id"].aprovar.$post({
        param: { id: String(id) },
        json: { aprovadorId: user?.id, aprovadorNome: user?.name },
      })).json(),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["aprovacoes-coletor"] }),
  });

  const rejeitar = useMutation({
    mutationFn: async (id: number) =>
      (await api["aprovacoes-coletor"][":id"].rejeitar.$post({
        param: { id: String(id) },
        json: { aprovadorId: user?.id, aprovadorNome: user?.name, motivoRejeicao: motivoRej },
      })).json(),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["aprovacoes-coletor"] });
      setRejeitando(null);
      setMotivoRej("");
    },
  });

  const lista: any[] = (q.data as any)?.aprovacoes ?? [];

  return (
    <div className="p-4 md:p-6 max-w-5xl mx-auto">
      {/* Header */}
      <div className="flex items-center gap-3 mb-6">
        <div className="w-12 h-12 rounded-xl bg-orange-500 flex items-center justify-center">
          <DeviceMobile size={26} weight="fill" className="text-white" />
        </div>
        <div>
          <h1 className="text-xl md:text-2xl font-bold text-gray-900 dark:text-white">Aprovações do Coletor RF</h1>
          <p className="text-sm text-gray-500 dark:text-gray-400">
            Ajustes de estoque e movimentações enviados pelo coletor aguardando sua autorização
          </p>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-2 mb-5">
        {STATUS_TABS.map((t) => (
          <button
            key={t.value}
            onClick={() => setStatus(t.value)}
            className={`px-4 py-2 rounded-lg text-sm font-semibold transition ${
              status === t.value
                ? "bg-orange-500 text-white"
                : "bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {q.isLoading ? (
        <div className="text-center py-16 text-gray-400">Carregando…</div>
      ) : lista.length === 0 ? (
        <div className="text-center py-16 bg-white dark:bg-gray-800 rounded-2xl border border-gray-100 dark:border-gray-700">
          <CheckCircle size={48} className="text-green-400 mx-auto mb-3" weight="duotone" />
          <p className="text-gray-500 dark:text-gray-400 font-medium">Nenhuma solicitação {STATUS_TABS.find(s => s.value === status)?.label.toLowerCase()}</p>
        </div>
      ) : (
        <div className="grid gap-3">
          {lista.map((a) => {
            const isAjuste = a.tipo === "ajuste_estoque";
            return (
              <div key={a.id} className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-100 dark:border-gray-700 p-5">
                <div className="flex items-start justify-between mb-3">
                  <div className="flex items-center gap-2">
                    <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-bold ${
                      isAjuste ? "bg-blue-50 text-blue-600 dark:bg-blue-900/20 dark:text-blue-400"
                               : "bg-pink-50 text-pink-600 dark:bg-pink-900/20 dark:text-pink-400"
                    }`}>
                      {isAjuste ? <Scales size={14} weight="bold" /> : <ArrowsLeftRight size={14} weight="bold" />}
                      {isAjuste ? "Ajuste de estoque" : "Movimentação de posição"}
                    </span>
                  </div>
                  <span className="flex items-center gap-1 text-xs text-gray-400">
                    <User size={13} /> {a.solicitanteNome ?? "operador"}
                  </span>
                </div>

                <p className="font-bold text-gray-900 dark:text-white">{a.produtoDescricao ?? a.produtoCodigo}</p>
                <p className="text-xs text-gray-500 font-mono mb-3">{a.produtoCodigo}</p>

                {isAjuste ? (
                  <div className="flex items-center gap-2 text-sm">
                    <span className="text-gray-500 dark:text-gray-400">De</span>
                    <span className="font-bold text-gray-700 dark:text-gray-200">{a.quantidadeAnterior ?? 0}</span>
                    <span className="text-gray-400">→</span>
                    <span className={`font-bold text-lg ${(a.quantidadeNova ?? 0) > (a.quantidadeAnterior ?? 0) ? "text-green-600" : "text-red-600"}`}>
                      {a.quantidadeNova ?? 0}
                    </span>
                  </div>
                ) : (
                  <div className="flex items-center gap-2 text-sm flex-wrap">
                    <span className="px-2 py-1 rounded bg-gray-100 dark:bg-gray-700 font-semibold">{a.posicaoOrigem ?? "?"}</span>
                    <span className="text-gray-400">→</span>
                    <span className="px-2 py-1 rounded bg-gray-100 dark:bg-gray-700 font-semibold">{a.posicaoDestino ?? "?"}</span>
                    <span className="ml-1 font-bold text-gray-700 dark:text-gray-200">{a.quantidadeMovimentada ?? 0} un</span>
                  </div>
                )}

                {a.motivo ? <p className="text-sm text-gray-500 dark:text-gray-400 italic mt-2">Motivo: {a.motivo}</p> : null}

                {a.status === "rejeitada" && a.motivoRejeicao ? (
                  <p className="text-sm text-red-500 mt-2">Rejeição: {a.motivoRejeicao}</p>
                ) : null}
                {a.status === "aprovada" ? (
                  <p className="text-sm text-green-600 mt-2 flex items-center gap-1"><CheckCircle size={15} weight="fill" /> Aprovada por {a.aprovadorNome ?? "—"}</p>
                ) : null}

                {/* Ações apenas para pendentes */}
                {a.status === "pendente" && (
                  rejeitando === a.id ? (
                    <div className="mt-4 flex gap-2">
                      <input
                        autoFocus
                        value={motivoRej}
                        onChange={(e) => setMotivoRej(e.target.value)}
                        placeholder="Motivo da rejeição (opcional)"
                        className="flex-1 px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-600 dark:bg-gray-700 text-sm"
                      />
                      <button onClick={() => rejeitar.mutate(a.id)} disabled={rejeitar.isPending}
                        className="px-4 py-2 rounded-lg bg-red-500 text-white text-sm font-semibold hover:bg-red-600 disabled:opacity-60">
                        Confirmar
                      </button>
                      <button onClick={() => { setRejeitando(null); setMotivoRej(""); }}
                        className="px-4 py-2 rounded-lg bg-gray-100 dark:bg-gray-700 text-sm font-semibold">
                        Cancelar
                      </button>
                    </div>
                  ) : (
                    <div className="mt-4 flex gap-3">
                      <button onClick={() => setRejeitando(a.id)}
                        className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-red-300 text-red-600 text-sm font-bold hover:bg-red-50 dark:hover:bg-red-900/20">
                        <XCircle size={18} weight="bold" /> Rejeitar
                      </button>
                      <button onClick={() => aprovar.mutate(a.id)} disabled={aprovar.isPending}
                        className="flex-[2] flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-green-600 text-white text-sm font-bold hover:bg-green-700 disabled:opacity-60">
                        <CheckCircle size={18} weight="bold" /> Aprovar e aplicar
                      </button>
                    </div>
                  )
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default AprovacoesColetorPage;

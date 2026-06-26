import { useState, useRef, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "../lib/api";
import { useDepositante } from "../hooks/use-depositante";
import { ClipboardText, Plus, Barcode, CheckCircle, Warning, ArrowCounterClockwise } from "@phosphor-icons/react";
import { authClient } from "../lib/auth";

const CATEGORIAS = ["Vinhos e bebidas","Queijos e frios","Azeites e conservas","Chocolates e doces",
  "Pães e massas artesanais","Temperos e especiarias","Cafés e chás","Cervejas artesanais",
  "Produtos orgânicos","Carnes e Kits Churrasco","Utensílios para Churrasco","Outros"];

function NovoInventarioModal({ depositanteId, userId, onClose }: any) {
  const qc = useQueryClient();
  const [form, setForm] = useState({ nome: "", tipo: "ciclico", filtroCategoria: "" });
  const save = useMutation({
    mutationFn: async () =>
      (await api.inventarios.$post({ json: { depositanteId, userId, ...form, filtroCategoria: form.filtroCategoria || null } })).json(),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["inventarios"] }); onClose(); },
  });
  const f = (k: string) => (e: any) => setForm(v => ({ ...v, [k]: e.target.value }));
  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-white dark:bg-gray-900 rounded-2xl shadow-2xl w-full max-w-sm">
        <div className="flex items-center justify-between p-5 border-b border-gray-100 dark:border-gray-800">
          <h2 className="font-bold text-gray-900 dark:text-white">Novo Inventário</h2>
          <button onClick={onClose} className="text-gray-400 text-xl">&times;</button>
        </div>
        <div className="p-5 flex flex-col gap-4">
          <div>
            <label className="text-xs font-medium text-gray-600 dark:text-gray-400 mb-1 block">Nome / Referência</label>
            <input value={form.nome} onChange={f("nome")} placeholder="Ex: Inventário Julho/2025"
              className="w-full border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-sm bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-400" />
          </div>
          <div>
            <label className="text-xs font-medium text-gray-600 dark:text-gray-400 mb-1 block">Tipo</label>
            <select value={form.tipo} onChange={f("tipo")}
              className="w-full border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-sm bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-400">
              <option value="ciclico">Cíclico (seleção de categoria)</option>
              <option value="geral">Geral (todos os produtos)</option>
            </select>
          </div>
          {form.tipo === "ciclico" && (
            <div>
              <label className="text-xs font-medium text-gray-600 dark:text-gray-400 mb-1 block">Filtrar por Categoria</label>
              <select value={form.filtroCategoria} onChange={f("filtroCategoria")}
                className="w-full border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-sm bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-400">
                <option value="">Todas as categorias</option>
                {CATEGORIAS.map(c => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
          )}
        </div>
        <div className="flex justify-end gap-3 p-5 border-t border-gray-100 dark:border-gray-800">
          <button onClick={onClose} className="px-4 py-2 text-sm rounded-lg border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-400">Cancelar</button>
          <button onClick={() => save.mutate()} disabled={save.isPending || !form.nome}
            className="px-4 py-2 text-sm rounded-lg bg-orange-500 hover:bg-orange-600 text-white font-medium disabled:opacity-60">
            {save.isPending ? "Criando..." : "Criar Inventário"}
          </button>
        </div>
      </div>
    </div>
  );
}

function InventarioDetalhe({ invId, depositanteId, userId, onBack }: any) {
  const qc = useQueryClient();
  const [scan, setScan] = useState("");
  const [lastScan, setLastScan] = useState<number | null>(null);
  const [lastScanTs, setLastScanTs] = useState<number>(0);
  const scanRef = useRef<HTMLInputElement>(null);

  const invQ = useQuery({
    queryKey: ["inventario", invId],
    queryFn: async () => (await api.inventarios[":id"].$get({ param: { id: String(invId) } })).json(),
    refetchInterval: 5000,
  });

  const produtosQ = useQuery({
    queryKey: ["produtos", depositanteId],
    queryFn: async () => (await api.produtos.$get({ query: { depositanteId: String(depositanteId) } })).json(),
  });

  const contar = useMutation({
    mutationFn: async ({ itemId, quantidadeContada }: any) =>
      (await api.inventarios[":id"].contar.$post({ param: { id: String(invId) }, json: { itemId, quantidadeContada, userId } })).json(),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["inventario", invId] }),
  });

  const aplicar = useMutation({
    mutationFn: async () =>
      (await api.inventarios[":id"]["aplicar-ajustes"].$post({ param: { id: String(invId) }, json: { userId } })).json(),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["inventario", invId] }); onBack(); },
  });

  const inv = (invQ.data as any)?.inventario;
  const itens: any[] = (invQ.data as any)?.itens ?? [];
  const produtos: any[] = (produtosQ.data as any)?.produtos ?? [];

  // Auto-focus scan field
  useEffect(() => { if (inv?.status === "aberto") scanRef.current?.focus(); }, [inv?.status]);

  const handleScanEnter = () => {
    if (!scan.trim()) return;
    const produto = produtos.find(p => p.barcode === scan.trim() || p.ean === scan.trim() || p.codigo === scan.trim());
    if (!produto) { setScan(""); return; }
    const item = itens.find(i => i.produtoId === produto.id);
    if (!item) { setScan(""); return; }
    const now = Date.now();
    // Double scan = +1
    const qty = lastScan === item.id && now - lastScanTs < 2000
      ? (item.quantidadeContada ?? 0) + 1
      : 1;
    setLastScan(item.id);
    setLastScanTs(now);
    contar.mutate({ itemId: item.id, quantidadeContada: qty });
    setScan("");
  };

  const total = itens.length;
  const contados = itens.filter(i => i.quantidadeContada !== null).length;
  const divergentes = itens.filter(i => i.quantidadeContada !== null && i.diferenca !== 0).length;

  return (
    <div className="p-6 flex flex-col gap-4 h-full">
      <div className="flex items-center gap-4">
        <button onClick={onBack} className="text-gray-500 hover:text-gray-900 dark:hover:text-white text-sm font-medium">&larr; Voltar</button>
        <h1 className="font-bold text-gray-900 dark:text-white text-lg">{inv?.nome ?? "Inventário"}</h1>
        <span className={`ml-2 px-2 py-0.5 text-xs rounded-full font-medium ${inv?.status === "aberto" ? "bg-blue-100 text-blue-700" : "bg-green-100 text-green-700"}`}>
          {inv?.status ?? "—"}
        </span>
      </div>

      {/* Progress + Scan */}
      <div className="grid grid-cols-3 gap-4">
        <div className="bg-white dark:bg-gray-900 rounded-xl shadow-sm border border-gray-100 dark:border-gray-800 p-4">
          <div className="text-2xl font-bold text-gray-900 dark:text-white">{contados}/{total}</div>
          <div className="text-xs text-gray-500 dark:text-gray-400 mt-1">Itens contados</div>
          <div className="mt-2 bg-gray-200 dark:bg-gray-700 rounded-full h-1.5">
            <div className="bg-orange-500 h-1.5 rounded-full transition-all" style={{ width: total > 0 ? `${(contados/total)*100}%` : "0%" }} />
          </div>
        </div>
        <div className="bg-white dark:bg-gray-900 rounded-xl shadow-sm border border-gray-100 dark:border-gray-800 p-4">
          <div className="text-2xl font-bold text-red-500">{divergentes}</div>
          <div className="text-xs text-gray-500 dark:text-gray-400 mt-1">Divergências</div>
        </div>
        {inv?.status === "aberto" && (
          <div className="bg-white dark:bg-gray-900 rounded-xl shadow-sm border border-gray-100 dark:border-gray-800 p-4">
            <label className="text-xs font-medium text-gray-600 dark:text-gray-400 mb-1 block">Scanner / Código</label>
            <input ref={scanRef} value={scan} onChange={e => setScan(e.target.value)}
              onKeyDown={e => e.key === "Enter" && handleScanEnter()}
              placeholder="Leia o código ou digite..."
              className="w-full border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-sm font-mono bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-400" />
          </div>
        )}
      </div>

      {/* Items list */}
      <div className="flex-1 bg-white dark:bg-gray-900 rounded-xl shadow-sm border border-gray-100 dark:border-gray-800 overflow-hidden flex flex-col">
        <div className="px-4 py-3 border-b border-gray-100 dark:border-gray-800 flex items-center justify-between">
          <span className="text-sm font-semibold text-gray-900 dark:text-white">Itens do Inventário</span>
          {inv?.status === "aberto" && contados > 0 && (
            <button onClick={() => { if (confirm("Aplicar ajustes e encerrar inventário?")) aplicar.mutate(); }}
              disabled={aplicar.isPending}
              className="flex items-center gap-2 px-4 py-1.5 bg-green-600 hover:bg-green-700 text-white text-xs font-medium rounded-lg disabled:opacity-60">
              <CheckCircle size={14} />
              {aplicar.isPending ? "Aplicando..." : "Aplicar Ajustes e Encerrar"}
            </button>
          )}
        </div>
        <div className="overflow-y-auto flex-1">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-gray-50 dark:bg-gray-800">
              <tr>
                {["Produto", "Cód.", "Sistema", "Contado", "Diferença", "Status"].map(h => (
                  <th key={h} className="px-4 py-2 text-left text-xs font-semibold text-gray-500 dark:text-gray-400">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {itens.map((item: any) => {
                const prod = produtos.find(p => p.id === item.produtoId);
                const diff = item.diferenca;
                return (
                  <tr key={item.id} className="border-t border-gray-50 dark:border-gray-800 hover:bg-gray-50/50 dark:hover:bg-gray-800/50">
                    <td className="px-4 py-2.5 font-medium text-gray-900 dark:text-white">{prod?.nome ?? `Produto #${item.produtoId}`}</td>
                    <td className="px-4 py-2.5 font-mono text-xs text-gray-500 dark:text-gray-400">{prod?.codigo ?? "—"}</td>
                    <td className="px-4 py-2.5 text-gray-700 dark:text-gray-300">{item.quantidadeSistema ?? 0}</td>
                    <td className="px-4 py-2.5">
                      {inv?.status === "aberto" ? (
                        <input
                          type="number" min={0}
                          defaultValue={item.quantidadeContada ?? ""}
                          onBlur={e => {
                            const v = Number(e.target.value);
                            if (!isNaN(v) && v !== item.quantidadeContada)
                              contar.mutate({ itemId: item.id, quantidadeContada: v });
                          }}
                          className="w-20 border border-gray-200 dark:border-gray-700 rounded px-2 py-1 text-sm bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-400" />
                      ) : (
                        <span className="text-gray-700 dark:text-gray-300">{item.quantidadeContada ?? "—"}</span>
                      )}
                    </td>
                    <td className="px-4 py-2.5">
                      {diff !== null && diff !== undefined ? (
                        <span className={`font-semibold ${diff === 0 ? "text-green-600" : diff > 0 ? "text-blue-600" : "text-red-600"}`}>
                          {diff > 0 ? `+${diff}` : diff}
                        </span>
                      ) : "—"}
                    </td>
                    <td className="px-4 py-2.5">
                      {item.ajustado ? (
                        <span className="text-xs bg-green-100 text-green-700 dark:bg-green-900/20 dark:text-green-400 px-2 py-0.5 rounded-full">Ajustado</span>
                      ) : item.quantidadeContada !== null ? (
                        <span className={`text-xs px-2 py-0.5 rounded-full ${diff === 0 ? "bg-green-100 text-green-700" : "bg-yellow-100 text-yellow-700"}`}>
                          {diff === 0 ? "OK" : "Divergente"}
                        </span>
                      ) : (
                        <span className="text-xs bg-gray-100 text-gray-500 dark:bg-gray-800 px-2 py-0.5 rounded-full">Pendente</span>
                      )}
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

export function InventarioPage() {
  const { depositanteId } = useDepositante();
  const { data: session } = authClient.useSession();
  const userId = (session?.user as any)?.id ?? "";
  const [showModal, setShowModal] = useState(false);
  const [selectedId, setSelectedId] = useState<number | null>(null);

  const invQ = useQuery({
    queryKey: ["inventarios", depositanteId],
    queryFn: async () => (await api.inventarios.$get({ query: { depositanteId: String(depositanteId) } })).json(),
    enabled: !!depositanteId,
  });

  const inventarios: any[] = (invQ.data as any)?.inventarios ?? [];

  if (selectedId) return <InventarioDetalhe invId={selectedId} depositanteId={depositanteId} userId={userId} onBack={() => setSelectedId(null)} />;

  return (
    <div className="p-6 flex flex-col gap-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Inventário Cíclico</h1>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">Contagem e conferência do estoque</p>
        </div>
        <button onClick={() => setShowModal(true)}
          className="flex items-center gap-2 px-4 py-2.5 bg-orange-500 hover:bg-orange-600 text-white rounded-xl font-medium text-sm shadow-sm transition-colors">
          <Plus size={16} /> Novo Inventário
        </button>
      </div>

      {invQ.isLoading ? (
        <div className="text-center py-16 text-gray-400 dark:text-gray-600">Carregando...</div>
      ) : inventarios.length === 0 ? (
        <div className="text-center py-16">
          <ClipboardText size={48} className="mx-auto text-gray-300 dark:text-gray-700 mb-3" />
          <p className="text-gray-500 dark:text-gray-400 font-medium">Nenhum inventário criado ainda</p>
          <p className="text-sm text-gray-400 dark:text-gray-600 mt-1">Crie um inventário para iniciar a contagem</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {inventarios.map((inv: any) => (
            <button key={inv.id} onClick={() => setSelectedId(inv.id)}
              className="bg-white dark:bg-gray-900 rounded-xl shadow-sm border border-gray-100 dark:border-gray-800 p-5 text-left hover:border-orange-400 hover:shadow-md transition-all">
              <div className="flex items-start justify-between mb-3">
                <div>
                  <div className="font-semibold text-gray-900 dark:text-white">{inv.nome}</div>
                  <div className="text-xs text-gray-500 dark:text-gray-400 mt-0.5 capitalize">{inv.tipo} {inv.filtroCategoria ? `· ${inv.filtroCategoria}` : ""}</div>
                </div>
                <span className={`px-2 py-0.5 text-xs rounded-full font-medium ${inv.status === "aberto" ? "bg-blue-100 text-blue-700" : "bg-green-100 text-green-700"}`}>
                  {inv.status}
                </span>
              </div>
              <div className="text-xs text-gray-400 dark:text-gray-600">
                {new Date(inv.createdAt).toLocaleDateString("pt-BR")}
              </div>
            </button>
          ))}
        </div>
      )}

      {showModal && <NovoInventarioModal depositanteId={depositanteId} userId={userId} onClose={() => setShowModal(false)} />}
    </div>
  );
}

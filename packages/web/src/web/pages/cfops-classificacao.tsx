import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Plus,
  Pencil,
  Trash,
  ArrowDown,
  ArrowUp,
  Receipt,
  CheckCircle,
  XCircle,
  MagnifyingGlass,
  ArrowsDownUp,
  Warning,
} from "@phosphor-icons/react";

// ─── API helpers ─────────────────────────────────────────────────────────────
const BASE = "/api/cfops-classificacao";

async function fetchCfops() {
  const res = await fetch(BASE, { credentials: "include" });
  if (!res.ok) throw new Error("Erro ao carregar CFOPs");
  return res.json() as Promise<{ cfops: CfopRow[] }>;
}

async function createCfop(data: CfopForm) {
  const res = await fetch(BASE, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify(data),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.message ?? "Erro ao criar CFOP");
  return json;
}

async function updateCfop(id: number, data: CfopForm) {
  const res = await fetch(`${BASE}/${id}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify(data),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.message ?? "Erro ao atualizar CFOP");
  return json;
}

async function deleteCfop(id: number) {
  const res = await fetch(`${BASE}/${id}`, {
    method: "DELETE",
    credentials: "include",
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.message ?? "Erro ao excluir CFOP");
  return json;
}

async function toggleAtivo(id: number) {
  const res = await fetch(`${BASE}/${id}/toggle-ativo`, {
    method: "PATCH",
    credentials: "include",
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.message ?? "Erro ao alterar status");
  return json;
}

// ─── Types ───────────────────────────────────────────────────────────────────
interface CfopRow {
  id: number;
  cfop: string;
  descricao: string;
  direcao: "entrada" | "saida" | "saida_fiscal";
  ativo: boolean;
  createdAt?: string;
}

interface CfopForm {
  cfop: string;
  descricao: string;
  direcao: "entrada" | "saida" | "saida_fiscal";
  ativo?: boolean;
}

const DIRECAO_LABEL: Record<string, { label: string; color: string; bg: string; icon: React.ReactNode }> = {
  entrada: {
    label: "Entrada",
    color: "text-green-700 dark:text-green-400",
    bg: "bg-green-50 dark:bg-green-900/20 border-green-200 dark:border-green-800",
    icon: <ArrowDown size={11} weight="bold" />,
  },
  saida: {
    label: "Saída",
    color: "text-red-700 dark:text-red-400",
    bg: "bg-red-50 dark:bg-red-900/20 border-red-200 dark:border-red-800",
    icon: <ArrowUp size={11} weight="bold" />,
  },
  saida_fiscal: {
    label: "Fiscal (s/ mov.)",
    color: "text-blue-700 dark:text-blue-400",
    bg: "bg-blue-50 dark:bg-blue-900/20 border-blue-200 dark:border-blue-800",
    icon: <Receipt size={11} weight="bold" />,
  },
};

// ─── Modal de cadastro/edição ─────────────────────────────────────────────────
function ModalCfop({
  initial,
  onSave,
  onClose,
  loading,
}: {
  initial?: CfopRow | null;
  onSave: (data: CfopForm) => void;
  onClose: () => void;
  loading?: boolean;
}) {
  const [form, setForm] = useState<CfopForm>({
    cfop: initial?.cfop ?? "",
    descricao: initial?.descricao ?? "",
    direcao: initial?.direcao ?? "entrada",
    ativo: initial?.ativo !== false,
  });

  const set = (k: keyof CfopForm, v: any) => setForm(f => ({ ...f, [k]: v }));

  // Formatar CFOP enquanto digita
  const handleCfopChange = (raw: string) => {
    const digits = raw.replace(/\D/g, "").slice(0, 5);
    let formatted = digits;
    if (digits.length > 1) formatted = `${digits[0]}.${digits.slice(1)}`;
    set("cfop", formatted);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.cfop.trim() || !form.descricao.trim()) {
      toast.error("Preencha todos os campos obrigatórios");
      return;
    }
    onSave(form);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
      <div className="bg-white dark:bg-gray-900 rounded-2xl shadow-2xl w-full max-w-md border border-gray-200 dark:border-gray-700">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-200 dark:border-gray-700">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-orange-100 dark:bg-orange-900/30 flex items-center justify-center">
              <ArrowsDownUp size={14} className="text-orange-600 dark:text-orange-400" />
            </div>
            <h2 className="text-sm font-semibold text-gray-900 dark:text-white">
              {initial ? "Editar CFOP" : "Cadastrar CFOP"}
            </h2>
          </div>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 text-lg leading-none">×</button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {/* CFOP */}
          <div>
            <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">
              Código CFOP <span className="text-red-500">*</span>
            </label>
            <input
              value={form.cfop}
              onChange={e => handleCfopChange(e.target.value)}
              placeholder="Ex: 1.102"
              className="w-full text-sm rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-900 dark:text-white px-3 py-2.5 focus:outline-none focus:ring-2 focus:ring-orange-500 font-mono"
              required
            />
            <p className="mt-1 text-[10px] text-gray-500 dark:text-gray-400">
              Formato: X.XXX (ex: 1.102, 5.101, 6.107)
            </p>
          </div>

          {/* Descrição */}
          <div>
            <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">
              Descrição <span className="text-red-500">*</span>
            </label>
            <input
              value={form.descricao}
              onChange={e => set("descricao", e.target.value)}
              placeholder="Ex: Compra para industrialização"
              className="w-full text-sm rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-900 dark:text-white px-3 py-2.5 focus:outline-none focus:ring-2 focus:ring-orange-500"
              required
            />
          </div>

          {/* Direção */}
          <div>
            <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1.5">
              Direção / Tipo <span className="text-red-500">*</span>
            </label>
            <div className="grid grid-cols-3 gap-2">
              {(["entrada", "saida", "saida_fiscal"] as const).map(d => {
                const info = DIRECAO_LABEL[d];
                const sel = form.direcao === d;
                return (
                  <button
                    key={d}
                    type="button"
                    onClick={() => set("direcao", d)}
                    className={`flex flex-col items-center gap-1 py-2.5 px-2 rounded-xl border-2 transition-all text-center ${
                      sel
                        ? `${info.bg} border-current ${info.color} font-semibold`
                        : "border-gray-200 dark:border-gray-700 text-gray-500 dark:text-gray-400 hover:border-gray-300"
                    }`}
                  >
                    <span className={`flex items-center justify-center w-6 h-6 rounded-full ${sel ? "bg-current/10" : "bg-gray-100 dark:bg-gray-800"}`}>
                      <span className={sel ? info.color : "text-gray-400"}>{info.icon}</span>
                    </span>
                    <span className="text-[10px] leading-tight">{info.label}</span>
                  </button>
                );
              })}
            </div>
            <p className="mt-1.5 text-[10px] text-gray-400 dark:text-gray-500">
              {form.direcao === "entrada" && "Aumenta estoque ao importar NF."}
              {form.direcao === "saida" && "Diminui estoque ao importar NF."}
              {form.direcao === "saida_fiscal" && "Apenas registro fiscal — não movimenta estoque."}
            </p>
          </div>

          {/* Ativo */}
          <div className="flex items-center justify-between py-2 px-3 rounded-lg bg-gray-50 dark:bg-gray-800">
            <span className="text-xs text-gray-700 dark:text-gray-300">CFOP ativo (válido para importação)</span>
            <button
              type="button"
              onClick={() => set("ativo", !form.ativo)}
              className={`relative w-10 h-5 rounded-full transition-colors ${form.ativo ? "bg-green-500" : "bg-gray-300 dark:bg-gray-600"}`}
            >
              <span className={`absolute top-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform ${form.ativo ? "translate-x-5" : "translate-x-0.5"}`} />
            </button>
          </div>

          {/* Botões */}
          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2.5 text-sm rounded-xl border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={loading}
              className="flex-1 py-2.5 text-sm rounded-xl bg-orange-600 hover:bg-orange-700 text-white font-medium transition-colors disabled:opacity-50"
            >
              {loading ? "Salvando..." : initial ? "Salvar Alterações" : "Cadastrar CFOP"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ─── Modal de confirmação de exclusão ────────────────────────────────────────
function ModalConfirmar({
  cfop,
  onConfirm,
  onClose,
  loading,
}: {
  cfop: CfopRow;
  onConfirm: () => void;
  onClose: () => void;
  loading?: boolean;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
      <div className="bg-white dark:bg-gray-900 rounded-2xl shadow-2xl w-full max-w-sm border border-gray-200 dark:border-gray-700 p-6">
        <div className="flex items-center gap-3 mb-4">
          <div className="w-10 h-10 rounded-full bg-red-100 dark:bg-red-900/30 flex items-center justify-center flex-shrink-0">
            <Warning size={20} className="text-red-600 dark:text-red-400" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-gray-900 dark:text-white">Excluir CFOP</h3>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">Esta ação não pode ser desfeita</p>
          </div>
        </div>
        <p className="text-sm text-gray-700 dark:text-gray-300 mb-5">
          Deseja excluir o CFOP <span className="font-mono font-bold text-orange-600">{cfop.cfop}</span> — {cfop.descricao}?
        </p>
        <div className="flex gap-2">
          <button onClick={onClose} className="flex-1 py-2.5 text-sm rounded-xl border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors">
            Cancelar
          </button>
          <button onClick={onConfirm} disabled={loading} className="flex-1 py-2.5 text-sm rounded-xl bg-red-600 hover:bg-red-700 text-white font-medium transition-colors disabled:opacity-50">
            {loading ? "Excluindo..." : "Excluir"}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Página principal ─────────────────────────────────────────────────────────
export function CfopsClassificacaoPage() {
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [filtroDir, setFiltroDir] = useState<"todos" | "entrada" | "saida" | "saida_fiscal">("todos");
  const [modalOpen, setModalOpen] = useState(false);
  const [editItem, setEditItem] = useState<CfopRow | null>(null);
  const [deleteItem, setDeleteItem] = useState<CfopRow | null>(null);

  const { data, isLoading, isError } = useQuery({
    queryKey: ["cfops-classificacao"],
    queryFn: fetchCfops,
    staleTime: 30_000,
  });

  const createMut = useMutation({
    mutationFn: createCfop,
    onSuccess: () => {
      toast.success("CFOP cadastrado com sucesso!");
      qc.invalidateQueries({ queryKey: ["cfops-classificacao"] });
      setModalOpen(false);
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const updateMut = useMutation({
    mutationFn: ({ id, data }: { id: number; data: CfopForm }) => updateCfop(id, data),
    onSuccess: () => {
      toast.success("CFOP atualizado!");
      qc.invalidateQueries({ queryKey: ["cfops-classificacao"] });
      setEditItem(null);
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const deleteMut = useMutation({
    mutationFn: deleteCfop,
    onSuccess: () => {
      toast.success("CFOP excluído.");
      qc.invalidateQueries({ queryKey: ["cfops-classificacao"] });
      setDeleteItem(null);
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const toggleMut = useMutation({
    mutationFn: toggleAtivo,
    onSuccess: () => qc.invalidateQueries({ queryKey: ["cfops-classificacao"] }),
    onError: (err: Error) => toast.error(err.message),
  });

  const all = data?.cfops ?? [];

  const filtered = all.filter(c => {
    const matchDir = filtroDir === "todos" || c.direcao === filtroDir;
    const q = search.toLowerCase();
    const matchSearch = !q || c.cfop.includes(q) || c.descricao.toLowerCase().includes(q);
    return matchDir && matchSearch;
  });

  const counts = {
    entrada: all.filter(c => c.direcao === "entrada").length,
    saida: all.filter(c => c.direcao === "saida").length,
    saida_fiscal: all.filter(c => c.direcao === "saida_fiscal").length,
    inativos: all.filter(c => !c.ativo).length,
  };

  return (
    <div className="flex-1 overflow-y-auto bg-gray-50 dark:bg-gray-950 min-h-0">
      <div className="max-w-4xl mx-auto px-4 py-6 space-y-5">

        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-lg font-bold text-gray-900 dark:text-white flex items-center gap-2">
              <ArrowsDownUp size={20} className="text-orange-500" weight="bold" />
              Tabela de CFOPs
            </h1>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
              Gerencie os CFOPs para classificação automática de NF-e
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={async () => {
                if (!confirm("Restaurar/sincronizar tabela com os 31 CFOPs padrão NT-TEF? Registros existentes serão atualizados, novos serão inseridos.")) return;
                try {
                  const res = await fetch("/api/cfops-classificacao/seed-padrao", { method: "POST", credentials: "include" });
                  const json = await res.json() as any;
                  if (!res.ok) throw new Error(json.message ?? "Erro");
                  toast.success(`Padrão restaurado: ${json.inseridos} inseridos, ${json.atualizados} atualizados`);
                  qc.invalidateQueries({ queryKey: ["cfops-classificacao"] });
                } catch (e: any) { toast.error(e.message); }
              }}
              className="flex items-center gap-1.5 bg-gray-100 hover:bg-gray-200 dark:bg-gray-800 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-300 text-xs font-medium px-3 py-2.5 rounded-xl border border-gray-200 dark:border-gray-600 transition-colors"
              title="Restaurar os 31 CFOPs padrão do NT-TEF"
            >
              <ArrowsDownUp size={12} weight="bold" />
              Restaurar Padrão
            </button>
            <button
              onClick={() => { setEditItem(null); setModalOpen(true); }}
              className="flex items-center gap-1.5 bg-orange-600 hover:bg-orange-700 text-white text-xs font-medium px-4 py-2.5 rounded-xl shadow-sm transition-colors"
            >
              <Plus size={13} weight="bold" />
              Novo CFOP
            </button>
          </div>
        </div>

        {/* Cards resumo */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {[
            { label: "Total", value: all.length, color: "text-gray-700 dark:text-gray-300", bg: "bg-white dark:bg-gray-900" },
            { label: "Entradas", value: counts.entrada, color: "text-green-700 dark:text-green-400", bg: "bg-green-50 dark:bg-green-900/20" },
            { label: "Saídas", value: counts.saida, color: "text-red-700 dark:text-red-400", bg: "bg-red-50 dark:bg-red-900/20" },
            { label: "Fiscais", value: counts.saida_fiscal, color: "text-blue-700 dark:text-blue-400", bg: "bg-blue-50 dark:bg-blue-900/20" },
          ].map(card => (
            <div key={card.label} className={`${card.bg} rounded-xl border border-gray-200 dark:border-gray-700 px-4 py-3`}>
              <p className="text-[10px] text-gray-500 dark:text-gray-400 uppercase tracking-wide font-medium">{card.label}</p>
              <p className={`text-2xl font-bold mt-0.5 ${card.color}`}>{card.value}</p>
            </div>
          ))}
        </div>

        {/* Filtros */}
        <div className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <MagnifyingGlass size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Buscar por código ou descrição..."
              className="w-full text-sm rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-900 dark:text-white pl-9 pr-3 py-2.5 focus:outline-none focus:ring-2 focus:ring-orange-500"
            />
          </div>
          <div className="flex rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 p-1 gap-0.5">
            {(["todos", "entrada", "saida", "saida_fiscal"] as const).map(d => (
              <button
                key={d}
                onClick={() => setFiltroDir(d)}
                className={`px-3 py-1.5 text-xs rounded-lg transition-colors font-medium ${
                  filtroDir === d
                    ? "bg-orange-600 text-white shadow-sm"
                    : "text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800"
                }`}
              >
                {d === "todos" ? "Todos" : d === "entrada" ? "Entrada" : d === "saida" ? "Saída" : "Fiscal"}
              </button>
            ))}
          </div>
        </div>

        {/* Tabela */}
        <div className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-200 dark:border-gray-700 overflow-hidden shadow-sm">
          {isLoading ? (
            <div className="flex items-center justify-center py-16 text-sm text-gray-500">Carregando CFOPs...</div>
          ) : isError ? (
            <div className="flex items-center justify-center py-16 text-sm text-red-500">Erro ao carregar</div>
          ) : filtered.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <ArrowsDownUp size={32} className="text-gray-300 dark:text-gray-600 mb-3" />
              <p className="text-sm text-gray-500 dark:text-gray-400">
                {search || filtroDir !== "todos" ? "Nenhum CFOP encontrado" : "Nenhum CFOP cadastrado ainda"}
              </p>
              {(!search && filtroDir === "todos") && (
                <button
                  onClick={() => { setEditItem(null); setModalOpen(true); }}
                  className="mt-3 text-xs text-orange-600 hover:text-orange-700 underline"
                >
                  Cadastrar primeiro CFOP
                </button>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-gray-100 dark:border-gray-800 bg-gray-50 dark:bg-gray-800/50">
                    <th className="text-left text-[11px] font-semibold text-gray-500 dark:text-gray-400 px-4 py-3 uppercase tracking-wide">CFOP</th>
                    <th className="text-left text-[11px] font-semibold text-gray-500 dark:text-gray-400 px-4 py-3 uppercase tracking-wide">Descrição</th>
                    <th className="text-left text-[11px] font-semibold text-gray-500 dark:text-gray-400 px-4 py-3 uppercase tracking-wide">Direção</th>
                    <th className="text-left text-[11px] font-semibold text-gray-500 dark:text-gray-400 px-4 py-3 uppercase tracking-wide">Status</th>
                    <th className="text-right text-[11px] font-semibold text-gray-500 dark:text-gray-400 px-4 py-3 uppercase tracking-wide">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50 dark:divide-gray-800">
                  {filtered.map(row => {
                    const dir = DIRECAO_LABEL[row.direcao];
                    return (
                      <tr
                        key={row.id}
                        className={`hover:bg-gray-50 dark:hover:bg-gray-800/40 transition-colors ${!row.ativo ? "opacity-50" : ""}`}
                      >
                        <td className="px-4 py-3">
                          <span className="font-mono font-bold text-sm text-gray-900 dark:text-white">{row.cfop}</span>
                        </td>
                        <td className="px-4 py-3">
                          <span className="text-xs text-gray-700 dark:text-gray-300 line-clamp-2">{row.descricao}</span>
                        </td>
                        <td className="px-4 py-3">
                          <span className={`inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-1 rounded-full border ${dir.bg} ${dir.color}`}>
                            {dir.icon}
                            {dir.label}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <button
                            onClick={() => toggleMut.mutate(row.id)}
                            disabled={toggleMut.isPending}
                            className="flex items-center gap-1 text-[10px]"
                          >
                            {row.ativo ? (
                              <span className="flex items-center gap-1 text-green-600 dark:text-green-400">
                                <CheckCircle size={13} weight="fill" /> Ativo
                              </span>
                            ) : (
                              <span className="flex items-center gap-1 text-gray-400">
                                <XCircle size={13} weight="fill" /> Inativo
                              </span>
                            )}
                          </button>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center justify-end gap-1">
                            <button
                              onClick={() => setEditItem(row)}
                              className="w-7 h-7 flex items-center justify-center rounded-lg text-gray-500 hover:text-orange-600 hover:bg-orange-50 dark:hover:bg-orange-900/20 transition-colors"
                              title="Editar"
                            >
                              <Pencil size={13} />
                            </button>
                            <button
                              onClick={() => setDeleteItem(row)}
                              className="w-7 h-7 flex items-center justify-center rounded-lg text-gray-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors"
                              title="Excluir"
                            >
                              <Trash size={13} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* Footer com contagem */}
          {filtered.length > 0 && (
            <div className="px-4 py-2.5 border-t border-gray-100 dark:border-gray-800 bg-gray-50 dark:bg-gray-800/30">
              <p className="text-[10px] text-gray-400 dark:text-gray-500">
                {filtered.length} de {all.length} CFOPs
                {counts.inativos > 0 && ` · ${counts.inativos} inativo(s)`}
              </p>
            </div>
          )}
        </div>

        {/* Nota informativa */}
        <div className="bg-blue-50 dark:bg-blue-900/10 rounded-xl border border-blue-200 dark:border-blue-800 p-4">
          <p className="text-xs font-medium text-blue-700 dark:text-blue-400 mb-1.5">Como funciona a classificação automática</p>
          <ul className="space-y-1">
            {[
              "Ao importar um XML de NF-e, o sistema extrai o CFOP do primeiro item",
              "O CFOP é consultado nesta tabela para determinar a direção (Entrada / Saída / Fiscal)",
              "Entrada: soma estoque · Saída: desconta estoque · Fiscal: sem movimentação",
              "Se o CFOP não estiver cadastrado aqui, a importação será bloqueada",
            ].map((txt, i) => (
              <li key={i} className="flex items-start gap-1.5 text-[11px] text-blue-600 dark:text-blue-300">
                <span className="mt-0.5 w-1 h-1 rounded-full bg-blue-400 flex-shrink-0" />
                {txt}
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* Modals */}
      {(modalOpen || editItem) && (
        <ModalCfop
          initial={editItem}
          loading={createMut.isPending || updateMut.isPending}
          onClose={() => { setModalOpen(false); setEditItem(null); }}
          onSave={form => {
            if (editItem) updateMut.mutate({ id: editItem.id, data: form });
            else createMut.mutate(form);
          }}
        />
      )}

      {deleteItem && (
        <ModalConfirmar
          cfop={deleteItem}
          loading={deleteMut.isPending}
          onClose={() => setDeleteItem(null)}
          onConfirm={() => deleteMut.mutate(deleteItem.id)}
        />
      )}
    </div>
  );
}

export default CfopsClassificacaoPage;

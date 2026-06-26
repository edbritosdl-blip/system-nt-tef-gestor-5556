import { useState, useEffect, Component, type ReactNode } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "../lib/api";
import { useDepositante } from "../hooks/use-depositante";
import { useGestora } from "../hooks/use-gestora";
import { Buildings, Users, ClockCounterClockwise, Plus, Trash, X, Briefcase, Star, PencilSimple, Check, ShieldCheck, Lock, ToggleLeft, ToggleRight } from "@phosphor-icons/react";
import { authClient, getToken } from "../lib/auth";
import { useLocation } from "wouter";

// ─── ERROR BOUNDARY ────────────────────────────────────────────────────────────
class ModalErrorBoundary extends Component<{ children: ReactNode; onClose: () => void }, { hasError: boolean; error: string }> {
  constructor(props: any) {
    super(props);
    this.state = { hasError: false, error: "" };
  }
  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error: error.message + "\n" + error.stack };
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white dark:bg-gray-900 rounded-2xl shadow-2xl w-full max-w-lg p-6">
            <div className="font-bold text-red-600 mb-2">Erro no componente</div>
            <pre className="text-xs bg-red-50 dark:bg-red-900/20 p-3 rounded-lg overflow-auto max-h-60 text-red-800 dark:text-red-300">{this.state.error}</pre>
            <button onClick={this.props.onClose} className="mt-4 px-4 py-2 bg-gray-200 dark:bg-gray-700 rounded-lg text-sm">Fechar</button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

type Tab = "depositantes" | "usuarios" | "auditoria" | "empresas";

function DepositantesTab() {
  const qc = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [editDep, setEditDep] = useState<any>(null); // depositante sendo editado
  const emptyForm = { razaoSocial: "", cnpj: "", email: "", telefone: "", endereco: "", ie: "", regimeTributario: "simples", empresaGestoraId: "", usarGestoraComoEmitente: true };
  const [form, setForm] = useState<any>(emptyForm);

  const depQ = useQuery({
    queryKey: ["depositantes-config"],
    queryFn: async () => (await api.depositantes.$get()).json(),
  });

  // Busca empresas gestoras para o select
  const gestorasQ = useQuery({
    queryKey: ["empresas-grupo"],
    queryFn: async () => {
      const res = await fetch("/api/empresas-grupo", { credentials: "include" });
      return res.json();
    },
  });
  const gestoras: any[] = (gestorasQ.data as any)?.empresas ?? [];

  const criar = useMutation({
    mutationFn: async () => {
      const body = { ...form, empresaGestoraId: form.empresaGestoraId ? Number(form.empresaGestoraId) : null };
      return (await api.depositantes.$post({ json: body })).json();
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["depositantes-config"] }); setShowForm(false); setForm(emptyForm); },
  });

  const atualizar = useMutation({
    mutationFn: async () => {
      const body = { ...form, empresaGestoraId: form.empresaGestoraId ? Number(form.empresaGestoraId) : null };
      const res = await fetch(`/api/depositantes/${editDep.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        credentials: "include",
      });
      return res.json();
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["depositantes-config"] }); setEditDep(null); setForm(emptyForm); },
  });

  const deletar = useMutation({
    mutationFn: async (id: number) => (await api.depositantes[":id"].$delete({ param: { id: String(id) } })).json(),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["depositantes-config"] }),
  });

  const deps: any[] = (depQ.data as any)?.depositantes ?? [];
  const f = (k: string) => (e: any) => setForm((v: any) => ({ ...v, [k]: e.target.value }));
  const fmtCnpj = (v: string) => v.replace(/\D/g, "").replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, "$1.$2.$3/$4-$5");

  const openEdit = (d: any) => {
    setForm({
      razaoSocial: d.razaoSocial ?? "",
      cnpj: d.cnpj ?? "",
      email: d.email ?? "",
      telefone: d.telefone ?? "",
      endereco: d.endereco ?? "",
      ie: d.ie ?? "",
      regimeTributario: d.regimeTributario ?? "simples",
      empresaGestoraId: d.empresaGestoraId ? String(d.empresaGestoraId) : "",
      usarGestoraComoEmitente: d.usarGestoraComoEmitente !== false,
    });
    setEditDep(d);
    setShowForm(false);
  };

  const DepositanteForm = ({ titulo, onSalvar, onCancelar, salvando }: { titulo: string; onSalvar: () => void; onCancelar: () => void; salvando: boolean }) => (
    <div className="bg-orange-50 dark:bg-orange-900/10 border border-orange-200 dark:border-orange-800 rounded-xl p-5 flex flex-col gap-3">
      <div className="text-sm font-semibold text-gray-800 dark:text-white mb-1">{titulo}</div>
      <div className="grid grid-cols-2 gap-3">
        {[["Nome / Razão Social", "razaoSocial"], ["CNPJ", "cnpj"], ["E-mail", "email"], ["Telefone", "telefone"], ["IE (Insc. Estadual)", "ie"]].map(([label, key]) => (
          <div key={key}>
            <label className="text-xs font-medium text-gray-600 dark:text-gray-400 mb-1 block">{label}</label>
            <input value={form[key] ?? ""}
              onChange={e => key === "cnpj" ? setForm((v: any) => ({ ...v, cnpj: fmtCnpj(e.target.value) })) : f(key)(e)}
              maxLength={key === "cnpj" ? 18 : undefined}
              className="w-full border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-sm bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-400" />
          </div>
        ))}
        <div>
          <label className="text-xs font-medium text-gray-600 dark:text-gray-400 mb-1 block">Regime Tributário</label>
          <select value={form.regimeTributario} onChange={f("regimeTributario")}
            className="w-full border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-sm bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-400">
            <option value="simples">Simples Nacional</option>
            <option value="presumido">Lucro Presumido</option>
            <option value="real">Lucro Real</option>
          </select>
        </div>
      </div>
      <div>
        <label className="text-xs font-medium text-gray-600 dark:text-gray-400 mb-1 block">Endereço</label>
        <input value={form.endereco} onChange={f("endereco")}
          className="w-full border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-sm bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-400" />
      </div>

      {/* Seção Empresa Gestora */}
      <div className="border-t border-orange-200 dark:border-orange-800 pt-3 flex flex-col gap-3">
        <div className="text-xs font-semibold text-orange-700 dark:text-orange-400 uppercase tracking-wide">Empresa Gestora (NF-e / PDFs)</div>
        <div>
          <label className="text-xs font-medium text-gray-600 dark:text-gray-400 mb-1 block">Gestora Preferencial</label>
          <select value={form.empresaGestoraId} onChange={f("empresaGestoraId")}
            className="w-full border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-sm bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-400">
            <option value="">— Usar gestora ativa global —</option>
            {gestoras.map((g: any) => (
              <option key={g.id} value={g.id}>{g.razaoSocial} ({g.cnpj})</option>
            ))}
          </select>
          <p className="text-xs text-gray-400 mt-1">Se não selecionada, usa a gestora ativa no seletor global do sistema.</p>
        </div>
        <label className="flex items-center gap-3 cursor-pointer select-none">
          <div className="relative">
            <input type="checkbox" className="sr-only" checked={form.usarGestoraComoEmitente}
              onChange={e => setForm((v: any) => ({ ...v, usarGestoraComoEmitente: e.target.checked }))} />
            <div className={`w-10 h-6 rounded-full transition-colors ${form.usarGestoraComoEmitente ? "bg-orange-500" : "bg-gray-300 dark:bg-gray-600"}`} />
            <div className={`absolute top-0.5 left-0.5 w-5 h-5 bg-white rounded-full shadow transition-transform ${form.usarGestoraComoEmitente ? "translate-x-4" : "translate-x-0"}`} />
          </div>
          <div>
            <div className="text-sm font-medium text-gray-800 dark:text-white">Preencher emitente NF-e automaticamente</div>
            <div className="text-xs text-gray-400">Quando ativado, o CNPJ/Nome/IE da gestora é auto-preenchido nos formulários de NF-e</div>
          </div>
        </label>
      </div>

      <div className="flex gap-2 justify-end mt-1">
        <button onClick={onCancelar} className="px-4 py-2 text-sm rounded-lg border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-400">Cancelar</button>
        <button onClick={onSalvar} disabled={salvando || !form.razaoSocial || !form.cnpj}
          className="px-4 py-2 text-sm rounded-lg bg-orange-500 hover:bg-orange-600 text-white font-medium disabled:opacity-60">
          {salvando ? "Salvando..." : "Salvar"}
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <div className="text-sm font-semibold text-gray-700 dark:text-gray-300">Depositantes Cadastrados</div>
        <button onClick={() => { setShowForm(v => !v); setEditDep(null); setForm(emptyForm); }}
          className="flex items-center gap-2 px-4 py-2 bg-orange-500 hover:bg-orange-600 text-white rounded-xl font-medium text-sm shadow-sm transition-colors">
          <Plus size={16} /> Novo Depositante
        </button>
      </div>

      {showForm && !editDep && (
        <DepositanteForm
          titulo="Novo Depositante"
          onSalvar={() => criar.mutate()}
          onCancelar={() => { setShowForm(false); setForm(emptyForm); }}
          salvando={criar.isPending}
        />
      )}

      {editDep && (
        <DepositanteForm
          titulo={`Editar: ${editDep.razaoSocial}`}
          onSalvar={() => atualizar.mutate()}
          onCancelar={() => { setEditDep(null); setForm(emptyForm); }}
          salvando={atualizar.isPending}
        />
      )}

      <div className="overflow-hidden rounded-xl border border-gray-100 dark:border-gray-800">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 dark:bg-gray-800">
            <tr>
              {["ID", "Nome", "CNPJ", "Gestora Vinculada", "Emitente Auto", ""].map(h => (
                <th key={h} className="px-4 py-3 text-left text-xs font-semibold text-gray-500 dark:text-gray-400">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className="bg-white dark:bg-gray-900">
            {depQ.isLoading ? (
              <tr><td colSpan={6} className="text-center py-8 text-gray-400">Carregando...</td></tr>
            ) : deps.length === 0 ? (
              <tr><td colSpan={6} className="text-center py-8 text-gray-400">Nenhum depositante cadastrado</td></tr>
            ) : deps.map((d: any) => {
              const gestoraVinculada = gestoras.find((g: any) => g.id === d.empresaGestoraId);
              return (
                <tr key={d.id} className="border-t border-gray-50 dark:border-gray-800 hover:bg-gray-50/50 dark:hover:bg-gray-800/50">
                  <td className="px-4 py-3 font-mono text-xs text-gray-400">#{d.id}</td>
                  <td className="px-4 py-3 font-semibold text-gray-900 dark:text-white">{d.razaoSocial}</td>
                  <td className="px-4 py-3 font-mono text-sm text-gray-600 dark:text-gray-400">{d.cnpj}</td>
                  <td className="px-4 py-3 text-xs text-gray-600 dark:text-gray-400">
                    {gestoraVinculada
                      ? <span className="bg-blue-50 dark:bg-blue-900/20 text-blue-700 dark:text-blue-400 px-2 py-0.5 rounded-full font-medium">{gestoraVinculada.razaoSocial}</span>
                      : <span className="text-gray-400 italic">Global</span>}
                  </td>
                  <td className="px-4 py-3">
                    {d.usarGestoraComoEmitente !== false
                      ? <span className="text-xs bg-green-100 dark:bg-green-900/20 text-green-700 dark:text-green-400 px-2 py-0.5 rounded-full font-medium">Sim</span>
                      : <span className="text-xs bg-gray-100 dark:bg-gray-800 text-gray-400 px-2 py-0.5 rounded-full">Não</span>}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <button onClick={() => openEdit(d)} className="text-blue-400 hover:text-blue-600 transition-colors" title="Editar">
                        <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
                      </button>
                      <button onClick={() => { if (window.confirm("Remover depositante?")) deletar.mutate(d.id); }}
                        className="text-red-400 hover:text-red-600 transition-colors">
                        <Trash size={14} />
                      </button>
                    </div>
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

// ─── MÓDULOS DO SISTEMA (deve espelhar o backend) ────────────────────────────
const MODULOS_SISTEMA = [
  { key: "dashboard",     label: "Dashboard" },
  { key: "produtos",      label: "Produtos" },
  { key: "estoque",       label: "Estoque" },
  { key: "movimentacoes", label: "Movimentações" },
  { key: "nfe",           label: "NF-e / Importação XML" },
  { key: "inventario",    label: "Inventário" },
  { key: "ajustes",       label: "Ajustes de Estoque" },
  { key: "separacao",     label: "Separação" },
  { key: "separacao_xml", label: "Separação XML" },
  { key: "devolucao_nf",  label: "Devolução NF" },
  { key: "pedidos",       label: "Pedidos de Compra" },
  { key: "etiquetas",     label: "Etiquetas" },
  { key: "posicoes",      label: "Posições / Localização" },
  { key: "roteirizacao",  label: "Roteirização" },
  { key: "fiscal",        label: "Fiscal" },
  { key: "certificados",  label: "Certificados" },
  { key: "consulta",      label: "Consulta" },
  { key: "relatorios",    label: "Relatórios" },
  { key: "configuracoes", label: "Configurações (Depositantes / Usuários / Empresas)" },
  { key: "auditoria",     label: "Auditoria" },
];

// ─── MODAL GERENCIAR PERFIS ───────────────────────────────────────────────────

const PERFIL_COR: Record<string, string> = {
  admin: "bg-purple-100 text-purple-700 border-purple-200 dark:bg-purple-900/20 dark:text-purple-300 dark:border-purple-800",
  operador: "bg-blue-100 text-blue-700 border-blue-200 dark:bg-blue-900/20 dark:text-blue-300 dark:border-blue-800",
  conferente: "bg-green-100 text-green-700 border-green-200 dark:bg-green-900/20 dark:text-green-300 dark:border-green-800",
};
const PERFIL_COR_DEFAULT = "bg-orange-100 text-orange-700 border-orange-200 dark:bg-orange-900/20 dark:text-orange-300 dark:border-orange-800";

// Sub-componente: lista de perfis
function PerfilLista({
  perfis,
  carregando,
  onNovo,
  onEditar,
  onExcluir,
  onClose,
}: {
  perfis: any[];
  carregando: boolean;
  onNovo: () => void;
  onEditar: (p: any) => void;
  onExcluir: (id: number, nome: string) => void;
  onClose: () => void;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
      <div className="bg-white dark:bg-gray-900 rounded-2xl shadow-2xl w-full max-w-2xl flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100 dark:border-gray-800 flex-shrink-0">
          <div className="flex items-center gap-3">
            <ShieldCheck size={20} className="text-orange-500" />
            <div>
              <div className="font-bold text-gray-900 dark:text-white text-base">Gerenciar Perfis de Acesso</div>
              <div className="text-xs text-gray-400">Perfis definem o que cada usuário pode acessar no sistema</div>
            </div>
          </div>
          <button type="button" onClick={onClose} className="text-gray-400 hover:text-gray-700 dark:hover:text-gray-200">
            <X size={20} />
          </button>
        </div>

        {/* Conteúdo scrollável */}
        <div className="overflow-y-auto flex-1 px-6 py-4">
          <div className="flex flex-col gap-3">
            {carregando ? (
              <div className="text-center py-8 text-gray-400 text-sm">Carregando perfis...</div>
            ) : perfis.map((p: any) => {
              const perms: string[] = (() => { try { return JSON.parse(p.permissoes ?? "[]"); } catch { return []; } })();
              const cor = PERFIL_COR[p.nome] ?? PERFIL_COR_DEFAULT;
              return (
                <div key={p.id} className={`border rounded-xl p-4 flex flex-col gap-2 ${cor}`}>
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      {p.fixo
                        ? <Lock size={14} weight="fill" />
                        : <ShieldCheck size={14} weight="fill" />}
                      <span className="font-bold text-sm capitalize">{p.nome}</span>
                      {p.fixo && (
                        <span className="text-[10px] bg-white/50 dark:bg-black/20 px-2 py-0.5 rounded-full font-medium uppercase">Fixo</span>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      {!p.fixo && (
                        <>
                          <button type="button" onClick={() => onEditar(p)}
                            className="flex items-center gap-1 px-2.5 py-1 text-xs rounded-lg bg-white/60 dark:bg-black/20 hover:bg-white/80 dark:hover:bg-black/40 font-medium transition-colors">
                            <PencilSimple size={12} /> Editar
                          </button>
                          <button type="button" onClick={() => onExcluir(p.id, p.nome)}
                            className="flex items-center gap-1 px-2.5 py-1 text-xs rounded-lg bg-white/60 dark:bg-black/20 hover:bg-red-100 dark:hover:bg-red-900/30 text-red-600 font-medium transition-colors">
                            <Trash size={12} /> Remover
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                  {p.descricao && (
                    <span className="text-xs opacity-80 block">{p.descricao}</span>
                  )}
                  <div className="flex flex-wrap gap-1 mt-1">
                    {perms.length === 0
                      ? <span className="text-xs opacity-60 italic">Sem permissões definidas</span>
                      : perms.map(k => {
                        const mod = MODULOS_SISTEMA.find(m => m.key === k);
                        return mod ? (
                          <span key={k} className="text-[10px] bg-white/50 dark:bg-black/20 px-2 py-0.5 rounded-full font-medium">
                            {mod.label}
                          </span>
                        ) : null;
                      })}
                  </div>
                  <div className="text-xs opacity-60 mt-0.5">
                    {perms.length} de {MODULOS_SISTEMA.length} módulos liberados
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-gray-100 dark:border-gray-800 flex-shrink-0 flex items-center justify-between">
          <span className="text-xs text-gray-400">Alterações nos perfis refletem imediatamente em todos os usuários vinculados</span>
          <button type="button" onClick={onNovo}
            className="flex items-center gap-2 px-4 py-2 bg-orange-500 hover:bg-orange-600 text-white rounded-xl font-medium text-sm shadow-sm transition-colors">
            <Plus size={16} /> Criar Perfil
          </button>
        </div>
      </div>
    </div>
  );
}

// Sub-componente: formulário de criação/edição de perfil
function PerfilForm({
  modo,
  perfilNome,
  perfilFixo,
  form,
  onChange,
  onToggle,
  onTodos,
  onNenhum,
  erro,
  salvando,
  onSalvar,
  onCancelar,
}: {
  modo: "novo" | "editar";
  perfilNome: string;
  perfilFixo: boolean;
  form: { nome: string; descricao: string; permissoes: string[] };
  onChange: (field: string, val: string) => void;
  onToggle: (key: string) => void;
  onTodos: () => void;
  onNenhum: () => void;
  erro: string;
  salvando: boolean;
  onSalvar: () => void;
  onCancelar: () => void;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
      <div className="bg-white dark:bg-gray-900 rounded-2xl shadow-2xl w-full max-w-2xl flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100 dark:border-gray-800 flex-shrink-0">
          <div className="flex items-center gap-3">
            <button type="button" onClick={onCancelar} className="text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 mr-1">
              <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
              </svg>
            </button>
            <ShieldCheck size={20} className="text-orange-500" />
            <div>
              <div className="font-bold text-gray-900 dark:text-white text-base">
                {modo === "novo" ? "Criar Novo Perfil" : `Editar Perfil: ${perfilNome}`}
              </div>
              <div className="text-xs text-gray-400">Selecione os módulos que este perfil poderá acessar</div>
            </div>
          </div>
          <button type="button" onClick={onCancelar} className="text-gray-400 hover:text-gray-700 dark:hover:text-gray-200">
            <X size={20} />
          </button>
        </div>

        {/* Conteúdo scrollável */}
        <div className="overflow-y-auto flex-1 px-6 py-4">
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-3">
              <div>
                <label className="text-xs font-medium text-gray-600 dark:text-gray-400 mb-1 block">
                  Nome do perfil <span className="text-red-400">*</span>
                </label>
                <input
                  value={form.nome}
                  onChange={e => onChange("nome", e.target.value)}
                  placeholder="ex: supervisor, logistica, financeiro"
                  disabled={modo === "editar" && perfilFixo}
                  className="w-full border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-sm bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-400 disabled:opacity-60"
                />
                <span className="text-xs text-gray-400 mt-1 block">Será convertido para minúsculas sem espaços</span>
              </div>
              <div>
                <label className="text-xs font-medium text-gray-600 dark:text-gray-400 mb-1 block">Descrição (opcional)</label>
                <input
                  value={form.descricao}
                  onChange={e => onChange("descricao", e.target.value)}
                  placeholder="Descreva o propósito deste perfil"
                  className="w-full border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-sm bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-400"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-2">
                <label className="text-xs font-semibold text-gray-700 dark:text-gray-300 uppercase tracking-wide">
                  Módulos com acesso — {form.permissoes.length}/{MODULOS_SISTEMA.length}
                </label>
                <div className="flex gap-2">
                  <button type="button" onClick={onTodos}
                    className="text-xs px-2.5 py-1 rounded-lg bg-orange-100 dark:bg-orange-900/20 text-orange-600 dark:text-orange-400 hover:bg-orange-200 font-medium transition-colors">
                    Todos
                  </button>
                  <button type="button" onClick={onNenhum}
                    className="text-xs px-2.5 py-1 rounded-lg bg-gray-100 dark:bg-gray-800 text-gray-500 hover:bg-gray-200 font-medium transition-colors">
                    Nenhum
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {MODULOS_SISTEMA.map(m => {
                  const ativo = form.permissoes.includes(m.key);
                  return (
                    <button
                      type="button"
                      key={m.key}
                      onClick={() => onToggle(m.key)}
                      className={`flex items-center gap-3 px-3 py-2.5 rounded-xl border text-left text-sm font-medium transition-all ${
                        ativo
                          ? "bg-orange-50 border-orange-300 text-orange-700 dark:bg-orange-900/20 dark:border-orange-700 dark:text-orange-300"
                          : "bg-gray-50 border-gray-200 text-gray-500 dark:bg-gray-800/50 dark:border-gray-700 dark:text-gray-400 hover:border-gray-300"
                      }`}
                    >
                      <div className={`w-5 h-5 rounded-md border-2 flex items-center justify-center flex-shrink-0 transition-all ${
                        ativo ? "bg-orange-500 border-orange-500" : "border-gray-300 dark:border-gray-600"
                      }`}>
                        {ativo && <Check size={11} color="white" weight="bold" />}
                      </div>
                      <span className="flex-1 leading-tight">{m.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {erro && (
              <div className="text-xs text-red-500 bg-red-50 dark:bg-red-900/20 px-3 py-2 rounded-lg">{erro}</div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-gray-100 dark:border-gray-800 flex-shrink-0 flex items-center justify-between">
          <button type="button" onClick={onCancelar}
            className="px-4 py-2 text-sm rounded-lg border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-400">
            Cancelar
          </button>
          <button
            type="button"
            onClick={onSalvar}
            disabled={salvando || !form.nome.trim()}
            className="flex items-center gap-2 px-5 py-2 text-sm rounded-xl bg-orange-500 hover:bg-orange-600 text-white font-medium disabled:opacity-60 transition-colors">
            <Check size={15} />
            {salvando ? "Salvando..." : modo === "editar" ? "Salvar Alterações" : "Criar Perfil"}
          </button>
        </div>
      </div>
    </div>
  );
}

function GerenciarPerfisModal({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const [view, setView] = useState<"lista" | "novo" | "editar">("lista");
  const [perfilSelecionado, setPerfilSelecionado] = useState<any>(null);
  const [form, setForm] = useState({ nome: "", descricao: "", permissoes: [] as string[] });
  const [erro, setErro] = useState("");

  const perfisQ = useQuery({
    queryKey: ["perfis-acesso"],
    queryFn: async () => {
      const token = getToken();
      const res = await fetch("/api/perfis", {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        credentials: "include",
      });
      return res.json();
    },
  });

  const perfis: any[] = (perfisQ.data as any)?.perfis ?? [];

  const salvarPerfil = useMutation({
    mutationFn: async () => {
      const token = getToken();
      const isEditar = view === "editar" && perfilSelecionado;
      const url = isEditar ? `/api/perfis/${perfilSelecionado.id}` : "/api/perfis";
      const method = isEditar ? "PUT" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        credentials: "include",
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) throw new Error((data as any).error ?? "Erro ao salvar perfil");
      return data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["perfis-acesso"] });
      setView("lista");
      setPerfilSelecionado(null);
      setForm({ nome: "", descricao: "", permissoes: [] });
      setErro("");
    },
    onError: (e: any) => setErro(e.message ?? "Erro desconhecido"),
  });

  const excluirPerfil = useMutation({
    mutationFn: async (id: number) => {
      const token = getToken();
      const res = await fetch(`/api/perfis/${id}`, {
        method: "DELETE",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        credentials: "include",
      });
      const data = await res.json();
      if (!res.ok) throw new Error((data as any).error ?? "Erro ao excluir");
      return data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["perfis-acesso"] }),
    onError: (e: any) => alert(e.message),
  });

  const abrirEditar = (p: any) => {
    setPerfilSelecionado(p);
    setForm({
      nome: p.nome,
      descricao: p.descricao ?? "",
      permissoes: (() => { try { return JSON.parse(p.permissoes ?? "[]"); } catch { return []; } })(),
    });
    setErro("");
    setView("editar");
  };

  const abrirNovo = () => {
    setPerfilSelecionado(null);
    setForm({ nome: "", descricao: "", permissoes: [] });
    setErro("");
    setView("novo");
  };

  const handleChange = (field: string, val: string) => setForm(v => ({ ...v, [field]: val }));
  const handleToggle = (key: string) => setForm(v => ({
    ...v,
    permissoes: v.permissoes.includes(key) ? v.permissoes.filter(k => k !== key) : [...v.permissoes, key],
  }));
  const handleTodos = () => setForm(v => ({ ...v, permissoes: MODULOS_SISTEMA.map(m => m.key) }));
  const handleNenhum = () => setForm(v => ({ ...v, permissoes: [] }));
  const handleCancelar = () => { setView("lista"); setErro(""); };
  const handleExcluir = (id: number, nome: string) => {
    if (window.confirm(`Remover perfil "${nome}"? Usuários vinculados a ele precisarão ter o perfil alterado.`))
      excluirPerfil.mutate(id);
  };

  if (view === "novo" || view === "editar") {
    return (
      <PerfilForm
        modo={view}
        perfilNome={perfilSelecionado?.nome ?? ""}
        perfilFixo={perfilSelecionado?.fixo ?? false}
        form={form}
        onChange={handleChange}
        onToggle={handleToggle}
        onTodos={handleTodos}
        onNenhum={handleNenhum}
        erro={erro}
        salvando={salvarPerfil.isPending}
        onSalvar={() => salvarPerfil.mutate()}
        onCancelar={handleCancelar}
      />
    );
  }

  return (
    <PerfilLista
      perfis={perfis}
      carregando={perfisQ.isLoading}
      onNovo={abrirNovo}
      onEditar={abrirEditar}
      onExcluir={handleExcluir}
      onClose={onClose}
    />
  );
}

// ─── ABA USUÁRIOS ─────────────────────────────────────────────────────────────
function UsuariosTab() {
  const qc = useQueryClient();
  const [showGerenciarPerfis, setShowGerenciarPerfis] = useState(false);

  // Modal de criação
  const [showModal, setShowModal] = useState(false);
  const [novoUser, setNovoUser] = useState({ nome: "", email: "", senha: "", perfil: "operador", depositanteId: "" });
  const [erroCreate, setErroCreate] = useState("");

  // Modal de edição
  const [editUser, setEditUser] = useState<any>(null);
  const [editForm, setEditForm] = useState({ nome: "", email: "", senha: "", perfil: "operador", depositanteId: "" });
  const [erroEdit, setErroEdit] = useState("");

  const usuariosQ = useQuery({
    queryKey: ["usuarios"],
    queryFn: async () => {
      const token = getToken();
      const res = await fetch("/api/usuarios", {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        credentials: "include",
      });
      return res.json();
    },
    enabled: true,
  });
  const usuarios: any[] = (usuariosQ.data as any)?.usuarios ?? [];

  const depQ = useQuery({
    queryKey: ["depositantes-config"],
    queryFn: async () => (await api.depositantes.$get()).json(),
  });
  const deps: any[] = (depQ.data as any)?.depositantes ?? [];

  // ── Criar ──────────────────────────────────────────────────────────────────
  const criarUser = useMutation({
    mutationFn: async () => {
      const res = await fetch("/api/usuarios/criar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nome: novoUser.nome,
          email: novoUser.email,
          senha: novoUser.senha,
          perfil: novoUser.perfil,
          depositanteId: novoUser.depositanteId ? Number(novoUser.depositanteId) : null,
        }),
        credentials: "include",
      });
      const data = await res.json();
      if (!res.ok) throw new Error((data as any).error ?? "Erro ao criar usuário");
      return data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["usuarios"] });
      setShowModal(false);
      setNovoUser({ nome: "", email: "", senha: "", perfil: "operador", depositanteId: "" });
      setErroCreate("");
    },
    onError: (e: any) => setErroCreate(e.message ?? "Erro desconhecido"),
  });

  // ── Editar ─────────────────────────────────────────────────────────────────
  const abrirEditar = (u: any) => {
    setEditUser(u);
    setEditForm({
      nome: u.nome ?? u.name ?? "",
      email: u.email ?? "",
      senha: "",
      perfil: u.role ?? "operador",
      depositanteId: u.depositanteId ? String(u.depositanteId) : "",
    });
    setErroEdit("");
  };

  const editarUser = useMutation({
    mutationFn: async () => {
      const res = await fetch(`/api/usuarios/${editUser.userId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nome: editForm.nome,
          email: editForm.email,
          senha: editForm.senha || undefined,
          perfil: editForm.perfil,
          depositanteId: editForm.depositanteId ? Number(editForm.depositanteId) : null,
        }),
        credentials: "include",
      });
      const data = await res.json();
      if (!res.ok) throw new Error((data as any).error ?? "Erro ao atualizar usuário");
      return data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["usuarios"] });
      setEditUser(null);
      setErroEdit("");
    },
    onError: (e: any) => setErroEdit(e.message ?? "Erro desconhecido"),
  });

  // ── Excluir ────────────────────────────────────────────────────────────────
  const excluirUser = useMutation({
    mutationFn: async (userId: string) => {
      const res = await fetch(`/api/usuarios/${userId}`, {
        method: "DELETE",
        credentials: "include",
      });
      const data = await res.json();
      if (!res.ok) throw new Error((data as any).error ?? "Erro ao excluir usuário");
      return data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["usuarios"] }),
    onError: (e: any) => alert(e.message),
  });

  const PERFIL_COLORS: Record<string, string> = {
    admin: "bg-purple-100 text-purple-700 dark:bg-purple-900/20 dark:text-purple-400",
    operador: "bg-blue-100 text-blue-700 dark:bg-blue-900/20 dark:text-blue-400",
    conferente: "bg-green-100 text-green-700 dark:bg-green-900/20 dark:text-green-400",
  };

  const fn = (k: string) => (e: any) => setNovoUser(v => ({ ...v, [k]: e.target.value }));
  const fe = (k: string) => (e: any) => setEditForm(v => ({ ...v, [k]: e.target.value }));

  // ── Helpers de campos comuns ───────────────────────────────────────────────
  const CampoTexto = ({ label, value, onChange, type = "text", placeholder = "" }: any) => (
    <div>
      <label className="text-xs font-medium text-gray-600 dark:text-gray-400 mb-1 block">{label}</label>
      <input type={type} value={value} onChange={onChange} placeholder={placeholder}
        className="w-full border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-sm bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-400" />
    </div>
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <div>
          <div className="text-sm font-semibold text-gray-700 dark:text-gray-300">Usuários do Sistema</div>
          <p className="text-xs text-gray-400 mt-0.5">{usuarios.length} usuário{usuarios.length !== 1 ? "s" : ""} cadastrado{usuarios.length !== 1 ? "s" : ""}</p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => setShowGerenciarPerfis(true)}
            className="flex items-center gap-2 px-4 py-2 bg-purple-500 hover:bg-purple-600 text-white rounded-xl font-medium text-sm shadow-sm transition-colors">
            <ShieldCheck size={16} /> Gerenciar Perfis
          </button>
          <button onClick={() => { setShowModal(true); setErroCreate(""); }}
            className="flex items-center gap-2 px-4 py-2 bg-orange-500 hover:bg-orange-600 text-white rounded-xl font-medium text-sm shadow-sm transition-colors">
            <Plus size={16} /> Novo Usuário
          </button>
        </div>
      </div>

      {/* ── Modal Gerenciar Perfis ─────────────────────────────────────────── */}
      {showGerenciarPerfis && (
        <ModalErrorBoundary onClose={() => setShowGerenciarPerfis(false)}>
          <GerenciarPerfisModal onClose={() => setShowGerenciarPerfis(false)} />
        </ModalErrorBoundary>
      )}

      {/* ── Modal Novo Usuário ─────────────────────────────────────────────── */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm">
          <div className="bg-white dark:bg-gray-900 rounded-2xl shadow-2xl w-full max-w-md mx-4 p-6 flex flex-col gap-4">
            <div className="flex items-center justify-between">
              <div className="font-bold text-gray-900 dark:text-white text-base">Novo Usuário</div>
              <button onClick={() => setShowModal(false)} className="text-gray-400 hover:text-gray-700 dark:hover:text-gray-200"><X size={20} /></button>
            </div>
            <div className="flex flex-col gap-3">
              <CampoTexto label="Nome completo" value={novoUser.nome} onChange={fn("nome")} />
              <CampoTexto label="E-mail" value={novoUser.email} onChange={fn("email")} type="email" />
              <CampoTexto label="Senha" value={novoUser.senha} onChange={fn("senha")} type="password" />
              <div>
                <label className="text-xs font-medium text-gray-600 dark:text-gray-400 mb-1 block">Perfil de Acesso</label>
                <select value={novoUser.perfil} onChange={fn("perfil")}
                  className="w-full border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-sm bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-400">
                  <option value="admin">Admin</option>
                  <option value="operador">Operador</option>
                  <option value="conferente">Conferente</option>
                </select>
              </div>
              <div>
                <label className="text-xs font-medium text-gray-600 dark:text-gray-400 mb-1 block">Depositante (opcional)</label>
                <select value={novoUser.depositanteId} onChange={fn("depositanteId")}
                  className="w-full border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-sm bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-400">
                  <option value="">— Todos os depositantes —</option>
                  {deps.map((d: any) => (
                    <option key={d.id} value={d.id}>{d.razaoSocial} ({d.cnpj})</option>
                  ))}
                </select>
              </div>
            </div>
            {erroCreate && <div className="text-xs text-red-500 bg-red-50 dark:bg-red-900/20 px-3 py-2 rounded-lg">{erroCreate}</div>}
            <div className="flex gap-2 justify-end">
              <button onClick={() => setShowModal(false)} className="px-4 py-2 text-sm rounded-lg border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-400">Cancelar</button>
              <button onClick={() => criarUser.mutate()}
                disabled={criarUser.isPending || !novoUser.nome || !novoUser.email || !novoUser.senha}
                className="px-4 py-2 text-sm rounded-lg bg-orange-500 hover:bg-orange-600 text-white font-medium disabled:opacity-60">
                {criarUser.isPending ? "Criando..." : "Criar Usuário"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Modal Editar Usuário ───────────────────────────────────────────── */}
      {editUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm">
          <div className="bg-white dark:bg-gray-900 rounded-2xl shadow-2xl w-full max-w-md mx-4 p-6 flex flex-col gap-4">
            <div className="flex items-center justify-between">
              <div>
                <div className="font-bold text-gray-900 dark:text-white text-base">Editar Usuário</div>
                <div className="text-xs text-gray-400 mt-0.5">{editUser.email}</div>
              </div>
              <button onClick={() => setEditUser(null)} className="text-gray-400 hover:text-gray-700 dark:hover:text-gray-200"><X size={20} /></button>
            </div>

            <div className="flex flex-col gap-3">
              <CampoTexto label="Nome completo" value={editForm.nome} onChange={fe("nome")} />
              <CampoTexto label="E-mail" value={editForm.email} onChange={fe("email")} type="email" />

              {/* Senha opcional */}
              <div>
                <label className="text-xs font-medium text-gray-600 dark:text-gray-400 mb-1 block">
                  Nova Senha <span className="text-gray-400 font-normal">(deixe vazio para não alterar)</span>
                </label>
                <input type="password" value={editForm.senha} onChange={fe("senha")}
                  placeholder="Mínimo 6 caracteres"
                  className="w-full border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-sm bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-400" />
              </div>

              <div>
                <label className="text-xs font-medium text-gray-600 dark:text-gray-400 mb-1 block">Perfil de Acesso</label>
                <select value={editForm.perfil} onChange={fe("perfil")}
                  className="w-full border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-sm bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-400">
                  <option value="admin">Admin</option>
                  <option value="operador">Operador</option>
                  <option value="conferente">Conferente</option>
                </select>
              </div>

              <div>
                <label className="text-xs font-medium text-gray-600 dark:text-gray-400 mb-1 block">Depositante (opcional)</label>
                <select value={editForm.depositanteId} onChange={fe("depositanteId")}
                  className="w-full border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-sm bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-400">
                  <option value="">— Todos os depositantes —</option>
                  {deps.map((d: any) => (
                    <option key={d.id} value={d.id}>{d.razaoSocial} ({d.cnpj})</option>
                  ))}
                </select>
              </div>
            </div>

            {erroEdit && <div className="text-xs text-red-500 bg-red-50 dark:bg-red-900/20 px-3 py-2 rounded-lg">{erroEdit}</div>}

            <div className="flex gap-2 justify-end">
              <button onClick={() => setEditUser(null)} className="px-4 py-2 text-sm rounded-lg border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-400">Cancelar</button>
              <button onClick={() => editarUser.mutate()}
                disabled={editarUser.isPending || !editForm.nome || !editForm.email}
                className="px-4 py-2 text-sm rounded-lg bg-orange-500 hover:bg-orange-600 text-white font-medium disabled:opacity-60 flex items-center gap-2">
                <Check size={15} />
                {editarUser.isPending ? "Salvando..." : "Salvar Alterações"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Tabela de usuários ─────────────────────────────────────────────── */}
      <div className="overflow-hidden rounded-xl border border-gray-100 dark:border-gray-800">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 dark:bg-gray-800">
            <tr>
              {["Nome", "E-mail", "Perfil", "Depositante", "Criado em", "Ações"].map(h => (
                <th key={h} className="px-4 py-3 text-left text-xs font-semibold text-gray-500 dark:text-gray-400">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className="bg-white dark:bg-gray-900">
            {usuariosQ.isLoading ? (
              <tr><td colSpan={6} className="text-center py-8 text-gray-400">Carregando...</td></tr>
            ) : usuarios.length === 0 ? (
              <tr><td colSpan={6} className="text-center py-8 text-gray-400">Nenhum usuário encontrado</td></tr>
            ) : usuarios.map((u: any) => {
              const depVinculado = deps.find((d: any) => d.id === u.depositanteId);
              return (
                <tr key={u.id} className="border-t border-gray-50 dark:border-gray-800 hover:bg-gray-50/50 dark:hover:bg-gray-800/50">
                  <td className="px-4 py-3 font-medium text-gray-900 dark:text-white">{u.nome ?? u.name ?? "—"}</td>
                  <td className="px-4 py-3 text-gray-600 dark:text-gray-400 text-xs">{u.email ?? "—"}</td>
                  <td className="px-4 py-3">
                    <span className={`text-xs px-2 py-0.5 rounded-full font-medium capitalize ${PERFIL_COLORS[u.role] ?? "bg-gray-100 text-gray-600"}`}>
                      {u.role ?? "operador"}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-xs text-gray-600 dark:text-gray-400">
                    {depVinculado
                      ? <span className="bg-blue-50 dark:bg-blue-900/20 text-blue-700 dark:text-blue-400 px-2 py-0.5 rounded-full font-medium">{depVinculado.razaoSocial}</span>
                      : <span className="text-gray-400 italic">Todos</span>}
                  </td>
                  <td className="px-4 py-3 text-xs font-mono text-gray-400">
                    {u.createdAt ? new Date(u.createdAt).toLocaleDateString("pt-BR") : "—"}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => abrirEditar(u)}
                        title="Editar usuário"
                        className="flex items-center gap-1 px-2.5 py-1.5 text-xs rounded-lg bg-blue-50 dark:bg-blue-900/20 text-blue-600 dark:text-blue-400 hover:bg-blue-100 dark:hover:bg-blue-900/40 transition-colors font-medium">
                        <PencilSimple size={12} /> Editar
                      </button>
                      <button
                        onClick={() => {
                          if (window.confirm(`Excluir o usuário "${u.nome ?? u.name}"? Esta ação não pode ser desfeita.`)) {
                            excluirUser.mutate(u.userId);
                          }
                        }}
                        title="Excluir usuário"
                        className="flex items-center gap-1 px-2.5 py-1.5 text-xs rounded-lg bg-red-50 dark:bg-red-900/20 text-red-500 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-900/40 transition-colors font-medium">
                        <Trash size={12} /> Excluir
                      </button>
                    </div>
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

function AuditoriaTab() {
  const { depositanteId } = useDepositante();
  const movsQ = useQuery({
    queryKey: ["auditoria", depositanteId],
    queryFn: async () => (await api.movimentacoes.$get({ query: { depositanteId: String(depositanteId), limit: "100" } })).json(),
    enabled: !!depositanteId,
    refetchInterval: 30000,
  });
  const movs: any[] = (movsQ.data as any)?.movimentacoes ?? [];

  return (
    <div className="flex flex-col gap-4">
      <div className="text-sm font-semibold text-gray-700 dark:text-gray-300">Log de Auditoria (últimas 100 movimentações)</div>
      <div className="overflow-hidden rounded-xl border border-gray-100 dark:border-gray-800">
        <div className="overflow-y-auto max-h-[500px]">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 dark:bg-gray-800 sticky top-0">
              <tr>
                {["Data/Hora", "Produto ID", "Tipo", "Quantidade", "Antes", "Depois", "Motivo", "Usuário"].map(h => (
                  <th key={h} className="px-4 py-2.5 text-left text-xs font-semibold text-gray-500 dark:text-gray-400">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="bg-white dark:bg-gray-900">
              {movsQ.isLoading ? (
                <tr><td colSpan={8} className="text-center py-8 text-gray-400">Carregando...</td></tr>
              ) : movs.length === 0 ? (
                <tr><td colSpan={8} className="text-center py-8 text-gray-400">Nenhuma movimentação registrada</td></tr>
              ) : movs.map((m: any) => (
                <tr key={m.id} className="border-t border-gray-50 dark:border-gray-800 hover:bg-gray-50/50 dark:hover:bg-gray-800/50">
                  <td className="px-4 py-2.5 text-xs font-mono text-gray-500 dark:text-gray-400 whitespace-nowrap">
                    {m.createdAt ? new Date(m.createdAt).toLocaleString("pt-BR") : "—"}
                  </td>
                  <td className="px-4 py-2.5 font-mono text-xs text-gray-400">{m.produtoId}</td>
                  <td className="px-4 py-2.5 text-xs font-medium text-gray-700 dark:text-gray-300">{m.tipo}</td>
                  <td className="px-4 py-2.5 font-semibold text-gray-900 dark:text-white">{m.quantidade}</td>
                  <td className="px-4 py-2.5 text-gray-500 dark:text-gray-400">{m.quantidadeAnterior ?? "—"}</td>
                  <td className="px-4 py-2.5 text-gray-500 dark:text-gray-400">{m.quantidadePos ?? "—"}</td>
                  <td className="px-4 py-2.5 text-xs text-gray-500 dark:text-gray-400 max-w-36 truncate">{m.motivo ?? "—"}</td>
                  <td className="px-4 py-2.5 text-xs font-mono text-gray-400 max-w-24 truncate">{m.userId ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// ─── ABA EMPRESAS DO GRUPO ────────────────────────────────────────────────────
function EmpresasGrupoTab() {
  const qc = useQueryClient();
  const { gestoraId, select: selectGestora } = useGestora();
  const [showForm, setShowForm] = useState(false);
  const [editando, setEditando] = useState<any | null>(null);
  const emptyForm = { razaoSocial: "", nomeFantasia: "", cnpj: "", ie: "", endereco: "", cidade: "", uf: "SP", cep: "", telefone: "", email: "" };
  const [form, setForm] = useState(emptyForm);

  const empresasQ = useQuery({
    queryKey: ["empresas-grupo"],
    queryFn: async () => {
      const res = await fetch("/api/empresas-grupo", { credentials: "include" });
      return res.json();
    },
  });
  const empresas: any[] = (empresasQ.data as any)?.empresas ?? [];

  const salvar = useMutation({
    mutationFn: async () => {
      const url = editando ? `/api/empresas-grupo/${editando.id}` : "/api/empresas-grupo";
      const method = editando ? "PUT" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(form),
      });
      return res.json();
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["empresas-grupo"] });
      setShowForm(false);
      setEditando(null);
      setForm(emptyForm);
    },
  });

  const remover = useMutation({
    mutationFn: async (id: number) => {
      const res = await fetch(`/api/empresas-grupo/${id}`, { method: "DELETE", credentials: "include" });
      const data = await res.json();
      if (!res.ok) throw new Error((data as any).message ?? "Erro");
      return data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["empresas-grupo"] }),
    onError: (e: any) => alert(e.message),
  });

  const definirPrincipal = useMutation({
    mutationFn: async (id: number) => {
      const res = await fetch(`/api/empresas-grupo/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ principal: true }),
      });
      return res.json();
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["empresas-grupo"] }),
  });

  const abrirEditar = (e: any) => {
    setEditando(e);
    setForm({
      razaoSocial: e.razaoSocial ?? "",
      nomeFantasia: e.nomeFantasia ?? "",
      cnpj: e.cnpj ?? "",
      ie: e.ie ?? "",
      endereco: e.endereco ?? "",
      cidade: e.cidade ?? "",
      uf: e.uf ?? "SP",
      cep: e.cep ?? "",
      telefone: e.telefone ?? "",
      email: e.email ?? "",
    });
    setShowForm(true);
  };

  const f = (k: string) => (e: any) => setForm(v => ({ ...v, [k]: e.target.value }));
  const fmtCnpj = (v: string) => v.replace(/\D/g, "").replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, "$1.$2.$3/$4-$5");

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <div>
          <div className="text-sm font-semibold text-gray-700 dark:text-gray-300">Empresas do Grupo</div>
          <p className="text-xs text-gray-400 mt-0.5">Empresas proprietárias/gestoras do sistema. A empresa ativa aparece em PDFs, NF-e e relatórios.</p>
        </div>
        <button onClick={() => { setEditando(null); setForm(emptyForm); setShowForm(v => !v); }}
          className="flex items-center gap-2 px-4 py-2 bg-orange-500 hover:bg-orange-600 text-white rounded-xl font-medium text-sm shadow-sm transition-colors">
          <Plus size={16} /> Nova Empresa
        </button>
      </div>

      {showForm && (
        <div className="bg-orange-50 dark:bg-orange-900/10 border border-orange-200 dark:border-orange-800 rounded-xl p-5 flex flex-col gap-3">
          <div className="text-sm font-semibold text-gray-800 dark:text-white mb-1">
            {editando ? `Editar: ${editando.nomeFantasia || editando.razaoSocial}` : "Nova Empresa do Grupo"}
          </div>
          <div className="grid grid-cols-2 gap-3">
            {[
              ["Razão Social *", "razaoSocial"], ["Nome Fantasia", "nomeFantasia"],
              ["CNPJ *", "cnpj"], ["Inscrição Estadual", "ie"],
              ["Telefone", "telefone"], ["E-mail", "email"],
              ["CEP", "cep"], ["Cidade", "cidade"],
            ].map(([label, key]) => (
              <div key={key}>
                <label className="text-xs font-medium text-gray-600 dark:text-gray-400 mb-1 block">{label}</label>
                <input
                  value={(form as any)[key]}
                  onChange={key === "cnpj" ? e => setForm(v => ({ ...v, cnpj: fmtCnpj(e.target.value) })) : f(key)}
                  maxLength={key === "cnpj" ? 18 : undefined}
                  className="w-full border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-sm bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-400"
                />
              </div>
            ))}
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2">
              <label className="text-xs font-medium text-gray-600 dark:text-gray-400 mb-1 block">Endereço</label>
              <input value={form.endereco} onChange={f("endereco")}
                className="w-full border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-sm bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-400" />
            </div>
            <div>
              <label className="text-xs font-medium text-gray-600 dark:text-gray-400 mb-1 block">UF</label>
              <select value={form.uf} onChange={f("uf")}
                className="w-full border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-sm bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-400">
                {["AC","AL","AM","AP","BA","CE","DF","ES","GO","MA","MG","MS","MT","PA","PB","PE","PI","PR","RJ","RN","RO","RR","RS","SC","SE","SP","TO"].map(uf => (
                  <option key={uf} value={uf}>{uf}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="flex gap-2 justify-end mt-1">
            <button onClick={() => { setShowForm(false); setEditando(null); }}
              className="px-4 py-2 text-sm rounded-lg border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-400">Cancelar</button>
            <button onClick={() => salvar.mutate()} disabled={salvar.isPending || !form.razaoSocial || !form.cnpj}
              className="px-4 py-2 text-sm rounded-lg bg-orange-500 hover:bg-orange-600 text-white font-medium disabled:opacity-60 flex items-center gap-2">
              <Check size={15} />
              {salvar.isPending ? "Salvando..." : editando ? "Salvar Alterações" : "Cadastrar"}
            </button>
          </div>
        </div>
      )}

      {/* Lista */}
      <div className="flex flex-col gap-3">
        {empresasQ.isLoading ? (
          <div className="text-center py-8 text-gray-400 text-sm">Carregando...</div>
        ) : empresas.length === 0 ? (
          <div className="text-center py-8 text-gray-400 text-sm">Nenhuma empresa cadastrada</div>
        ) : empresas.map((e: any) => (
          <div key={e.id}
            className={`flex items-center gap-4 p-4 rounded-xl border transition-colors ${gestoraId === e.id ? "border-orange-400 bg-orange-50 dark:bg-orange-900/10" : "border-gray-100 dark:border-gray-800 bg-white dark:bg-gray-900"}`}>
            {/* Ícone */}
            <div className={`w-10 h-10 rounded-lg flex items-center justify-center flex-shrink-0 ${e.principal ? "bg-orange-500 text-white" : "bg-gray-100 dark:bg-gray-800 text-gray-500"}`}>
              <Briefcase size={20} weight="fill" />
            </div>
            {/* Info */}
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-semibold text-gray-900 dark:text-white text-sm">{e.razaoSocial}</span>
                {e.nomeFantasia && e.nomeFantasia !== e.razaoSocial && (
                  <span className="text-xs text-gray-500 dark:text-gray-400">({e.nomeFantasia})</span>
                )}
                {e.principal && (
                  <span className="text-[10px] bg-orange-100 dark:bg-orange-900/30 text-orange-600 dark:text-orange-400 px-2 py-0.5 rounded-full font-bold uppercase flex items-center gap-1">
                    <Star size={9} weight="fill" /> Principal
                  </span>
                )}
                {gestoraId === e.id && (
                  <span className="text-[10px] bg-green-100 dark:bg-green-900/30 text-green-600 dark:text-green-400 px-2 py-0.5 rounded-full font-bold uppercase">
                    Ativa
                  </span>
                )}
              </div>
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5 font-mono">{e.cnpj} {e.uf ? `· ${e.uf}` : ""} {e.cidade ? `· ${e.cidade}` : ""}</p>
            </div>
            {/* Ações */}
            <div className="flex items-center gap-2 flex-shrink-0">
              <button onClick={() => selectGestora(e.id)}
                className={`text-xs px-3 py-1.5 rounded-lg font-medium transition-colors ${gestoraId === e.id ? "bg-green-500 text-white" : "bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400 hover:bg-orange-100 hover:text-orange-600"}`}>
                {gestoraId === e.id ? "Ativa" : "Ativar"}
              </button>
              {!e.principal && (
                <button onClick={() => { if (window.confirm(`Definir "${e.razaoSocial}" como empresa principal?`)) definirPrincipal.mutate(e.id); }}
                  title="Definir como principal"
                  className="p-1.5 text-gray-400 hover:text-orange-500 transition-colors">
                  <Star size={15} />
                </button>
              )}
              <button onClick={() => abrirEditar(e)} className="p-1.5 text-gray-400 hover:text-blue-500 transition-colors">
                <PencilSimple size={15} />
              </button>
              {!e.principal && (
                <button onClick={() => { if (window.confirm("Remover empresa do grupo?")) remover.mutate(e.id); }}
                  className="p-1.5 text-gray-400 hover:text-red-500 transition-colors">
                  <Trash size={15} />
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ─── CONFIG PAGE ──────────────────────────────────────────────────────────────
export function ConfigPage() {
  const [tab, setTab] = useState<Tab>("empresas");
  const [, params] = useLocation();
  const { data: session } = authClient.useSession();

  // Suporte a ?tab=empresas via URL
  useEffect(() => {
    const urlParams = new URLSearchParams(window.location.search);
    const t = urlParams.get("tab");
    if (t && ["depositantes","usuarios","auditoria","empresas"].includes(t)) setTab(t as Tab);
  }, []);

  const TABS: { key: Tab; label: string; icon: React.ReactNode }[] = [
    { key: "empresas", label: "Empresas do Grupo", icon: <Briefcase size={16} /> },
    { key: "depositantes", label: "Depositantes", icon: <Buildings size={16} /> },
    { key: "usuarios", label: "Usuários", icon: <Users size={16} /> },
    { key: "auditoria", label: "Auditoria", icon: <ClockCounterClockwise size={16} /> },
  ];

  return (
    <div className="p-6 flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Configurações</h1>
        <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">Gestão de depositantes, usuários e auditoria</p>
      </div>

      {/* Session info */}
      {session?.user && (
        <div className="bg-orange-50 dark:bg-orange-900/10 border border-orange-200 dark:border-orange-800 rounded-xl px-4 py-3 flex items-center gap-3 text-sm">
          <div className="w-8 h-8 rounded-full bg-orange-500 flex items-center justify-center text-white font-bold text-sm">
            {session.user.name?.[0]?.toUpperCase() ?? "U"}
          </div>
          <div>
            <div className="font-semibold text-gray-900 dark:text-white">{session.user.name}</div>
            <div className="text-xs text-gray-500 dark:text-gray-400">{session.user.email} · {(session.user as any).perfil ?? "admin"}</div>
          </div>
        </div>
      )}

      {/* Tabs */}
      <div className="flex rounded-xl bg-gray-100 dark:bg-gray-800 p-1 gap-1 w-fit">
        {TABS.map(t => (
          <button key={t.key} onClick={() => setTab(t.key)}
            className={`flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg transition-all ${tab === t.key ? "bg-white dark:bg-gray-700 shadow-sm text-gray-900 dark:text-white" : "text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300"}`}>
            {t.icon} {t.label}
          </button>
        ))}
      </div>

      <div>
        {tab === "empresas" && <EmpresasGrupoTab />}
        {tab === "depositantes" && <DepositantesTab />}
        {tab === "usuarios" && <UsuariosTab />}
        {tab === "auditoria" && <AuditoriaTab />}
      </div>
    </div>
  );
}

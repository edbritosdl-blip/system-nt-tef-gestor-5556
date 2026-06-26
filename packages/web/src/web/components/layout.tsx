import { Link, useLocation } from "wouter";
import {
  House, Package, Warehouse, FileText, ClipboardText,
  ArrowsLeftRight, Tag, ShoppingCart, ChartBar,
  Gear, SignOut, Sun, Moon, Bell, Buildings, CaretDown,
  Receipt, ShieldCheck, Briefcase, ArrowsClockwise, NavigationArrow, ArrowsDownUp,
  DeviceMobile
} from "@phosphor-icons/react";
import { authClient, clearToken } from "../lib/auth";
import { useTheme } from "../hooks/use-theme";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../lib/api";
import { useDepositante } from "../hooks/use-depositante";
import { useGestora } from "../hooks/use-gestora";
import { useState, useRef, useEffect } from "react";

const navItems = [
  { href: "/", icon: House, label: "Dashboard" },
  { href: "/produtos", icon: Package, label: "Produtos" },
  { href: "/estoque", icon: Warehouse, label: "Estoque" },
  { href: "/nfe", icon: FileText, label: "NF-e/Movimentação" },
  { href: "/cfops-classificacao", icon: ArrowsDownUp, label: "Tabela CFOPs" },
  { href: "/inventario", icon: ClipboardText, label: "Inventário" },
  { href: "/ajustes", icon: ArrowsLeftRight, label: "Ajustes" },
  { href: "/etiquetas", icon: Tag, label: "Etiquetas" },
  { href: "/aprovacoes-coletor", icon: DeviceMobile, label: "Coletor RF" },
  { href: "/pedidos", icon: ShoppingCart, label: "Pedidos" },
  { href: "/relatorios", icon: ChartBar, label: "Relatórios" },
  { href: "/config", icon: Gear, label: "Configurações" },
  { href: "/fiscal", icon: Receipt, label: "Fiscal 3PL" },
  { href: "/certificados", icon: ShieldCheck, label: "Certificados" },
  { href: "/roteirizacao", icon: NavigationArrow, label: "Roteirização" },
];

export function AppLayout({ children }: { children: React.ReactNode }) {
  const [location] = useLocation();
  const { theme, toggle } = useTheme();
  const { data: session } = authClient.useSession();
  const { depositanteId, depositanteNome, select } = useDepositante();
  const { gestoraId, select: selectGestora } = useGestora();
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const qc = useQueryClient();
  const [refreshing, setRefreshing] = useState(false);
  // nomeDepoLocal: apenas fallback visual para o badge — fonte primária é depositanteNome do hook
  const [nomeDepoLocal, setNomeDepoLocal] = useState<string>("");

  async function handleRefresh() {
    setRefreshing(true);
    await qc.invalidateQueries();
    setTimeout(() => setRefreshing(false), 600);
  }

  const aprovColetorQ = useQuery({
    queryKey: ["aprov-coletor-count", depositanteId],
    queryFn: async () =>
      (await api["aprovacoes-coletor"].pendentes.count.$get({ query: { depositanteId: String(depositanteId || 0) } })).json(),
    refetchInterval: 30000,
  });
  const aprovColetorCount = (aprovColetorQ.data as any)?.count ?? 0;

  const depositantesQ = useQuery({
    queryKey: ["depositantes"],
    queryFn: async () => (await api.depositantes.$get()).json(),
  });

  const alertasQ = useQuery({
    queryKey: ["alertas", depositanteId],
    queryFn: async () => (await api.produtos.alertas.$get({ query: { depositanteId: String(depositanteId) } })).json(),
    refetchInterval: 60000,
  });

  const empresasQ = useQuery({
    queryKey: ["empresas-grupo"],
    queryFn: async () => {
      const res = await fetch("/api/empresas-grupo", { credentials: "include" });
      return res.json();
    },
  });

  const handleSignOut = async () => {
    await authClient.signOut();
    clearToken();
    window.location.href = "/login";
  };

  const [depoPopover, setDepoPopover] = useState(false);
  const [gestoraPopover, setGestoraPopover] = useState(false);
  const popoverRef = useRef<HTMLDivElement>(null);
  const gestoraPopoverRef = useRef<HTMLDivElement>(null);

  const depositantes = (depositantesQ.data as any)?.depositantes ?? [];
  const alertasCount = (alertasQ.data as any)?.alertas?.length ?? 0;
  const activeDepo = depositantes.find((d: any) => Number(d.id) === Number(depositanteId));

  // Inicialização: na primeira carga, se há depositanteId salvo mas nome vazio no hook,
  // popula o nome a partir da lista — SÓ se o hook ainda não tem nome gravado
  useEffect(() => {
    if (activeDepo && !depositanteNome) {
      const nome = activeDepo.nomeFantasia || activeDepo.razaoSocial || "";
      // Usa select() para gravar corretamente — isso é inicialização de reload de página
      select(Number(activeDepo.id), nome);
    }
  }, [activeDepo?.id]); // eslint-disable-line

  const empresas: any[] = (empresasQ.data as any)?.empresas ?? [];
  // Se nenhuma gestora selecionada, usa a principal
  const activeGestora = empresas.find((e: any) => e.id === gestoraId)
    ?? empresas.find((e: any) => e.principal)
    ?? empresas[0]
    ?? null;

  // Quando empresas carregam e não há seleção, auto-seleciona a principal
  useEffect(() => {
    if (!gestoraId && empresas.length > 0) {
      const principal = empresas.find((e: any) => e.principal) ?? empresas[0];
      if (principal) selectGestora(principal.id);
    }
  }, [empresas.length]);

  // Fecha popovers ao clicar fora
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) setDepoPopover(false);
      if (gestoraPopoverRef.current && !gestoraPopoverRef.current.contains(e.target as Node)) setGestoraPopover(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  return (
    <div className="flex h-screen bg-gray-100 dark:bg-gray-950 font-sans">
      {/* Sidebar */}
      <aside className={`${sidebarOpen ? "w-60" : "w-16"} transition-all duration-200 bg-[#3D1F00] dark:bg-gray-900 flex flex-col shadow-xl z-20`}>

        {/* ── EMPRESA GESTORA ATIVA ────────────────────────── */}
        <div className="px-3 py-3 border-b border-[#5A3010] relative" ref={gestoraPopoverRef}>
          {sidebarOpen ? (
            <>
              <label className="text-orange-300 text-[9px] uppercase tracking-wider mb-1 block font-semibold">Empresa Gestora</label>
              <button
                onClick={() => setGestoraPopover(v => !v)}
                className="w-full flex items-center gap-2 bg-[#5A3010] hover:bg-[#7A4020] text-white text-xs rounded-lg px-2 py-2 border border-[#7A4020] transition-colors text-left"
              >
                <Briefcase size={14} className="text-orange-300 flex-shrink-0" />
                <div className="flex-1 min-w-0">
                  <p className="font-semibold truncate text-white text-xs leading-tight">
                    {activeGestora?.nomeFantasia || activeGestora?.razaoSocial || "Selecionar..."}
                  </p>
                  <p className="text-[9px] text-orange-300 truncate">{activeGestora?.cnpj ?? ""}</p>
                </div>
                <CaretDown size={11} className="text-orange-300 flex-shrink-0" />
              </button>
            </>
          ) : (
            <button
              onClick={() => setGestoraPopover(v => !v)}
              title={activeGestora ? (activeGestora.nomeFantasia || activeGestora.razaoSocial) : "Empresa Gestora"}
              className="w-10 h-10 flex items-center justify-center rounded-lg mx-auto bg-[#E87722] text-white hover:bg-orange-600 transition-colors"
            >
              <Briefcase size={18} />
            </button>
          )}

          {/* Popover seleção de gestora */}
          {gestoraPopover && (
            <div className={`absolute ${sidebarOpen ? "left-2 right-2 top-full mt-1" : "left-14 top-0 w-64"} z-50 bg-[#2A1400] border border-[#7A4020] rounded-xl shadow-2xl p-3`}>
              <p className="text-orange-300 text-[10px] uppercase tracking-wider mb-2 font-semibold">Empresas do Grupo</p>
              <div className="flex flex-col gap-1 max-h-64 overflow-y-auto">
                {empresas.length === 0 ? (
                  <p className="text-orange-200 text-xs py-2 text-center opacity-60">Nenhuma empresa cadastrada</p>
                ) : empresas.map((e: any) => (
                  <button
                    key={e.id}
                    onClick={() => { selectGestora(e.id); setGestoraPopover(false); }}
                    className={`text-left text-xs px-3 py-2.5 rounded-lg transition-colors flex items-center gap-2 ${gestoraId === e.id || (!gestoraId && e.principal) ? "bg-[#E87722] text-white" : "text-orange-100 hover:bg-[#5A3010]"}`}
                  >
                    <div className="flex-1 min-w-0">
                      <p className="font-semibold truncate">{e.nomeFantasia || e.razaoSocial}</p>
                      <p className="text-[9px] opacity-70 truncate">{e.cnpj}</p>
                    </div>
                    {e.principal && (
                      <span className="text-[8px] bg-white/20 px-1.5 py-0.5 rounded-full font-bold uppercase tracking-wide flex-shrink-0">Principal</span>
                    )}
                  </button>
                ))}
              </div>
              <Link href="/config?tab=empresas">
                <a onClick={() => setGestoraPopover(false)}
                  className="mt-2 w-full text-center text-[10px] text-orange-400 hover:text-orange-200 block pt-2 border-t border-[#5A3010]">
                  Gerenciar empresas do grupo →
                </a>
              </Link>
            </div>
          )}
        </div>

        {/* ── LOGO / TÍTULO ───────────────────────────────── */}
        <div className="flex items-center gap-3 px-4 py-3 border-b border-[#5A3010]">
          <div className="w-8 h-8 rounded-lg bg-[#E87722] flex items-center justify-center flex-shrink-0">
            <Warehouse size={18} weight="bold" color="white" />
          </div>
          {sidebarOpen && (
            <div className="overflow-hidden">
              <p className="text-white font-bold text-xs leading-tight">
                {activeGestora?.nomeFantasia || activeGestora?.razaoSocial || "NT-TEF"}
              </p>
              <p className="text-orange-300 text-[10px]">Gestor de Estoque</p>
            </div>
          )}
        </div>

        {/* ── DEPOSITANTE SELECTOR ────────────────────────── */}
        <div className="px-3 py-2 border-b border-[#5A3010] relative" ref={popoverRef}>
          {sidebarOpen ? (
            <>
              <label className="text-orange-300 text-[10px] uppercase tracking-wider mb-1 block">Depositante</label>
              <select
                value={depositanteId}
                onChange={e => {
                  const id = Number(e.target.value);
                  const dep = depositantes.find((d: any) => Number(d.id) === id);
                  const nome = dep ? (dep.nomeFantasia || dep.razaoSocial || "") : "";
                  setNomeDepoLocal(nome);
                  select(id, nome);
                }}
                className="w-full bg-[#5A3010] text-white text-xs rounded px-2 py-1.5 border border-[#7A4020] focus:outline-none cursor-pointer"
              >
                <option value={0}>— Selecionar —</option>
                {depositantes.map((d: any) => (
                  <option key={d.id} value={d.id}>{d.nomeFantasia || d.razaoSocial}</option>
                ))}
              </select>
            </>
          ) : (
            <>
              <button
                onClick={() => setDepoPopover(v => !v)}
                title={activeDepo ? (activeDepo.nomeFantasia || activeDepo.razaoSocial) : "Selecionar Depositante"}
                className={`w-10 h-10 flex items-center justify-center rounded-lg mx-auto transition-colors ${depositanteId ? "bg-[#E87722] text-white" : "bg-[#5A3010] text-orange-300 hover:bg-[#7A4020]"}`}
              >
                <Buildings size={18} />
              </button>
              {depoPopover && (
                <div className="absolute left-14 top-0 z-50 bg-[#3D1F00] border border-[#7A4020] rounded-xl shadow-2xl p-3 w-56">
                  <p className="text-orange-300 text-[10px] uppercase tracking-wider mb-2">Selecionar Depositante</p>
                  <div className="flex flex-col gap-1">
                    {depositantes.length === 0 ? (
                      <p className="text-orange-200 text-xs py-2 text-center opacity-60">Nenhum depositante cadastrado</p>
                    ) : depositantes.map((d: any) => (
                      <button
                        key={d.id}
                        onClick={() => { const n = d.nomeFantasia || d.razaoSocial || ""; setNomeDepoLocal(n); select(d.id, n); setDepoPopover(false); }}
                        className={`text-left text-xs px-3 py-2 rounded-lg transition-colors ${depositanteId === d.id ? "bg-[#E87722] text-white" : "text-orange-100 hover:bg-[#5A3010]"}`}
                      >
                        <p className="font-medium truncate">{d.nomeFantasia || d.razaoSocial}</p>
                        <p className="text-[10px] opacity-60 truncate">{d.cnpj}</p>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* ── NAV ─────────────────────────────────────────── */}
        <nav className="flex-1 py-3 overflow-y-auto">
          {navItems.map(({ href, icon: Icon, label }) => {
            const active = href === "/" ? location === "/" : location.startsWith(href);
            return (
              <Link key={href} href={href}>
                <a className={`flex items-center gap-3 px-4 py-2.5 mx-2 rounded-lg mb-0.5 transition-colors cursor-pointer
                  ${active
                    ? "bg-[#E87722] text-white"
                    : "text-orange-200 hover:bg-[#5A3010] hover:text-white"}`}>
                  <Icon size={20} weight={active ? "fill" : "regular"} className="flex-shrink-0" />
                  {sidebarOpen && <span className="text-sm font-medium flex-1">{label}</span>}
                  {sidebarOpen && href === "/aprovacoes-coletor" && aprovColetorCount > 0 && (
                    <span className="ml-auto min-w-[20px] h-5 px-1.5 rounded-full bg-red-500 text-white text-[11px] font-bold flex items-center justify-center">
                      {aprovColetorCount}
                    </span>
                  )}
                </a>
              </Link>
            );
          })}
        </nav>

        {/* ── BOTTOM ──────────────────────────────────────── */}
        <div className="border-t border-[#5A3010] p-3 flex items-center gap-2">
          <button onClick={toggle} className="p-2 rounded-lg text-orange-300 hover:bg-[#5A3010]">
            {theme === "dark" ? <Sun size={18} /> : <Moon size={18} />}
          </button>
          {sidebarOpen && (
            <div className="flex-1 min-w-0">
              <p className="text-white text-xs font-medium truncate">{session?.user?.name}</p>
              <p className="text-orange-300 text-[10px] truncate">{session?.user?.email}</p>
            </div>
          )}
          <button onClick={handleSignOut} className="p-2 rounded-lg text-orange-300 hover:bg-red-900 hover:text-red-300">
            <SignOut size={18} />
          </button>
        </div>
      </aside>

      {/* ── MAIN ────────────────────────────────────────────── */}
      <div className="flex-1 flex flex-col overflow-hidden">
        {/* Header */}
        <header className="bg-white dark:bg-gray-900 border-b border-gray-200 dark:border-gray-800 h-14 flex items-center px-4 gap-4 shadow-sm z-10">
          <button onClick={() => setSidebarOpen(v => !v)} className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-500">
            <div className="flex flex-col gap-1">
              <div className="w-5 h-0.5 bg-current" />
              <div className="w-5 h-0.5 bg-current" />
              <div className="w-5 h-0.5 bg-current" />
            </div>
          </button>
          <div className="flex-1" />

          {/* Botão Atualizar dados */}
          <button
            onClick={handleRefresh}
            disabled={refreshing}
            title="Atualizar dados"
            className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-500 dark:text-gray-400 hover:text-orange-500 dark:hover:text-orange-400 transition-colors disabled:opacity-60"
          >
            <ArrowsClockwise size={18} className={refreshing ? "animate-spin" : ""} />
          </button>

          {/* Badge empresa gestora ativa */}
          {activeGestora && (
            <div className="hidden md:flex items-center gap-1.5 text-xs font-medium text-orange-700 dark:text-orange-400 bg-orange-50 dark:bg-orange-900/20 px-3 py-1.5 rounded-full border border-orange-200 dark:border-orange-800">
              <Briefcase size={13} weight="fill" />
              <span>{activeGestora.nomeFantasia || activeGestora.razaoSocial}</span>
              <span className="text-orange-400 dark:text-orange-600 font-normal">{activeGestora.cnpj}</span>
            </div>
          )}

          {/* Alerts */}
          {alertasCount > 0 && (
            <Link href="/relatorios">
              <a className="flex items-center gap-1.5 bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-400 text-xs font-medium px-3 py-1.5 rounded-full border border-red-200 dark:border-red-800 cursor-pointer">
                <Bell size={14} weight="fill" />
                {alertasCount} alerta{alertasCount > 1 ? "s" : ""}
              </a>
            </Link>
          )}

          {/* Depositante badge — usa depositanteNome do hook (localStorage) como fonte de verdade */}
          {depositanteNome && (
            <div className="flex items-center gap-1.5 text-xs text-gray-600 dark:text-gray-400 bg-gray-100 dark:bg-gray-800 px-3 py-1.5 rounded-full">
              <Buildings size={14} />
              {depositanteNome}
            </div>
          )}
        </header>

        {/* Content */}
        <main className="flex-1 overflow-auto bg-gray-50 dark:bg-gray-950">
          {children}
        </main>
      </div>
    </div>
  );
}

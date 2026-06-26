import { useState, useEffect, useCallback, useRef, Component } from "react";
import type { ReactNode } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { hc } from "hono/client";
import type { AppType } from "../../api";
import { toast } from "sonner";
import {
  MapPin, Truck, Plus, Trash, ArrowsCounterClockwise,
  NavigationArrow, Download, Upload, WhatsappLogo, QrCode,
  Warning, Clock, Package, Eye, X, Check, ArrowRight,
  FileArrowUp, Clipboard, LinkSimple, List, MapTrifold, CheckCircle
} from "@phosphor-icons/react";

const api = hc<AppType>("/").api;

// ─── Types ────────────────────────────────────────────────────────────────────
interface Veiculo {
  id: number; nome: string; placa?: string; motorista?: string;
  cnhCategoria?: string; capacidadePeso?: number; jornada?: number; ativo?: boolean;
}
interface Parada {
  id?: number; rotaId?: number; roteirizacaoId?: number; nfeId?: number;
  ordem?: number; nome?: string; cnpjCpf?: string;
  logradouro?: string; numero?: string; bairro?: string; cidade?: string; uf?: string; cep?: string;
  enderecoCompleto?: string; lat?: number; lng?: number; geocodificado?: boolean;
  peso?: number; volume?: number; prioridade?: number;
  janelaInicio?: string; janelaFim?: string; status?: string;
  observacao?: string; nfeNumero?: string;
}
interface Rota {
  id: number; roteirizacaoId: number; veiculoId?: number; nomeVeiculo?: string;
  cor?: string; totalParadas?: number; totalPeso?: number;
  distanciaEstimadaKm?: number; tempoEstimadoMin?: number;
  horasExtras?: number; linkGoogleMaps?: string;
}
interface Roteirizacao {
  id: number; nome: string; data: string; status: string;
  totalParadas?: number; totalPeso?: number; observacao?: string;
  createdAt?: string | number;
}

const CORES = ["#E87722", "#22C55E", "#3B82F6", "#A855F7", "#EF4444", "#F59E0B", "#06B6D4", "#84CC16"];

// ─── Helpers ──────────────────────────────────────────────────────────────────
function fmtMin(min: number) {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h > 0 ? `${h}h ${m}min` : `${m}min`;
}
function statusBadge(s: string) {
  const map: Record<string, string> = {
    rascunho: "bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-300",
    otimizado: "bg-blue-100 text-blue-700 dark:bg-blue-900 dark:text-blue-300",
    em_execucao: "bg-yellow-100 text-yellow-700 dark:bg-yellow-900 dark:text-yellow-300",
    concluido: "bg-green-100 text-green-700 dark:bg-green-900 dark:text-green-300",
  };
  const label: Record<string, string> = { rascunho: "Rascunho", otimizado: "Otimizado", em_execucao: "Em Execução", concluido: "Concluído" };
  return <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${map[s] ?? map.rascunho}`}>{label[s] ?? s}</span>;
}

// ─── Modal: Novo/Editar Veículo ───────────────────────────────────────────────
function VeiculoModal({ open, onClose, veiculo, onSaved }: {
  open: boolean; onClose: () => void; veiculo?: Veiculo; onSaved: () => void;
}) {
  const [form, setForm] = useState<Partial<Veiculo>>(veiculo ?? { cnhCategoria: "B", jornada: 8, ativo: true });
  const qc = useQueryClient();

  useEffect(() => { setForm(veiculo ?? { cnhCategoria: "B", jornada: 8, ativo: true }); }, [veiculo, open]);

  const save = useMutation({
    mutationFn: async () => {
      if (veiculo?.id) {
        await fetch(`/api/roteirizacao/veiculos/${veiculo.id}`, {
          method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form),
        });
      } else {
        await fetch("/api/roteirizacao/veiculos", {
          method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form),
        });
      }
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["veiculos"] }); toast.success("Veículo salvo!"); onSaved(); onClose(); },
    onError: () => toast.error("Erro ao salvar veículo"),
  });

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
      <div className="bg-white dark:bg-gray-800 rounded-xl shadow-xl w-full max-w-lg p-6 mx-4">
        <div className="flex justify-between items-center mb-4">
          <h3 className="text-lg font-bold text-gray-900 dark:text-white">{veiculo ? "Editar Veículo" : "Novo Veículo"}</h3>
          <button onClick={onClose}><X size={20} /></button>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="col-span-2">
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Nome do Veículo *</label>
            <input className="input-base w-full" value={form.nome ?? ""} onChange={e => setForm(f => ({ ...f, nome: e.target.value }))} placeholder="Ex: Truck 01" />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Placa</label>
            <input className="input-base w-full" value={form.placa ?? ""} onChange={e => setForm(f => ({ ...f, placa: e.target.value }))} placeholder="ABC-1234" />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">CNH</label>
            <select className="input-base w-full" value={form.cnhCategoria ?? "B"} onChange={e => setForm(f => ({ ...f, cnhCategoria: e.target.value }))}>
              {["A", "B", "C", "D", "E"].map(c => <option key={c}>{c}</option>)}
            </select>
          </div>
          <div className="col-span-2">
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Motorista</label>
            <input className="input-base w-full" value={form.motorista ?? ""} onChange={e => setForm(f => ({ ...f, motorista: e.target.value }))} placeholder="Nome do motorista" />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Cap. Peso (kg)</label>
            <input className="input-base w-full" type="number" value={form.capacidadePeso ?? 0} onChange={e => setForm(f => ({ ...f, capacidadePeso: Number(e.target.value) }))} />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Jornada (h/dia)</label>
            <input className="input-base w-full" type="number" step="0.5" value={form.jornada ?? 8} onChange={e => setForm(f => ({ ...f, jornada: Number(e.target.value) }))} />
          </div>
        </div>
        {(form.cnhCategoria === "C" || form.cnhCategoria === "D" || form.cnhCategoria === "E") && (
          <div className="mt-3 p-3 bg-yellow-50 dark:bg-yellow-900/30 border border-yellow-300 rounded-lg flex gap-2 items-center text-sm text-yellow-800 dark:text-yellow-300">
            <Warning size={18} weight="bold" />
            <span>CNH {form.cnhCategoria} exige exame toxicológico periódico (Res. CONTRAN 592/2016)</span>
          </div>
        )}
        <div className="mt-4 flex justify-end gap-2">
          <button className="btn-secondary" onClick={onClose}>Cancelar</button>
          <button className="btn-primary" onClick={() => save.mutate()} disabled={!form.nome || save.isPending}>
            {save.isPending ? "Salvando..." : "Salvar"}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Modal: Nova Roteirização ─────────────────────────────────────────────────
function NovaRoteirizacaoModal({ open, onClose, onCreated }: {
  open: boolean; onClose: () => void; onCreated: (id: number) => void;
}) {
  const [nome, setNome] = useState("");
  const [data, setData] = useState(new Date().toISOString().slice(0, 10));
  const qc = useQueryClient();

  const create = useMutation({
    mutationFn: async () => {
      const res = await fetch("/api/roteirizacao", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nome, data }),
      });
      return res.json() as Promise<{ roteirizacao: Roteirizacao }>;
    },
    onSuccess: (d) => {
      qc.invalidateQueries({ queryKey: ["roteirizacoes"] });
      toast.success("Roteirização criada!");
      onCreated(d.roteirizacao.id);
      onClose();
    },
    onError: () => toast.error("Erro ao criar roteirização"),
  });

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
      <div className="bg-white dark:bg-gray-800 rounded-xl shadow-xl w-full max-w-md p-6 mx-4">
        <div className="flex justify-between items-center mb-4">
          <h3 className="text-lg font-bold text-gray-900 dark:text-white">Nova Roteirização</h3>
          <button onClick={onClose}><X size={20} /></button>
        </div>
        <div className="space-y-3">
          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Nome / Descrição *</label>
            <input className="input-base w-full" value={nome} onChange={e => setNome(e.target.value)} placeholder="Ex: Entregas Zona Sul - Segunda" />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Data</label>
            <input className="input-base w-full" type="date" value={data} onChange={e => setData(e.target.value)} />
          </div>
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <button className="btn-secondary" onClick={onClose}>Cancelar</button>
          <button className="btn-primary" onClick={() => create.mutate()} disabled={!nome || create.isPending}>
            {create.isPending ? "Criando..." : "Criar"}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Painel: Editor de Roteirização ──────────────────────────────────────────
function RoteirizacaoEditor({ rotId, onBack }: { rotId: number; onBack: () => void }) {
  const qc = useQueryClient();
  const [activeTab, setActiveTab] = useState<"paradas" | "mapa" | "importar">("paradas");
  const [selectedRotaId, setSelectedRotaId] = useState<number | null>(null);
  const [novaRotaVeiculoId, setNovaRotaVeiculoId] = useState<string>("");
  const [showAddParada, setShowAddParada] = useState(false);
  const [origemEndereco, setOrigemEndereco] = useState("");
  const [paradaForm, setParadaForm] = useState<Partial<Parada>>({});
  const [importMode, setImportMode] = useState<"nfe" | "csv" | "manual">("nfe");
  const [otimizando, setOtimizando] = useState(false);
  const [geoProgresso, setGeoProgresso] = useState<{ geocoded: number; total: number } | null>(null);
  const [linksModal, setLinksModal] = useState<string[] | null>(null);
  const [nfesExcluidas, setNfesExcluidas] = useState<Set<number>>(new Set());
  const [nfesBuscando, setNfesBuscando] = useState(false);
  const mapRef = useRef<any>(null);
  const pollingRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ["roteirizacao", rotId],
    queryFn: async () => {
      const res = await fetch(`/api/roteirizacao/${rotId}`);
      return res.json() as Promise<{ roteirizacao: Roteirizacao; rotas: Rota[]; paradas: Parada[] }>;
    },
    refetchInterval: 5000,
    throwOnError: false,
  });

  const { data: veiculosData } = useQuery({
    queryKey: ["veiculos"],
    queryFn: async () => {
      const res = await fetch("/api/roteirizacao/veiculos");
      return res.json() as Promise<{ veiculos: Veiculo[] }>;
    },
  });

  const { data: nfesData, refetch: refetchNfes, isFetching: nfesFetching, isError: nfesErro } = useQuery({
    queryKey: ["nfes-hoje"],
    queryFn: async () => {
      try {
        // Tenta buscar via endpoint dedicado de hoje
        const res = await fetch("/api/nfes/hoje");
        if (res.ok) {
          const json = await res.json();
          return json as { nfes: any[]; aviso?: string };
        }
        // Fallback: busca todas as NFs e filtra por data hoje no cliente
        const res2 = await fetch("/api/nfes");
        if (!res2.ok) throw new Error(`Erro ${res2.status} ao buscar NF-es`);
        const json2 = await res2.json();
        const todasNfes: any[] = json2?.nfes ?? [];
        // Filtro: NF-es de hoje (por dataEmissao ou createdAt)
        const hoje = new Date();
        hoje.setHours(0, 0, 0, 0);
        const hojeMs = hoje.getTime();
        const nfesHoje = todasNfes.filter((n: any) => {
          // createdAt pode vir como Date ISO string, número (seg ou ms) 
          const raw = n.createdAt ?? n.dataEmissao;
          if (!raw) return false;
          let ts: number;
          if (typeof raw === "string") ts = new Date(raw).getTime();
          else if (typeof raw === "number") {
            // Se < 1e12 é segundos, senão ms
            ts = raw < 1e12 ? raw * 1000 : raw;
          } else ts = 0;
          return ts >= hojeMs;
        });
        return { nfes: nfesHoje, aviso: nfesHoje.length < todasNfes.length ? `Exibindo ${nfesHoje.length} NF-e(s) importadas hoje de ${todasNfes.length} total` : undefined };
      } catch (err: any) {
        throw new Error(err?.message ?? "Erro ao buscar NF-es");
      }
    },
    enabled: false, // só busca quando usuário clicar
    retry: 0,
    throwOnError: false,
  });

  const veiculos = veiculosData?.veiculos ?? [];
  const roteirizacao = data?.roteirizacao;
  const rotas = data?.rotas ?? [];
  const paradas = data?.paradas ?? [];
  const selectedRota = rotas.find(r => r.id === selectedRotaId) ?? rotas[0];
  const paradasDaRota = paradas.filter(p => p.rotaId === selectedRota?.id);

  // Criar rota
  const criarRota = useMutation({
    mutationFn: async () => {
      const veiculo = veiculos.find(v => v.id === Number(novaRotaVeiculoId));
      const cor = CORES[rotas.length % CORES.length];
      await fetch(`/api/roteirizacao/${rotId}/rotas`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ veiculoId: Number(novaRotaVeiculoId) || null, nomeVeiculo: veiculo?.nome, cor }),
      });
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["roteirizacao", rotId] }); toast.success("Rota criada!"); },
  });

  // Excluir rota
  const excluirRota = useMutation({
    mutationFn: async (rotaId: number) => {
      await fetch(`/api/roteirizacao/rotas/${rotaId}`, { method: "DELETE" });
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["roteirizacao", rotId] }); setSelectedRotaId(null); },
  });

  // Adicionar parada manual
  const addParada = useMutation({
    mutationFn: async () => {
      if (!selectedRota) return;
      const enderecoCompleto = [
        paradaForm.logradouro, paradaForm.numero, paradaForm.bairro, paradaForm.cidade, paradaForm.uf, paradaForm.cep
      ].filter(Boolean).join(", ");
      await fetch(`/api/roteirizacao/${rotId}/paradas`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...paradaForm, rotaId: selectedRota.id, enderecoCompleto }),
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["roteirizacao", rotId] });
      setParadaForm({});
      setShowAddParada(false);
      toast.success("Parada adicionada!");
    },
  });

  // Excluir parada
  const excluirParada = useMutation({
    mutationFn: async (id: number) => {
      await fetch(`/api/roteirizacao/paradas/${id}`, { method: "DELETE" });
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["roteirizacao", rotId] }),
  });

  // Importar NF-es
  const importarNfe = useMutation({
    mutationFn: async (nfe: any) => {
      if (!selectedRota) { toast.error("Selecione uma rota primeiro"); return; }
      const endereco = [nfe.destinatarioEndereco, nfe.destinatarioMunicipio, nfe.destinatarioUf, nfe.destinatarioCep].filter(Boolean).join(", ");
      await fetch(`/api/roteirizacao/${rotId}/paradas`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rotaId: selectedRota.id,
          nfeId: nfe.id,
          nfeNumero: nfe.numero,
          nome: nfe.destinatarioNome,
          cnpjCpf: nfe.destinatarioCnpj,
          logradouro: nfe.destinatarioEndereco,
          cidade: nfe.destinatarioMunicipio,
          uf: nfe.destinatarioUf,
          cep: nfe.destinatarioCep,
          enderecoCompleto: endereco,
        }),
      });
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["roteirizacao", rotId] }); toast.success("NF-e importada!"); },
  });

  // Otimizar
  const otimizar = async () => {
    if (otimizando) return;
    setOtimizando(true);
    setActiveTab("mapa");

    // Limpa polling anterior se existir
    if (pollingRef.current) clearInterval(pollingRef.current);

    try {
      // Dispara otimização assíncrona — retorna imediatamente
      const res = await fetch(`/api/roteirizacao/${rotId}/otimizar`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ origemEndereco }),
      });
      if (!res.ok) throw new Error("Falha ao iniciar otimização");

      const initData = await res.json() as { status: string; geocoded: number; total: number };
      setGeoProgresso({ geocoded: initData.geocoded, total: initData.total });

      toast.info(`Geocodificando ${initData.total} paradas em background...`);

      // Polling do status a cada 2.5s
      pollingRef.current = setInterval(async () => {
        try {
          const statusRes = await fetch(`/api/roteirizacao/${rotId}/status-otimizacao`);
          const statusData = await statusRes.json() as { status: string; geocoded: number; total: number; error?: string };

          setGeoProgresso({ geocoded: statusData.geocoded, total: statusData.total });
          // Atualiza mapa em tempo real
          qc.invalidateQueries({ queryKey: ["roteirizacao", rotId] });

          if (statusData.status === "done") {
            clearInterval(pollingRef.current!);
            pollingRef.current = null;
            setOtimizando(false);
            setGeoProgresso(null);
            await qc.invalidateQueries({ queryKey: ["roteirizacao", rotId] });
            toast.success(`Roteirização concluída! ${statusData.geocoded}/${statusData.total} paradas geocodificadas e exibidas no mapa.`);
          } else if (statusData.status === "error") {
            clearInterval(pollingRef.current!);
            pollingRef.current = null;
            setOtimizando(false);
            setGeoProgresso(null);
            toast.error(`Erro na geocodificação: ${statusData.error ?? "erro desconhecido"}`);
          }
        } catch {
          // Ignora erros de polling transientes
        }
      }, 2500);

    } catch (err: any) {
      toast.error("Erro ao iniciar otimização de rotas");
      setOtimizando(false);
      setGeoProgresso(null);
    }
  };

  // Copy to clipboard
  const copyLinks = (links: string[]) => {
    navigator.clipboard.writeText(links.join("\n")).then(() => toast.success("Links copiados!"));
  };

  // WhatsApp share
  const shareWhatsApp = (links: string[], nomeRota: string, motorista?: string) => {
    const msg = `🗺️ *Roteiro de Entregas - ${roteirizacao?.nome}*\n📦 Rota: ${nomeRota}\n${motorista ? `🚛 Motorista: ${motorista}\n` : ""}\n${links.map((l, i) => `Trecho ${i + 1}: ${l}`).join("\n")}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, "_blank");
  };

  if (isLoading) return <div className="flex items-center justify-center h-64"><div className="animate-spin w-8 h-8 border-4 border-orange-500 border-t-transparent rounded-full" /></div>;

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center gap-3 flex-wrap">
        <button onClick={onBack} className="flex items-center gap-1 text-sm text-gray-500 hover:text-orange-600 dark:text-gray-400 dark:hover:text-orange-400">
          <ArrowRight size={16} className="rotate-180" /> Voltar
        </button>
        <div className="flex-1">
          <h2 className="text-xl font-bold text-gray-900 dark:text-white">{roteirizacao?.nome}</h2>
          <div className="flex items-center gap-2 mt-0.5">
            <span className="text-sm text-gray-500 dark:text-gray-400">{roteirizacao?.data}</span>
            {roteirizacao && statusBadge(roteirizacao.status)}
            <span className="text-sm text-gray-500">{rotas.length} rotas · {paradas.length} paradas</span>
          </div>
        </div>
        <button
          onClick={otimizar}
          disabled={otimizando || paradas.length === 0}
          className="btn-primary flex items-center gap-2"
        >
          {otimizando ? <><div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" /> Otimizando...</>
            : <><ArrowsCounterClockwise size={18} /> Otimizar Rotas</>}
        </button>
      </div>

      {/* Origem */}
      <div className="bg-white dark:bg-gray-800 rounded-xl p-3 border border-gray-200 dark:border-gray-700 flex gap-2 items-center">
        <MapPin size={18} className="text-green-600 flex-shrink-0" weight="fill" />
        <input
          className="flex-1 bg-transparent text-sm text-gray-700 dark:text-gray-300 outline-none"
          placeholder="Endereço de origem / ponto de partida (ex: Av. Paulista, 1000, São Paulo - SP)"
          value={origemEndereco}
          onChange={e => setOrigemEndereco(e.target.value)}
        />
      </div>

      {/* Rotas */}
      <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700">
        <div className="p-3 border-b border-gray-200 dark:border-gray-700 flex items-center gap-2 flex-wrap">
          <span className="font-semibold text-gray-800 dark:text-white text-sm">Rotas / Veículos</span>
          <div className="flex-1 flex gap-2 items-center">
            <select className="input-base text-sm flex-1 max-w-[200px]" value={novaRotaVeiculoId} onChange={e => setNovaRotaVeiculoId(e.target.value)}>
              <option value="">Sem veículo</option>
              {veiculos.map(v => <option key={v.id} value={v.id}>{v.nome} {v.placa ? `(${v.placa})` : ""}</option>)}
            </select>
            <button className="btn-secondary text-sm flex items-center gap-1" onClick={() => criarRota.mutate()}>
              <Plus size={14} /> Adicionar Rota
            </button>
          </div>
        </div>
        {rotas.length === 0 ? (
          <div className="p-6 text-center text-gray-500 dark:text-gray-400 text-sm">Adicione pelo menos uma rota para começar</div>
        ) : (
          <div className="divide-y divide-gray-100 dark:divide-gray-700">
            {rotas.map(rota => {
              const veiculo = veiculos.find(v => v.id === rota.veiculoId);
              const links = rota.linkGoogleMaps ? rota.linkGoogleMaps.split("\n").filter(Boolean) : [];
              return (
                <div
                  key={rota.id}
                  className={`p-3 cursor-pointer transition-colors ${selectedRota?.id === rota.id ? "bg-orange-50 dark:bg-orange-900/20" : "hover:bg-gray-50 dark:hover:bg-gray-700/50"}`}
                  onClick={() => setSelectedRotaId(rota.id)}
                >
                  <div className="flex items-center gap-2">
                    <div className="w-3 h-3 rounded-full flex-shrink-0" style={{ background: rota.cor ?? "#E87722" }} />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-medium text-gray-900 dark:text-white text-sm">{rota.nomeVeiculo ?? "Rota sem veículo"}</span>
                        {veiculo?.cnhCategoria && ["C", "D", "E"].includes(veiculo.cnhCategoria) && (
                          <span className="flex items-center gap-1 text-xs text-yellow-700 bg-yellow-100 dark:bg-yellow-900/50 dark:text-yellow-300 px-1.5 py-0.5 rounded">
                            <Warning size={12} /> Toxicológico
                          </span>
                        )}
                        <span className="text-xs text-gray-500 dark:text-gray-400">
                          {rota.totalParadas ?? 0} paradas · {rota.totalPeso?.toFixed(1) ?? 0}kg
                          {rota.distanciaEstimadaKm ? ` · ${rota.distanciaEstimadaKm}km` : ""}
                          {rota.tempoEstimadoMin ? ` · ${fmtMin(rota.tempoEstimadoMin)}` : ""}
                        </span>
                        {(rota.horasExtras ?? 0) > 0 && (
                          <span className="text-xs text-red-600 dark:text-red-400 flex items-center gap-1">
                            <Clock size={12} /> +{rota.horasExtras?.toFixed(1)}h extra (CLT 50%)
                          </span>
                        )}
                      </div>
                      {veiculo?.motorista && <div className="text-xs text-gray-400 dark:text-gray-500">Motorista: {veiculo.motorista}</div>}
                    </div>
                    <div className="flex items-center gap-1">
                      {links.length > 0 && (
                        <button
                          className="p-1.5 rounded-lg text-blue-600 hover:bg-blue-100 dark:hover:bg-blue-900/30"
                          title="Ver links Google Maps"
                          onClick={e => { e.stopPropagation(); setLinksModal(links); }}
                        >
                          <LinkSimple size={16} />
                        </button>
                      )}
                      {links.length > 0 && (
                        <button
                          className="p-1.5 rounded-lg text-green-600 hover:bg-green-100 dark:hover:bg-green-900/30"
                          title="Compartilhar WhatsApp"
                          onClick={e => { e.stopPropagation(); shareWhatsApp(links, rota.nomeVeiculo ?? "Rota", veiculo?.motorista); }}
                        >
                          <WhatsappLogo size={16} />
                        </button>
                      )}
                      <button
                        className="p-1.5 rounded-lg text-red-600 hover:bg-red-100 dark:hover:bg-red-900/30"
                        title="Excluir rota"
                        onClick={e => { e.stopPropagation(); excluirRota.mutate(rota.id); }}
                      >
                        <Trash size={16} />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Tabs */}
      <div className="flex gap-1 border-b border-gray-200 dark:border-gray-700">
        {([["paradas", <List size={16} />, "Paradas"], ["mapa", <MapTrifold size={16} />, "Mapa"], ["importar", <FileArrowUp size={16} />, "Importar"]] as const).map(([t, icon, label]) => (
          <button
            key={t}
            className={`px-4 py-2 text-sm font-medium flex items-center gap-1.5 border-b-2 transition-colors ${activeTab === t ? "border-orange-500 text-orange-600 dark:text-orange-400" : "border-transparent text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200"}`}
            onClick={() => setActiveTab(t as any)}
          >
            {icon} {label}
          </button>
        ))}
      </div>

      {/* Tab: Paradas */}
      {activeTab === "paradas" && (
        <div className="space-y-3">
          {selectedRota ? (
            <>
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium text-gray-700 dark:text-gray-300">
                  Paradas da rota: <span style={{ color: selectedRota.cor ?? "#E87722" }}>{selectedRota.nomeVeiculo ?? "Sem veículo"}</span>
                </span>
                <button className="btn-secondary text-sm flex items-center gap-1" onClick={() => setShowAddParada(true)}>
                  <Plus size={14} /> Adicionar Manual
                </button>
              </div>
              {paradasDaRota.length === 0 ? (
                <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 p-8 text-center text-gray-500 dark:text-gray-400 text-sm">
                  Nenhuma parada nesta rota. Importe NF-es ou adicione manualmente.
                </div>
              ) : (
                <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 divide-y divide-gray-100 dark:divide-gray-700">
                  {paradasDaRota.sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0)).map((p, i) => (
                    <div key={p.id} className="p-3 flex items-start gap-3">
                      <div className="w-6 h-6 rounded-full bg-orange-100 dark:bg-orange-900/50 text-orange-700 dark:text-orange-300 text-xs font-bold flex items-center justify-center flex-shrink-0 mt-0.5">
                        {p.ordem ?? i + 1}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="font-medium text-gray-900 dark:text-white text-sm">{p.nome ?? "Sem nome"}</div>
                        <div className="text-xs text-gray-500 dark:text-gray-400">{p.enderecoCompleto}</div>
                        <div className="flex items-center gap-3 mt-1 text-xs text-gray-400">
                          {p.peso ? <span>📦 {p.peso}kg</span> : null}
                          {p.nfeNumero ? <span>NF: {p.nfeNumero}</span> : null}
                          {p.geocodificado ? <span className="text-green-600">📍 Geocodificado</span> : <span className="text-gray-400">⚪ Aguardando geo</span>}
                          {p.janelaInicio && <span>🕐 {p.janelaInicio} - {p.janelaFim}</span>}
                        </div>
                        {p.observacao && <div className="text-xs text-blue-600 dark:text-blue-400 mt-1 truncate">📋 {p.observacao}</div>}
                      </div>
                      <button className="p-1 text-red-500 hover:text-red-700" onClick={() => excluirParada.mutate(p.id!)}>
                        <Trash size={14} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </>
          ) : (
            <div className="text-center text-gray-500 dark:text-gray-400 text-sm py-8">Selecione ou crie uma rota primeiro</div>
          )}

          {/* Adicionar Parada Manual */}
          {showAddParada && selectedRota && (
            <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 p-4">
              <h4 className="font-medium text-gray-900 dark:text-white text-sm mb-3">Nova Parada Manual</h4>
              <div className="grid grid-cols-2 gap-2">
                <div className="col-span-2">
                  <input className="input-base w-full text-sm" placeholder="Nome do destinatário" value={paradaForm.nome ?? ""} onChange={e => setParadaForm(f => ({ ...f, nome: e.target.value }))} />
                </div>
                <input className="input-base text-sm" placeholder="Logradouro" value={paradaForm.logradouro ?? ""} onChange={e => setParadaForm(f => ({ ...f, logradouro: e.target.value }))} />
                <input className="input-base text-sm" placeholder="Número" value={paradaForm.numero ?? ""} onChange={e => setParadaForm(f => ({ ...f, numero: e.target.value }))} />
                <input className="input-base text-sm" placeholder="Bairro" value={paradaForm.bairro ?? ""} onChange={e => setParadaForm(f => ({ ...f, bairro: e.target.value }))} />
                <input className="input-base text-sm" placeholder="Cidade" value={paradaForm.cidade ?? ""} onChange={e => setParadaForm(f => ({ ...f, cidade: e.target.value }))} />
                <input className="input-base text-sm" placeholder="UF" value={paradaForm.uf ?? ""} onChange={e => setParadaForm(f => ({ ...f, uf: e.target.value }))} />
                <input className="input-base text-sm" placeholder="CEP" value={paradaForm.cep ?? ""} onChange={e => setParadaForm(f => ({ ...f, cep: e.target.value }))} />
                <input className="input-base text-sm" type="number" placeholder="Peso (kg)" value={paradaForm.peso ?? ""} onChange={e => setParadaForm(f => ({ ...f, peso: Number(e.target.value) }))} />
                <input className="input-base text-sm" placeholder="NF número" value={paradaForm.nfeNumero ?? ""} onChange={e => setParadaForm(f => ({ ...f, nfeNumero: e.target.value }))} />
                <input className="input-base text-sm" type="time" placeholder="Janela início" value={paradaForm.janelaInicio ?? ""} onChange={e => setParadaForm(f => ({ ...f, janelaInicio: e.target.value }))} />
                <input className="input-base text-sm" type="time" placeholder="Janela fim" value={paradaForm.janelaFim ?? ""} onChange={e => setParadaForm(f => ({ ...f, janelaFim: e.target.value }))} />
                <div className="col-span-2">
                  <input className="input-base w-full text-sm" placeholder="Observação" value={paradaForm.observacao ?? ""} onChange={e => setParadaForm(f => ({ ...f, observacao: e.target.value }))} />
                </div>
              </div>
              <div className="mt-3 flex gap-2 justify-end">
                <button className="btn-secondary text-sm" onClick={() => { setShowAddParada(false); setParadaForm({}); }}>Cancelar</button>
                <button className="btn-primary text-sm" onClick={() => addParada.mutate()} disabled={addParada.isPending}>
                  {addParada.isPending ? "Adicionando..." : "Adicionar"}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Tab: Mapa — sempre montado para não destruir o Leaflet ao trocar de aba */}
      <div style={{ display: activeTab === "mapa" ? "block" : "none" }}>
        <MapView rotas={rotas} paradas={paradas} veiculos={veiculos} onOtimizar={otimizar} otimizando={otimizando} geoProgresso={geoProgresso} />
      </div>

      {/* Tab: Importar */}
      {activeTab === "importar" && (
        <div className="space-y-4">
          <div className="flex gap-2 flex-wrap">
            {(["nfe", "manual"] as const).map(m => (
              <button key={m} onClick={() => setImportMode(m)}
                className={`px-3 py-1.5 rounded-lg text-sm font-medium ${importMode === m ? "bg-orange-100 text-orange-700 dark:bg-orange-900/50 dark:text-orange-300" : "bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-400"}`}>
                {m === "nfe" ? "NF-es de Hoje" : "Importar CSV/Excel"}
              </button>
            ))}
          </div>

          {/* ── Aba: NF-es de Hoje ── */}
          {importMode === "nfe" && (
            <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700">
              <div className="p-3 border-b border-gray-200 dark:border-gray-700 flex items-center gap-2 flex-wrap">
                <span className="font-medium text-sm text-gray-800 dark:text-white flex-1">NF-es carregadas hoje</span>
                {!selectedRota && <span className="text-xs text-red-500">⚠ Selecione uma rota antes de importar</span>}
                <button
                  className="btn-primary text-xs flex items-center gap-1.5 flex-shrink-0"
                  onClick={async () => {
                    setNfesExcluidas(new Set());
                    await refetchNfes();
                  }}
                  disabled={nfesFetching}
                >
                  {nfesFetching
                    ? <><div className="animate-spin w-3 h-3 border-2 border-white border-t-transparent rounded-full" /> Buscando...</>
                    : <><ArrowsCounterClockwise size={13} /> Buscar NF-es de Hoje</>
                  }
                </button>
              </div>

              {/* Estado inicial - ainda não buscou */}
              {!nfesData && !nfesFetching && (
                <div className="p-10 text-center">
                  <Package size={40} className="text-gray-300 dark:text-gray-600 mx-auto mb-3" />
                  <p className="text-gray-500 text-sm">Clique em <strong>"Buscar NF-es de Hoje"</strong> para carregar as notas fiscais importadas no dia.</p>
                </div>
              )}

              {/* Carregando */}
              {nfesFetching && (
                <div className="p-8 text-center">
                  <div className="animate-spin w-7 h-7 border-2 border-orange-500 border-t-transparent rounded-full mx-auto mb-2" />
                  <p className="text-xs text-gray-400">Buscando NF-es...</p>
                </div>
              )}

              {/* Erro */}
              {nfesErro && !nfesFetching && (
                <div className="p-6 text-center space-y-3">
                  <Warning size={36} className="text-red-400 mx-auto" />
                  <p className="text-sm text-red-600 dark:text-red-400 font-medium">Erro ao buscar NF-es</p>
                  <p className="text-xs text-gray-500">Verifique a conexão e tente novamente.</p>
                  <button className="btn-secondary text-xs flex items-center gap-1.5 mx-auto" onClick={() => refetchNfes()}>
                    <ArrowsCounterClockwise size={13} /> Tentar Novamente
                  </button>
                </div>
              )}

              {/* Aviso de fallback */}
              {nfesData?.aviso && !nfesFetching && (
                <div className="px-3 py-2 bg-amber-50 dark:bg-amber-900/20 border-b border-amber-200 dark:border-amber-800 flex items-start gap-2">
                  <Warning size={14} className="text-amber-500 flex-shrink-0 mt-0.5" />
                  <p className="text-xs text-amber-700 dark:text-amber-300">{nfesData.aviso}</p>
                </div>
              )}

              {/* Sem resultados */}
              {nfesData && !nfesFetching && !nfesErro && nfesData.nfes.length === 0 && (
                <div className="p-8 text-center text-gray-500 text-sm">Nenhuma NF-e carregada hoje em nenhum depositante</div>
              )}

              {/* Lista de NF-es */}
              {nfesData && !nfesFetching && !nfesErro && nfesData.nfes.length > 0 && (() => {
                const nfesVisiveis = nfesData.nfes.filter(n => !nfesExcluidas.has(n.id));
                const nfesRemovidas = nfesData.nfes.length - nfesVisiveis.length;
                return (
                  <>
                    {/* Cabeçalho da lista */}
                    <div className="px-3 py-2 bg-gray-50 dark:bg-gray-700/50 flex items-center gap-2 text-xs text-gray-500">
                      <span className="flex-1">{nfesVisiveis.length} NF-e(s) disponíveis para roteirização{nfesRemovidas > 0 ? ` · ${nfesRemovidas} removida(s)` : ""}</span>
                      {nfesExcluidas.size > 0 && (
                        <button className="text-orange-500 hover:underline" onClick={() => setNfesExcluidas(new Set())}>
                          Restaurar removidas
                        </button>
                      )}
                    </div>
                    <div className="divide-y divide-gray-100 dark:divide-gray-700 max-h-80 overflow-y-auto">
                      {nfesVisiveis.length === 0 ? (
                        <div className="p-6 text-center text-gray-400 text-sm">Todas as NF-es foram removidas da lista</div>
                      ) : (
                        nfesVisiveis.map(nfe => {
                          const jaImportada = paradas.some(p => p.nfeId === nfe.id);
                          return (
                            <div key={nfe.id} className="p-3 flex items-start gap-3 hover:bg-gray-50 dark:hover:bg-gray-700/30 transition-colors">
                              <div className="flex-1 min-w-0">
                                <div className="font-medium text-gray-900 dark:text-white text-sm truncate">{nfe.destinatarioNome ?? "Sem destinatário"}</div>
                                <div className="text-xs text-gray-500 truncate">{nfe.destinatarioEndereco}{nfe.destinatarioMunicipio ? ` — ${nfe.destinatarioMunicipio}/${nfe.destinatarioUf}` : ""}</div>
                                <div className="text-xs text-gray-400 mt-0.5">
                                  NF: {nfe.numero ?? "—"} · {nfe.destinatarioCnpj ? `CNPJ: ${nfe.destinatarioCnpj}` : ""}
                                  {nfe.valorTotal ? ` · R$ ${Number(nfe.valorTotal).toFixed(2)}` : ""}
                                </div>
                              </div>
                              <div className="flex items-center gap-1 flex-shrink-0">
                                {jaImportada ? (
                                  <span className="flex items-center gap-1 text-xs text-green-600 bg-green-100 dark:bg-green-900/30 dark:text-green-400 px-2 py-1 rounded-full">
                                    <Check size={12} /> Adicionada
                                  </span>
                                ) : (
                                  <button
                                    className="btn-secondary text-xs flex items-center gap-1"
                                    onClick={() => importarNfe.mutate(nfe)}
                                    disabled={!selectedRota || importarNfe.isPending}
                                    title="Adicionar à rota"
                                  >
                                    <Plus size={12} /> Adicionar
                                  </button>
                                )}
                                {/* Botão remover da lista (não exclui a NF, só oculta desta seleção) */}
                                <button
                                  className="p-1 rounded text-gray-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors"
                                  title="Remover desta lista (não apaga a NF-e)"
                                  onClick={() => setNfesExcluidas(prev => new Set([...prev, nfe.id]))}
                                >
                                  <X size={14} />
                                </button>
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                    {/* Rodapé com botão importar todos */}
                    {nfesVisiveis.filter(n => !paradas.some(p => p.nfeId === n.id)).length > 0 && selectedRota && (
                      <div className="p-3 border-t border-gray-200 dark:border-gray-700">
                        <button
                          className="btn-primary w-full text-sm flex items-center justify-center gap-2"
                          disabled={importarNfe.isPending}
                          onClick={async () => {
                            const pendentes = nfesVisiveis.filter(n => !paradas.some(p => p.nfeId === n.id));
                            for (const nfe of pendentes) {
                              await importarNfe.mutateAsync(nfe);
                            }
                            toast.success(`${pendentes.length} NF-e(s) adicionadas à rota!`);
                          }}
                        >
                          <Plus size={14} />
                          Adicionar Todas ({nfesVisiveis.filter(n => !paradas.some(p => p.nfeId === n.id)).length} NF-es) à Rota
                        </button>
                      </div>
                    )}
                  </>
                );
              })()}
            </div>
          )}

          {/* ── Aba: Importar CSV/Excel ── */}
          {importMode === "manual" && (
            <CsvImporter rotId={rotId} selectedRota={selectedRota} onImported={() => qc.invalidateQueries({ queryKey: ["roteirizacao", rotId] })} />
          )}
        </div>
      )}

      {/* Modal: Links Google Maps */}
      {linksModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
          <div className="bg-white dark:bg-gray-800 rounded-xl shadow-xl w-full max-w-lg p-6 mx-4">
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-lg font-bold text-gray-900 dark:text-white">Links Google Maps</h3>
              <button onClick={() => setLinksModal(null)}><X size={20} /></button>
            </div>
            <div className="space-y-2">
              {linksModal.map((link, i) => (
                <div key={i} className="flex items-center gap-2">
                  <div className="flex-1 text-xs text-blue-600 dark:text-blue-400 truncate">{link}</div>
                  <a href={link} target="_blank" rel="noreferrer" className="btn-secondary text-xs flex items-center gap-1">
                    <NavigationArrow size={12} /> Abrir
                  </a>
                </div>
              ))}
            </div>
            <div className="mt-4 flex gap-2">
              <button className="btn-secondary flex-1 flex items-center justify-center gap-2" onClick={() => copyLinks(linksModal)}>
                <Clipboard size={16} /> Copiar Todos
              </button>
              <button className="btn-primary flex-1 flex items-center justify-center gap-2" onClick={() => { setLinksModal(null); }}>
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Mapa com Leaflet ─────────────────────────────────────────────────────────
function MapView({ rotas, paradas, veiculos, onOtimizar, otimizando, geoProgresso }: {
  rotas: Rota[];
  paradas: Parada[];
  veiculos: Veiculo[];
  onOtimizar?: () => void;
  otimizando?: boolean;
  geoProgresso?: { geocoded: number; total: number } | null;
}) {
  const mapContainer = useRef<HTMLDivElement>(null);
  const mapInstance = useRef<any>(null);
  const [leafletReady, setLeafletReady] = useState(false);

  useEffect(() => {
    let L: any;
    async function initMap() {
      // Dynamic import to avoid SSR issues
      const leafletModule = await import("leaflet");
      L = leafletModule.default;
      await import("leaflet/dist/leaflet.css");

      // Fix default marker icons
      delete (L.Icon.Default.prototype as any)._getIconUrl;
      L.Icon.Default.mergeOptions({
        iconRetinaUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png",
        iconUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png",
        shadowUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png",
      });

      if (!mapContainer.current || mapInstance.current) return;

      const map = L.map(mapContainer.current).setView([-23.5505, -46.6333], 11);
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: "© OpenStreetMap contributors",
      }).addTo(map);
      mapInstance.current = map;
      setLeafletReady(true);
    }
    initMap();
    return () => {
      if (mapInstance.current) {
        mapInstance.current.remove();
        mapInstance.current = null;
      }
    };
  }, []);

  // Add markers/polylines when data changes
  useEffect(() => {
    if (!leafletReady || !mapInstance.current) return;
    (async () => {
      const L = (await import("leaflet")).default;
      const map = mapInstance.current;

      // Clear existing layers (except tile layer)
      map.eachLayer((layer: any) => {
        if (!(layer instanceof L.TileLayer)) map.removeLayer(layer);
      });

      const geocodedParadas = paradas.filter(p => p.lat && p.lng);
      if (geocodedParadas.length === 0) return;

      const bounds: [number, number][] = [];

      for (const rota of rotas) {
        const rotaParadas = geocodedParadas
          .filter(p => p.rotaId === rota.id)
          .sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0));

        const cor = rota.cor ?? "#E87722";

        if (rotaParadas.length > 1) {
          const latlngs = rotaParadas.map(p => [p.lat!, p.lng!] as [number, number]);
          L.polyline(latlngs, { color: cor, weight: 3, opacity: 0.8 }).addTo(map);
        }

        rotaParadas.forEach((p, i) => {
          bounds.push([p.lat!, p.lng!]);
          const icon = L.divIcon({
            html: `<div style="background:${cor};color:white;border-radius:50%;width:24px;height:24px;display:flex;align-items:center;justify-content:center;font-weight:bold;font-size:11px;border:2px solid white;box-shadow:0 1px 3px rgba(0,0,0,0.3)">${p.ordem ?? i + 1}</div>`,
            className: "",
            iconSize: [24, 24],
            iconAnchor: [12, 12],
          });
          L.marker([p.lat!, p.lng!], { icon })
            .addTo(map)
            .bindPopup(`<b>${p.nome ?? "Parada"}</b><br>${p.enderecoCompleto ?? ""}<br>${p.peso ? `📦 ${p.peso}kg` : ""}`);
        });
      }

      if (bounds.length > 0) {
        map.fitBounds(bounds, { padding: [30, 30] });
      }
    })();
  }, [leafletReady, paradas, rotas]);

  const geocodedCount = paradas.filter(p => p.lat && p.lng).length;
  const totalParadas = paradas.length;
  const allGeocodified = totalParadas > 0 && geocodedCount === totalParadas;
  const noneGeocodified = geocodedCount === 0;

  return (
    <div className="space-y-2">
      {/* Banner de status de geocodificação */}
      {totalParadas === 0 ? (
        <div className="bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-3 text-sm text-gray-500 dark:text-gray-400 flex items-center gap-2">
          <MapTrifold size={16} />
          Nenhuma parada adicionada ainda. Importe NF-es ou adicione paradas para visualizar no mapa.
        </div>
      ) : allGeocodified ? (
        <div className="bg-green-50 dark:bg-green-900/30 border border-green-300 rounded-lg p-3 text-sm text-green-800 dark:text-green-300 flex items-center gap-2">
          <CheckCircle size={16} weight="fill" />
          <span className="flex-1">Todas as {totalParadas} paradas geocodificadas e exibidas no mapa.</span>
          {onOtimizar && (
            <button
              onClick={onOtimizar}
              disabled={otimizando}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-green-600 hover:bg-green-700 text-white rounded-lg text-xs font-semibold transition-colors disabled:opacity-60"
            >
              {otimizando
                ? <><div className="w-3 h-3 border-2 border-white border-t-transparent rounded-full animate-spin" /> {geoProgresso ? `Geocodificando... ${geoProgresso.geocoded}/${geoProgresso.total}` : "Iniciando..."}</>
                : <><ArrowsCounterClockwise size={13} /> Re-otimizar Rotas</>}
            </button>
          )}
        </div>
      ) : (
        <div className="bg-yellow-50 dark:bg-yellow-900/30 border border-yellow-300 rounded-lg p-3 text-sm text-yellow-800 dark:text-yellow-300 flex items-center gap-2 flex-wrap">
          <Warning size={16} className="flex-shrink-0" />
          <span className="flex-1">
            {noneGeocodified
              ? `${totalParadas} paradas aguardando geocodificação. Clique em "Otimizar Rotas" para geocodificar e exibir no mapa.`
              : `${geocodedCount}/${totalParadas} paradas geocodificadas. ${totalParadas - geocodedCount} ainda aguardam — clique em "Otimizar Rotas" para completar.`}
          </span>
          {onOtimizar && (
            <button
              onClick={onOtimizar}
              disabled={otimizando}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-orange-500 hover:bg-orange-600 text-white rounded-lg text-xs font-semibold transition-colors disabled:opacity-60 flex-shrink-0"
            >
              {otimizando
                ? <><div className="w-3 h-3 border-2 border-white border-t-transparent rounded-full animate-spin" /> {geoProgresso ? `Geocodificando... ${geoProgresso.geocoded}/${geoProgresso.total}` : "Iniciando..."}</>
                : <><ArrowsCounterClockwise size={13} /> Otimizar Rotas</>}
            </button>
          )}
        </div>
      )}

      {/* Legenda das rotas */}
      {rotas.length > 0 && geocodedCount > 0 && (
        <div className="flex gap-2 flex-wrap">
          {rotas.map(rota => {
            const count = paradas.filter(p => p.rotaId === rota.id && p.lat && p.lng).length;
            if (count === 0) return null;
            return (
              <div key={rota.id} className="flex items-center gap-1.5 text-xs bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg px-2 py-1">
                <div className="w-3 h-3 rounded-full flex-shrink-0" style={{ backgroundColor: rota.cor ?? "#E87722" }} />
                <span className="text-gray-700 dark:text-gray-300 font-medium">{rota.nome}</span>
                <span className="text-gray-400">·</span>
                <span className="text-gray-500">{count} paradas</span>
              </div>
            );
          })}
        </div>
      )}

      <div ref={mapContainer} className="w-full rounded-xl border border-gray-200 dark:border-gray-700 overflow-hidden" style={{ height: "500px" }} />
    </div>
  );
}

// ─── CSV/Excel Importer ───────────────────────────────────────────────────────
// ─── Definição dos campos do modelo ──────────────────────────────────────────
// cor: "azul"    = obrigatório (célula azul no Excel — linha rejeitada se vazia)
//      "amarelo" = opcional, sem impacto na roteirização
//      "verde"   = opcional MAS respeitado pelo algoritmo de roteirização quando preenchido
const MODELO_CAMPOS: { campo: string; label: string; exemplo: string; obrigatorio: boolean; cor: "azul" | "amarelo" | "verde"; dica: string }[] = [
  // ── TRANSPORTADOR (amarelo — opcional) ──────────────────────────────────────
  { campo: "transportador",      label: "TRANSPORTADOR",                        exemplo: "Transportadora XYZ",           obrigatorio: false, cor: "amarelo", dica: "Nome ou código do transportador responsável" },
  // ── IDENTIFICAÇÃO / ENDEREÇO (azul = obrigatório) ───────────────────────────
  { campo: "nome",               label: "Nome do Cliente",                      exemplo: "Distribuidora Exemplo Ltda",   obrigatorio: true,  cor: "azul",    dica: "Nome completo do cliente ou empresa" },
  { campo: "logradouro",         label: "Rua",                                  exemplo: "Rua das Flores",               obrigatorio: true,  cor: "azul",    dica: "Nome da rua, avenida ou estrada" },
  { campo: "bairro",             label: "Bairro",                               exemplo: "Centro",                       obrigatorio: true,  cor: "azul",    dica: "Bairro do endereço" },
  { campo: "numero",             label: "Número",                               exemplo: "123",                          obrigatorio: true,  cor: "azul",    dica: "Número do endereço (ou S/N)" },
  // ── COMPLEMENTO (verde — opcional mas pode ser usado) ───────────────────────
  { campo: "complemento",        label: "Complemento",                          exemplo: "Ap 21 / Galpão B",             obrigatorio: false, cor: "verde",   dica: "Complemento do endereço (ap, bloco, galpão etc.)" },
  // ── MUNICÍPIO / ESTADO (azul = obrigatório) ──────────────────────────────────
  { campo: "cidade",             label: "Município",                            exemplo: "São Paulo",                    obrigatorio: true,  cor: "azul",    dica: "Cidade de destino da entrega" },
  // ── ESTADO, CEP, PAÍS, NF, PEDIDO (amarelo — opcional) ──────────────────────
  { campo: "uf",                 label: "Estado",                               exemplo: "SP",                           obrigatorio: false, cor: "amarelo", dica: "Sigla do estado com 2 letras (ex: SP, RJ, MG)" },
  { campo: "cep",                label: "CEP",                                  exemplo: "01310-000",                    obrigatorio: false, cor: "amarelo", dica: "CEP com ou sem traço" },
  { campo: "pais",               label: "País",                                 exemplo: "Brasil",                       obrigatorio: false, cor: "amarelo", dica: "País de destino" },
  { campo: "nfe_numero",         label: "Número NF",                            exemplo: "NFe-2469",                     obrigatorio: false, cor: "amarelo", dica: "Número da nota fiscal vinculada a esta parada" },
  { campo: "numero_pedido",      label: "Número Pedido",                        exemplo: "PED-0001",                     obrigatorio: false, cor: "amarelo", dica: "Número do pedido do cliente" },
  // ── VERDE = opcional MAS respeitado pela roteirização ───────────────────────
  { campo: "peso_kg",            label: "Peso (kg)",                            exemplo: "250",                          obrigatorio: false, cor: "verde",   dica: "Peso total da entrega em kg" },
  { campo: "volume_m3",          label: "Volume (m³)",                          exemplo: "1.5",                          obrigatorio: false, cor: "verde",   dica: "Volume da carga em metros cúbicos" },
  { campo: "valor_rs",           label: "Valor (R$)",                           exemplo: "1500.00",                      obrigatorio: false, cor: "verde",   dica: "Valor total da entrega em reais" },
  { campo: "tempo_atendimento",  label: "Tempo de atendimento no cliente (min)",exemplo: "15",                           obrigatorio: false, cor: "verde",   dica: "Tempo estimado de permanência no cliente em minutos" },
  { campo: "janela_inicio",      label: "Início do intervalo permitido",        exemplo: "08:00",                        obrigatorio: false, cor: "verde",   dica: "Horário mínimo para início da entrega (HH:MM)" },
  { campo: "janela_fim",         label: "Fim do intervalo permitido",           exemplo: "12:00",                        obrigatorio: false, cor: "verde",   dica: "Horário limite da janela de entrega (HH:MM)" },
  { campo: "janela2_inicio",     label: "Início do intervalo permitido 2",      exemplo: "14:00",                        obrigatorio: false, cor: "verde",   dica: "Segunda janela de atendimento — início (HH:MM)" },
  { campo: "janela2_fim",        label: "Fim do intervalo permitido 2",         exemplo: "18:00",                        obrigatorio: false, cor: "verde",   dica: "Segunda janela de atendimento — fim (HH:MM)" },
  { campo: "janela3_inicio",     label: "Início do intervalo permitido 3",      exemplo: "19:00",                        obrigatorio: false, cor: "verde",   dica: "Terceira janela de atendimento — início (HH:MM)" },
  { campo: "janela3_fim",        label: "Fim do intervalo permitido 3",         exemplo: "21:00",                        obrigatorio: false, cor: "verde",   dica: "Terceira janela de atendimento — fim (HH:MM)" },
  { campo: "veiculos_proibidos", label: "Veículos Proibidos",                   exemplo: "Caminhão Bitrem",              obrigatorio: false, cor: "verde",   dica: "Tipos de veículo NÃO permitidos para esta entrega" },
  { campo: "veiculos_permitidos",label: "Veículos Permitidos",                  exemplo: "Moto / Van",                   obrigatorio: false, cor: "verde",   dica: "Tipos de veículo permitidos para esta entrega" },
  { campo: "caracteristicas",    label: "Características",                      exemplo: "Frágil / Refrigerado",         obrigatorio: false, cor: "verde",   dica: "Características especiais da carga" },
  // ── E-MAIL (amarelo) ─────────────────────────────────────────────────────────
  { campo: "email",              label: "E-mail",                               exemplo: "contato@cliente.com.br",       obrigatorio: false, cor: "amarelo", dica: "E-mail de contato do cliente para notificações" },
  // ── DEPOSITANTE (azul = obrigatório) ────────────────────────────────────────
  { campo: "depositante",        label: "Depositante",                          exemplo: "Empresa ABC Ltda",             obrigatorio: true,  cor: "azul",    dica: "CNPJ/nome do depositante responsável pela carga" },
  // ── OBSERVAÇÕES E INFORMAÇÕES ADICIONAIS (amarelo) ───────────────────────────
  { campo: "observacao",         label: "Observações",                          exemplo: "Entregar até 12h — portaria B",obrigatorio: false, cor: "amarelo", dica: "Instrução especial para o motorista" },
  { campo: "info_adicional1",    label: "Informação Adicional 1",               exemplo: "Referência: Mercado do Bairro",obrigatorio: false, cor: "amarelo", dica: "Campo livre para informação adicional" },
  { campo: "info_adicional2",    label: "Informação Adicional 2",               exemplo: "Contato: (11) 99999-9999",     obrigatorio: false, cor: "amarelo", dica: "Campo livre para segunda informação adicional" },
  // ── COORDENADAS / REGIÃO (amarelo — melhoram geocodificação) ────────────────
  { campo: "latitude",           label: "Latitude",                             exemplo: "-23.5505",                     obrigatorio: false, cor: "amarelo", dica: "Latitude geográfica do ponto de entrega" },
  { campo: "longitude",          label: "Longitude",                            exemplo: "-46.6333",                     obrigatorio: false, cor: "amarelo", dica: "Longitude geográfica do ponto de entrega" },
  { campo: "regiao",             label: "Região",                               exemplo: "Zona Sul",                     obrigatorio: false, cor: "amarelo", dica: "Região ou setor de entrega para agrupamento" },
];

// Paleta de cores Excel por categoria de campo
const COR_FILL: Record<"azul" | "amarelo" | "verde", { fgColor: { rgb: string } }> = {
  azul:    { fgColor: { rgb: "4472C4" } }, // azul = obrigatório
  amarelo: { fgColor: { rgb: "FFD966" } }, // amarelo = opcional sem impacto
  verde:   { fgColor: { rgb: "70AD47" } }, // verde = opcional mas respeitado
};

async function exportarModeloPlanilha() {
  const XLSX = (await import("xlsx")).default ?? (await import("xlsx"));

  const wb = XLSX.utils.book_new();

  // ── Aba 1: Legenda de cores ──────────────────────────────────────────────────
  const legendaData: any[][] = [
    ["MODELO DE IMPORTAÇÃO — ROTEIRIZAÇÃO NT-TEF"],
    [""],
    ["LEGENDA DE CORES DOS CABEÇALHOS:"],
    ["🔵 AZUL",    "Campo OBRIGATÓRIO — linha será rejeitada se vazio"],
    ["🟡 AMARELO", "Campo OPCIONAL — sem impacto direto na roteirização"],
    ["🟢 VERDE",   "Campo OPCIONAL — quando preenchido É RESPEITADO pelo algoritmo de roteirização"],
    [""],
    ["CAMPOS DO MODELO:"],
    ["Campo Técnico", "Label", "Obrigatório?", "Cor", "Dica de Preenchimento"],
    ...MODELO_CAMPOS.map(f => [
      f.campo,
      f.label,
      f.obrigatorio ? "✔ SIM" : "Não",
      f.cor === "azul" ? "🔵 Obrigatório" : f.cor === "verde" ? "🟢 Respeitado" : "🟡 Opcional",
      f.dica,
    ]),
    [""],
    ["▶ COMO USAR:"],
    ["1. Use a aba 'Planilha para Preencher' — cada linha é uma entrega"],
    ["2. Cabeçalhos coloridos indicam obrigatoriedade (veja legenda acima)"],
    ["3. Salve como CSV ou XLSX e importe no sistema pelo botão Importar"],
  ];
  const wsLegenda = XLSX.utils.aoa_to_sheet(legendaData);
  wsLegenda["!cols"] = [{ wch: 24 }, { wch: 36 }, { wch: 14 }, { wch: 18 }, { wch: 60 }];

  // ── Aba 2: Planilha horizontal com cores nos cabeçalhos ──────────────────────
  const horizontalData: any[][] = [
    MODELO_CAMPOS.map(f => f.label),        // linha 1: labels (cabeçalho colorido)
    MODELO_CAMPOS.map(f => f.campo),        // linha 2: campos técnicos (referência)
    MODELO_CAMPOS.map(f => f.exemplo),      // linha 3: exemplo
    ...Array.from({ length: 20 }, () => MODELO_CAMPOS.map(() => "")), // 20 linhas para preenchimento
  ];
  const wsHorizontal = XLSX.utils.aoa_to_sheet(horizontalData);
  wsHorizontal["!cols"] = MODELO_CAMPOS.map(f =>
    ({ wch: Math.max(f.label.length + 2, f.exemplo.length + 2, 16) })
  );

  // Aplica cor nos cabeçalhos da linha 1 (índice 0 = row 0)
  MODELO_CAMPOS.forEach((f, colIdx) => {
    const cellAddr = XLSX.utils.encode_cell({ r: 0, c: colIdx });
    if (!wsHorizontal[cellAddr]) return;
    wsHorizontal[cellAddr].s = {
      fill: COR_FILL[f.cor],
      font: { bold: true, color: { rgb: f.cor === "azul" ? "FFFFFF" : "000000" } },
      alignment: { wrapText: true, horizontal: "center", vertical: "center" },
      border: {
        top:    { style: "thin", color: { rgb: "808080" } },
        bottom: { style: "thin", color: { rgb: "808080" } },
        left:   { style: "thin", color: { rgb: "808080" } },
        right:  { style: "thin", color: { rgb: "808080" } },
      },
    };
  });

  // Congela a linha de cabeçalho
  wsHorizontal["!freeze"] = { xSplit: 0, ySplit: 1 };

  XLSX.utils.book_append_sheet(wb, wsLegenda,    "Legenda e Campos");
  XLSX.utils.book_append_sheet(wb, wsHorizontal, "Planilha para Preencher");

  XLSX.writeFile(wb, "modelo_roteirizacao_nt-tef.xlsx");
}

// ─── Mapeador de linha → parada (aceita AMBOS os formatos) ───────────────────
// Formato A: colunas são cabeçalhos (horizontal padrão)
// Formato B: coluna A = campo, coluna D = valor (vertical por campo)
function mapearLinhaParada(r: any): Record<string, string> {
  // Detecta formato vertical: se a linha tem chave "Campo" ou "campo" com valor parecido com um campo conhecido
  const camposConhecidos = new Set(MODELO_CAMPOS.map(f => f.campo));
  const primeiraChave = Object.keys(r)[0] ?? "";
  const primeiroValor = String(r[primeiraChave] ?? "").trim();
  const isVertical = camposConhecidos.has(primeiroValor);

  if (isVertical) {
    // Formato vertical: campo=colA, valor=colD (ou 4ª coluna)
    const chaves = Object.keys(r);
    const campo = primeiroValor;
    const valor = String(r[chaves[3]] ?? r[chaves[1]] ?? "").trim(); // coluna D ou B
    return { [campo]: valor };
  }

  // Formato horizontal: mapeamento direto por cabeçalho
  // Suporta tanto campo técnico (ex: "nome") quanto label do modelo (ex: "Nome do Cliente")
  const g = (keys: string[]) => {
    for (const k of keys) {
      const v = r[k];
      if (v !== undefined && v !== null && String(v).trim() !== "") return String(v).trim();
    }
    return "";
  };
  return {
    transportador:      g(["transportador",      "TRANSPORTADOR"]),
    nome:               g(["nome",               "Nome do Cliente",       "Destinatário", "destinatario", "Nome"]),
    logradouro:         g(["logradouro",          "Rua",                   "Logradouro"]),
    bairro:             g(["bairro",              "Bairro"]),
    numero:             g(["numero",              "Número",                "Numero"]),
    complemento:        g(["complemento",         "Complemento"]),
    cidade:             g(["cidade",              "Município",             "Municipio",    "Cidade"]),
    uf:                 g(["uf",                  "Estado",                "UF"]),
    cep:                g(["cep",                 "CEP"]),
    pais:               g(["pais",                "País",                  "Pais"]),
    nfe_numero:         g(["nfe_numero",          "Número NF",             "nfe",          "NFe"]),
    numero_pedido:      g(["numero_pedido",       "Número Pedido",         "Pedido"]),
    peso_kg:            g(["peso_kg",             "Peso (kg)",             "Peso",         "peso"]) || "0",
    volume_m3:          g(["volume_m3",           "Volume (m³)",           "Volume"]),
    valor_rs:           g(["valor_rs",            "Valor (R$)",            "Valor"]),
    tempo_atendimento:  g(["tempo_atendimento",   "Tempo de atendimento no cliente (min)", "Tempo atendimento"]),
    janela_inicio:      g(["janela_inicio",       "Início do intervalo permitido",         "Janela Início"]),
    janela_fim:         g(["janela_fim",          "Fim do intervalo permitido",            "Janela Fim"]),
    janela2_inicio:     g(["janela2_inicio",      "Início do intervalo permitido 2"]),
    janela2_fim:        g(["janela2_fim",         "Fim do intervalo permitido 2"]),
    janela3_inicio:     g(["janela3_inicio",      "Início do intervalo permitido 3"]),
    janela3_fim:        g(["janela3_fim",         "Fim do intervalo permitido 3"]),
    veiculos_proibidos: g(["veiculos_proibidos",  "Veículos Proibidos"]),
    veiculos_permitidos:g(["veiculos_permitidos", "Veículos Permitidos"]),
    caracteristicas:    g(["caracteristicas",     "Características",       "Caracteristicas"]),
    email:              g(["email",               "E-mail",                "Email"]),
    depositante:        g(["depositante",         "Depositante"]),
    observacao:         g(["observacao",          "Observações",           "Observação",   "obs", "Observacao"]),
    info_adicional1:    g(["info_adicional1",     "Informação Adicional 1","Informacao Adicional 1"]),
    info_adicional2:    g(["info_adicional2",     "Informação Adicional 2","Informacao Adicional 2"]),
    latitude:           g(["latitude",            "Latitude"]),
    longitude:          g(["longitude",           "Longitude"]),
    regiao:             g(["regiao",              "Região",                "Regiao"]),
    // backwards compat
    cnpj_cpf:           g(["cnpj_cpf",            "cnpj",                  "CNPJ"]),
    prioridade:         g(["prioridade",           "Prioridade"]),
  };
}

// ─── Lê arquivo (CSV ou XLSX) e retorna array de objetos ─────────────────────
async function lerArquivo(f: File): Promise<any[]> {
  const ext = f.name.split(".").pop()?.toLowerCase();

  if (ext === "csv") {
    const text = await f.text();
    const Papa = (await import("papaparse")).default;
    const result = Papa.parse(text, { header: true, skipEmptyLines: true });
    return result.data as any[];
  }

  if (ext === "xlsx" || ext === "xls") {
    const XLSX = (await import("xlsx")).default ?? (await import("xlsx"));
    const buf  = await f.arrayBuffer();
    const wb   = XLSX.read(buf, { type: "array" });
    // Prefere aba "Planilha para Preencher", senão pega a primeira
    const sheetName = wb.SheetNames.includes("Planilha para Preencher")
      ? "Planilha para Preencher"
      : wb.SheetNames[0];
    const ws = wb.Sheets[sheetName];
    return XLSX.utils.sheet_to_json(ws, { defval: "" }) as any[];
  }

  return [];
}

// ─── Converte linhas brutas → array de paradas (detecta formato vertical) ─────
function linhasParaParadas(rows: any[], rotaId: number): any[] {
  if (rows.length === 0) return [];

  const camposConhecidos = new Set(MODELO_CAMPOS.map(f => f.campo));
  const primeiraChave    = Object.keys(rows[0] ?? {})[0] ?? "";
  const primeiroValor    = String(rows[0]?.[primeiraChave] ?? "").trim();

  // ── Formato VERTICAL: coluna A = "campo", coluna D (ou B) = valor ──────────
  // Detectado quando a 1ª célula da 1ª linha contém um nome de campo conhecido
  // ou quando há cabeçalho "Campo" / "campo"
  const isVertical = camposConhecidos.has(primeiroValor)
    || primeiroValor.toLowerCase() === "campo"
    || primeiroValor === "MODELO DE IMPORTAÇÃO — ROTEIRIZAÇÃO NT-TEF";

  if (isVertical) {
    // Agrupa todos os campos num único objeto-parada
    const paradaObj: any = {};
    for (const row of rows) {
      const chaves = Object.keys(row);
      const campo  = String(row[chaves[0]] ?? "").trim();
      if (!camposConhecidos.has(campo)) continue;
      // Valor está na coluna D (índice 3) se existir, senão índice 1
      const valor  = String(row[chaves[3]] ?? row[chaves[1]] ?? "").trim();
      if (valor && valor !== campo) paradaObj[campo] = valor;
    }
    // Só gera parada se tiver pelo menos nome ou cidade
    if (!paradaObj.nome && !paradaObj.cidade) return [];
    return [montarParada(paradaObj, rotaId)];
  }

  // ── Formato HORIZONTAL: cada linha = uma entrega ────────────────────────────
  // Pula linhas de cabeçalho/referência do modelo (label ou campo técnico)
  const labelsConhecidos = new Set([
    ...MODELO_CAMPOS.map(f => f.label),
    ...MODELO_CAMPOS.map(f => f.campo),
    "Label Amigável", "Campo Técnico", "campo",
    "MODELO DE IMPORTAÇÃO — ROTEIRIZAÇÃO NT-TEF",
    "Legenda e Campos", "Planilha para Preencher",
  ]);
  const isHeaderRow = (r: any) => {
    const v = String(r[Object.keys(r)[0]] ?? "").trim();
    return labelsConhecidos.has(v) || v === "";
  };

  return rows
    .filter(r => !isHeaderRow(r))
    .map(r => mapearLinhaParada(r))
    .filter(r => r.nome || r.cidade || r.logradouro) // ignora linhas completamente vazias
    .map(r => montarParada(r, rotaId));
}

function montarParada(r: Record<string, string>, rotaId: number) {
  const partes = [r.logradouro, r.numero, r.complemento, r.bairro, r.cidade, r.uf, r.cep].filter(Boolean);
  return {
    rotaId,
    // identificação
    nome:               r.nome               || "",
    cnpjCpf:            r.cnpj_cpf           || r.depositante || "",
    depositante:        r.depositante        || "",
    transportador:      r.transportador      || "",
    email:              r.email              || "",
    // endereço
    logradouro:         r.logradouro         || "",
    numero:             r.numero             || "",
    complemento:        r.complemento        || "",
    bairro:             r.bairro             || "",
    cidade:             r.cidade             || "",
    uf:                 r.uf                 || "",
    cep:                r.cep                || "",
    pais:               r.pais               || "Brasil",
    enderecoCompleto:   partes.join(", "),
    latitude:           parseFloat(r.latitude  || "0") || 0,
    longitude:          parseFloat(r.longitude || "0") || 0,
    regiao:             r.regiao             || "",
    // carga (campos verdes — respeitados pelo algoritmo)
    peso:               parseFloat(r.peso_kg          || "0") || 0,
    volume:             parseFloat(r.volume_m3         || "0") || 0,
    valor:              parseFloat(r.valor_rs          || "0") || 0,
    tempoAtendimento:   parseInt(r.tempo_atendimento   || "0") || 0,
    // janelas de entrega
    janelaInicio:       r.janela_inicio   || "",
    janelaFim:          r.janela_fim      || "",
    janela2Inicio:      r.janela2_inicio  || "",
    janela2Fim:         r.janela2_fim     || "",
    janela3Inicio:      r.janela3_inicio  || "",
    janela3Fim:         r.janela3_fim     || "",
    // restrições de veículo
    veiculosProibidos:  r.veiculos_proibidos  || "",
    veiculosPermitidos: r.veiculos_permitidos || "",
    caracteristicas:    r.caracteristicas     || "",
    // documentos
    nfeNumero:          r.nfe_numero     || "",
    numeroPedido:       r.numero_pedido  || "",
    // extras
    observacao:         r.observacao     || "",
    infoAdicional1:     r.info_adicional1 || "",
    infoAdicional2:     r.info_adicional2 || "",
    prioridade:         parseInt(r.prioridade || "0") || 0,
  };
}

function CsvImporter({ rotId, selectedRota, onImported }: { rotId: number; selectedRota?: Rota; onImported: () => void }) {
  const [file, setFile]       = useState<File | null>(null);
  const [preview, setPreview] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [formatoDetectado, setFormatoDetectado] = useState<"vertical" | "horizontal" | null>(null);

  const handleFile = async (f: File) => {
    setFile(f);
    try {
      const rows = await lerArquivo(f);
      // Detecta formato para mostrar na UI
      const camposConhecidos = new Set(MODELO_CAMPOS.map(x => x.campo));
      const primeiraChave    = Object.keys(rows[0] ?? {})[0] ?? "";
      const primeiroValor    = String(rows[0]?.[primeiraChave] ?? "").trim();
      const vertical = camposConhecidos.has(primeiroValor)
        || primeiroValor.toLowerCase() === "campo";
      setFormatoDetectado(vertical ? "vertical" : "horizontal");
      // Preview: mostra as primeiras 4 linhas brutas
      setPreview(rows.slice(0, 4));
    } catch {
      setPreview([]);
      setFormatoDetectado(null);
    }
  };

  const importar = async () => {
    if (!file || !selectedRota) return;
    setLoading(true);
    try {
      const rows    = await lerArquivo(file);
      const paradas = linhasParaParadas(rows, selectedRota.id);
      if (paradas.length === 0) { toast.error("Nenhuma parada válida encontrada no arquivo"); setLoading(false); return; }
      await fetch(`/api/roteirizacao/${rotId}/paradas`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(paradas),
      });
      toast.success(`${paradas.length} parada(s) importada(s) com sucesso!`);
      onImported();
      setFile(null);
      setPreview([]);
      setFormatoDetectado(null);
    } catch (e: any) {
      toast.error("Erro ao importar: " + (e?.message ?? "tente novamente"));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 p-4 space-y-3">
      {/* Header com botão exportar modelo */}
      <div className="flex items-center gap-2 flex-wrap">
        <div className="flex-1">
          <p className="text-sm font-medium text-gray-800 dark:text-white">Importar CSV / Excel</p>
          <p className="text-xs text-gray-500 mt-0.5">
            Aceita o modelo exportado <code className="bg-gray-100 dark:bg-gray-700 px-1 rounded">.xlsx</code> ou qualquer CSV/Excel com as colunas padrão
            {formatoDetectado && (
              <span className={`ml-2 px-1.5 py-0.5 rounded text-xs font-semibold ${formatoDetectado === "vertical" ? "bg-blue-100 text-blue-700 dark:bg-blue-900 dark:text-blue-300" : "bg-green-100 text-green-700 dark:bg-green-900 dark:text-green-300"}`}>
                Formato: {formatoDetectado}
              </span>
            )}
          </p>
        </div>
        <button
          className="btn-secondary text-xs flex items-center gap-1.5 flex-shrink-0 whitespace-nowrap"
          onClick={exportarModeloPlanilha}
          title="Baixar planilha modelo (.csv) com cabeçalho padrão"
        >
          <Download size={13} />
          Exportar Planilha Modelo
        </button>
      </div>

      {!selectedRota && (
        <div className="flex items-center gap-2 p-2 bg-amber-50 dark:bg-amber-900/20 rounded-lg border border-amber-200 dark:border-amber-800">
          <Warning size={16} className="text-amber-500 flex-shrink-0" />
          <span className="text-xs text-amber-700 dark:text-amber-300">Selecione uma rota antes de importar</span>
        </div>
      )}

      <label className="flex flex-col items-center justify-center w-full h-28 border-2 border-dashed border-gray-300 dark:border-gray-600 rounded-xl cursor-pointer hover:border-orange-400 transition-colors">
        <Upload size={24} className="text-gray-400 mb-1" />
        <span className="text-sm text-gray-500 dark:text-gray-400">{file ? file.name : "Arraste ou clique para selecionar CSV / Excel"}</span>
        <span className="text-xs text-gray-400 mt-0.5">Aceita: .csv, .xlsx, .xls</span>
        <input type="file" accept=".csv,.xlsx,.xls" className="hidden" onChange={e => e.target.files?.[0] && handleFile(e.target.files[0])} />
      </label>

      {preview.length > 0 && (
        <div className="space-y-1">
          <p className="text-xs text-gray-500 font-medium">Prévia ({preview.length} linhas detectadas):</p>
          <div className="overflow-x-auto rounded-lg border border-gray-200 dark:border-gray-700">
            {formatoDetectado === "vertical" ? (
              <table className="text-xs w-full">
                <thead>
                  <tr className="bg-gray-50 dark:bg-gray-700">
                    <th className="text-left p-1.5 font-medium text-gray-600 dark:text-gray-300 w-1/3">Campo</th>
                    <th className="text-left p-1.5 font-medium text-gray-600 dark:text-gray-300">Valor</th>
                  </tr>
                </thead>
                <tbody>
                  {preview.slice(0, 8).map((r: any, i) => {
                    const vals = Object.values(r);
                    return (
                      <tr key={i} className="border-t border-gray-100 dark:border-gray-700">
                        <td className="p-1.5 text-gray-500 dark:text-gray-400 font-mono">{String(vals[0] ?? "")}</td>
                        <td className="p-1.5 text-gray-700 dark:text-gray-300 truncate max-w-[200px]">{String(vals[vals.length - 1] ?? "")}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            ) : (
              <table className="text-xs w-full">
                <thead>
                  <tr className="bg-gray-50 dark:bg-gray-700">
                    {Object.keys(preview[0]).slice(0, 6).map(k => <th key={k} className="text-left p-1.5 font-medium text-gray-600 dark:text-gray-300 whitespace-nowrap">{k}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {preview.map((r, i) => (
                    <tr key={i} className="border-t border-gray-100 dark:border-gray-700">
                      {Object.values(r).slice(0, 6).map((v: any, j) => <td key={j} className="p-1.5 truncate max-w-[100px] text-gray-700 dark:text-gray-300">{v}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {file && (
        <button className="btn-primary w-full flex items-center justify-center gap-2" onClick={importar} disabled={loading || !selectedRota}>
          {loading
            ? <><div className="animate-spin w-4 h-4 border-2 border-white border-t-transparent rounded-full" /> Importando...</>
            : <><FileArrowUp size={16} /> Importar {preview.length > 0 ? `(${preview.length}+ paradas)` : "Arquivo"}</>
          }
        </button>
      )}
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────
// ─── Error Boundary ───────────────────────────────────────────────────────────
class RoteirizacaoErrorBoundary extends Component<{ children: ReactNode }, { hasError: boolean; error: string }> {
  constructor(props: any) {
    super(props);
    this.state = { hasError: false, error: "" };
  }
  static getDerivedStateFromError(error: any) {
    return { hasError: true, error: String(error?.message ?? error) };
  }
  componentDidCatch(error: any, info: any) {
    console.error("[RoteirizacaoErrorBoundary]", error, info);
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="p-8 text-center space-y-4">
          <Warning size={48} className="text-red-400 mx-auto" />
          <p className="text-red-600 dark:text-red-400 font-semibold">Erro ao carregar Roteirização</p>
          <p className="text-xs text-gray-500 max-w-sm mx-auto">{this.state.error}</p>
          <button className="btn-primary" onClick={() => this.setState({ hasError: false, error: "" })}>
            Tentar novamente
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

// ─── Modal: Exportar NF-es Separadas para Planilha de Roteirização ───────────
function ExportarRoteirizacaoModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const hoje = new Date().toISOString().slice(0, 10);
  const [dataSel, setDataSel] = useState(hoje);
  const [loading, setLoading] = useState(false);
  const [resultado, setResultado] = useState<{ ok: boolean; message?: string; total?: number } | null>(null);

  const exportar = async () => {
    setLoading(true);
    setResultado(null);
    try {
      const res = await fetch(`/api/roteirizacao/exportar-roteirizacao?data=${dataSel}`);
      if (res.ok) {
        const totalNfes = res.headers.get("X-Total-Nfes") ?? "?";
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `roteirizacao_${dataSel.replace(/-/g, "")}.xlsx`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        setResultado({ ok: true, total: Number(totalNfes), message: `Planilha gerada com ${totalNfes} NF-e(s) separada(s)!` });
      } else {
        const json = await res.json() as { message?: string };
        setResultado({ ok: false, message: json.message ?? "Erro ao gerar planilha" });
      }
    } catch (err: any) {
      setResultado({ ok: false, message: err?.message ?? "Erro de conexão" });
    } finally {
      setLoading(false);
    }
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
      <div className="bg-white dark:bg-gray-800 rounded-xl shadow-xl w-full max-w-lg p-6 mx-4">
        {/* Header */}
        <div className="flex justify-between items-center mb-5">
          <div className="flex items-center gap-2">
            <div className="w-9 h-9 rounded-xl bg-green-100 dark:bg-green-900/50 flex items-center justify-center">
              <Download size={20} className="text-green-600 dark:text-green-400" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-gray-900 dark:text-white">Exportar para Roteirização</h3>
              <p className="text-xs text-gray-500 dark:text-gray-400">NF-es importadas com separação registrada</p>
            </div>
          </div>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200">
            <X size={20} />
          </button>
        </div>

        {/* Data */}
        <div className="mb-5">
          <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5">
            Data de importação das NF-es
          </label>
          <input
            type="date"
            className="input-base w-full"
            value={dataSel}
            onChange={e => { setDataSel(e.target.value); setResultado(null); }}
          />
          <p className="text-xs text-gray-400 dark:text-gray-500 mt-1.5">
            Serão exportadas todas as NF-es importadas nesta data que possuem separação vinculada, independente do depositante.
          </p>
        </div>

        {/* Colunas info */}
        <div className="mb-5 p-3 bg-gray-50 dark:bg-gray-700/50 rounded-lg border border-gray-200 dark:border-gray-600">
          <p className="text-xs font-semibold text-gray-600 dark:text-gray-400 mb-2">Colunas da planilha (32 colunas):</p>
          <p className="text-xs text-gray-500 dark:text-gray-400 leading-relaxed">
            Transportador · Nome do Cliente · Rua · Bairro · Número · Complemento · Município · Estado · CEP · País · Número NF · Número Pedido · Peso (kg) · Volume (m³) · Valor (R$) · Tempo de atendimento · Intervalos permitidos (1/2/3) · Veículos Proibidos/Permitidos · Características · E-mail · Depositante · Observações · Info Adicional 1/2 · Latitude · Longitude · Região
          </p>
        </div>

        {/* Resultado */}
        {resultado && (
          <div className={`mb-4 p-3 rounded-lg flex items-start gap-2 text-sm ${resultado.ok ? "bg-green-50 dark:bg-green-900/30 border border-green-300 text-green-800 dark:text-green-300" : "bg-red-50 dark:bg-red-900/30 border border-red-300 text-red-800 dark:text-red-300"}`}>
            {resultado.ok
              ? <Check size={16} className="flex-shrink-0 mt-0.5" weight="bold" />
              : <Warning size={16} className="flex-shrink-0 mt-0.5" weight="bold" />
            }
            <span>{resultado.message}</span>
          </div>
        )}

        {/* Ações */}
        <div className="flex gap-2 justify-end">
          <button className="btn-secondary" onClick={onClose}>Fechar</button>
          <button
            className="btn-primary flex items-center gap-2"
            onClick={exportar}
            disabled={loading || !dataSel}
          >
            {loading
              ? <><div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" /> Gerando...</>
              : <><Download size={16} /> Exportar Planilha</>
            }
          </button>
        </div>
      </div>
    </div>
  );
}

function RoteirizacaoPageInner() {
  const [view, setView] = useState<"list" | "editor">("list");
  const [editingRotId, setEditingRotId] = useState<number | null>(null);
  const [showNovaRot, setShowNovaRot] = useState(false);
  const [showVeiculoModal, setShowVeiculoModal] = useState(false);
  const [editingVeiculo, setEditingVeiculo] = useState<Veiculo | undefined>();
  const [veiculoTab, setVeiculoTab] = useState(false);
  const [showExportModal, setShowExportModal] = useState(false);
  const qc = useQueryClient();

  const { data: rotsData, isLoading } = useQuery({
    queryKey: ["roteirizacoes"],
    queryFn: async () => {
      const res = await fetch("/api/roteirizacao");
      return res.json() as Promise<{ roteirizacoes: Roteirizacao[] }>;
    },
  });

  const { data: veiculosData } = useQuery({
    queryKey: ["veiculos"],
    queryFn: async () => {
      const res = await fetch("/api/roteirizacao/veiculos");
      return res.json() as Promise<{ veiculos: Veiculo[] }>;
    },
  });

  const excluirRot = useMutation({
    mutationFn: async (id: number) => {
      await fetch(`/api/roteirizacao/${id}`, { method: "DELETE" });
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["roteirizacoes"] }); toast.success("Roteirização excluída"); },
  });

  const excluirVeiculo = useMutation({
    mutationFn: async (id: number) => {
      await fetch(`/api/roteirizacao/veiculos/${id}`, { method: "DELETE" });
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["veiculos"] }); toast.success("Veículo excluído"); },
  });

  if (view === "editor" && editingRotId) {
    return (
      <div className="p-4 max-w-5xl mx-auto">
        <RoteirizacaoEditor rotId={editingRotId} onBack={() => { setView("list"); setEditingRotId(null); }} />
      </div>
    );
  }

  const roteirizacoes = rotsData?.roteirizacoes ?? [];
  const veiculos = veiculosData?.veiculos ?? [];

  return (
    <div className="p-4 max-w-5xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white flex items-center gap-2">
            <NavigationArrow size={28} className="text-orange-500" weight="fill" />
            Roteirização
          </h1>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-0.5">Gerencie rotas de entrega, otimize percursos e compartilhe com motoristas</p>
        </div>
        <div className="flex gap-2 flex-wrap">
          <button className="btn-secondary flex items-center gap-1.5" onClick={() => { setVeiculoTab(!veiculoTab); }}>
            <Truck size={16} /> Veículos
          </button>
          <button
            className="btn-secondary flex items-center gap-1.5 text-green-700 border-green-300 hover:bg-green-50 dark:text-green-400 dark:border-green-700 dark:hover:bg-green-900/20"
            onClick={() => setShowExportModal(true)}
            title="Exportar planilha de roteirização com NF-es separadas"
          >
            <Download size={16} /> Exportar para Roteirização
          </button>
          <button className="btn-primary flex items-center gap-1.5" onClick={() => setShowNovaRot(true)}>
            <Plus size={16} /> Nova Roteirização
          </button>
        </div>
      </div>

      {/* Veículos Panel */}
      {veiculoTab && (
        <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700">
          <div className="p-3 border-b border-gray-200 dark:border-gray-700 flex items-center justify-between">
            <span className="font-semibold text-gray-800 dark:text-white text-sm">Frota de Veículos</span>
            <button className="btn-secondary text-sm flex items-center gap-1" onClick={() => { setEditingVeiculo(undefined); setShowVeiculoModal(true); }}>
              <Plus size={14} /> Novo Veículo
            </button>
          </div>
          {veiculos.length === 0 ? (
            <div className="p-8 text-center text-gray-500 dark:text-gray-400 text-sm">Nenhum veículo cadastrado</div>
          ) : (
            <div className="divide-y divide-gray-100 dark:divide-gray-700">
              {veiculos.map(v => (
                <div key={v.id} className="p-3 flex items-center gap-3">
                  <Truck size={20} className="text-orange-500 flex-shrink-0" />
                  <div className="flex-1 min-w-0">
                    <div className="font-medium text-gray-900 dark:text-white text-sm">{v.nome}</div>
                    <div className="text-xs text-gray-500">{v.placa && `Placa: ${v.placa} · `}CNH {v.cnhCategoria} · {v.motorista ?? "Sem motorista"} · {v.capacidadePeso}kg · {v.jornada}h/dia</div>
                    {["C", "D", "E"].includes(v.cnhCategoria ?? "") && (
                      <span className="text-xs text-yellow-700 bg-yellow-100 dark:bg-yellow-900/30 dark:text-yellow-300 px-1.5 py-0.5 rounded inline-flex items-center gap-1 mt-1">
                        <Warning size={10} /> Toxicológico obrigatório
                      </span>
                    )}
                  </div>
                  <div className="flex gap-1">
                    <button className="p-1 text-blue-500 hover:text-blue-700" onClick={() => { setEditingVeiculo(v); setShowVeiculoModal(true); }}>
                      <Eye size={14} />
                    </button>
                    <button className="p-1 text-red-500 hover:text-red-700" onClick={() => excluirVeiculo.mutate(v.id)}>
                      <Trash size={14} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Roteirizações List */}
      {isLoading ? (
        <div className="flex items-center justify-center h-40"><div className="animate-spin w-8 h-8 border-4 border-orange-500 border-t-transparent rounded-full" /></div>
      ) : roteirizacoes.length === 0 ? (
        <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 p-12 text-center">
          <NavigationArrow size={48} className="text-gray-300 dark:text-gray-600 mx-auto mb-3" />
          <p className="text-gray-500 dark:text-gray-400">Nenhuma roteirização criada ainda</p>
          <button className="btn-primary mt-4 flex items-center gap-2 mx-auto" onClick={() => setShowNovaRot(true)}>
            <Plus size={16} /> Criar primeira roteirização
          </button>
        </div>
      ) : (
        <div className="grid gap-3">
          {roteirizacoes.map(rot => (
            <div key={rot.id} className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 p-4 flex items-start gap-4">
              <div className="w-10 h-10 rounded-xl bg-orange-100 dark:bg-orange-900/50 flex items-center justify-center flex-shrink-0">
                <NavigationArrow size={22} className="text-orange-600 dark:text-orange-400" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-semibold text-gray-900 dark:text-white">{rot.nome}</span>
                  {statusBadge(rot.status)}
                </div>
                <div className="text-sm text-gray-500 dark:text-gray-400 mt-0.5">
                  {rot.data} · {rot.totalParadas ?? 0} paradas · {rot.totalPeso?.toFixed(1) ?? 0}kg
                </div>
              </div>
              <div className="flex gap-2 flex-shrink-0">
                <button
                  className="btn-primary text-sm flex items-center gap-1"
                  onClick={() => { setEditingRotId(rot.id); setView("editor"); }}
                >
                  <ArrowRight size={14} /> Abrir
                </button>
                <button className="btn-secondary text-sm p-2" onClick={() => excluirRot.mutate(rot.id)}>
                  <Trash size={14} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <NovaRoteirizacaoModal open={showNovaRot} onClose={() => setShowNovaRot(false)} onCreated={(id) => { setEditingRotId(id); setView("editor"); }} />
      <VeiculoModal open={showVeiculoModal} onClose={() => setShowVeiculoModal(false)} veiculo={editingVeiculo} onSaved={() => qc.invalidateQueries({ queryKey: ["veiculos"] })} />
      <ExportarRoteirizacaoModal open={showExportModal} onClose={() => setShowExportModal(false)} />
    </div>
  );
}

export function RoteirizacaoPage() {
  return (
    <RoteirizacaoErrorBoundary>
      <RoteirizacaoPageInner />
    </RoteirizacaoErrorBoundary>
  );
}

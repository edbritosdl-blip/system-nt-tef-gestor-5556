import { useState, useRef, useCallback } from "react";
import { useMutation } from "@tanstack/react-query";
import { useLocation } from "wouter";
import {
  FilePlus, CloudArrowUp, CheckCircle, Warning, XCircle,
  Spinner, ArrowLeft, FileText, Storefront, Package,
  CheckSquare, Square, ArrowRight, Info,
} from "@phosphor-icons/react";
import { toast } from "sonner";
import { authClient } from "../lib/auth";

type XmlStatus = "ok" | "aviso" | "erro";

interface XmlPreview {
  idx: number;
  nome: string;
  status: XmlStatus;
  avisos: string[];
  chaveAcesso: string | null;
  numero: string | null;
  serie: string | null;
  dataEmissao: string | null;
  emitenteCnpj: string | null;
  emitenteNome: string | null;
  destinatarioCnpj: string | null;
  destinatarioNome: string | null;
  cfops: string[];
  cfopsValidos: string[];
  totalItens: number;
  valorTotal: number;
  depositanteId: number | null;
  depositanteNome: string | null;
  itens: any[];
}

function formatMoney(v: number) {
  return v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function formatDate(d: string | null) {
  if (!d) return "—";
  try { return new Date(d).toLocaleDateString("pt-BR"); } catch { return d; }
}

function StatusBadge({ status, avisos }: { status: XmlStatus; avisos: string[] }) {
  if (status === "ok") return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-800">
      <CheckCircle size={12} weight="fill" /> OK
    </span>
  );
  if (status === "aviso") return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-yellow-100 text-yellow-800" title={avisos.join("\n")}>
      <Warning size={12} weight="fill" /> Aviso
    </span>
  );
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-red-100 text-red-800" title={avisos.join("\n")}>
      <XCircle size={12} weight="fill" /> Erro
    </span>
  );
}

export function SeparacaoXmlPage() {
  const [, navigate] = useLocation();
  const { data: session } = authClient.useSession();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const dropRef = useRef<HTMLDivElement>(null);

  const [dragging, setDragging] = useState(false);
  const [xmlsCarregados, setXmlsCarregados] = useState<{ nome: string; conteudo: string }[]>([]);
  const [previews, setPreviews] = useState<XmlPreview[]>([]);
  const [selecionados, setSelecionados] = useState<Set<number>>(new Set());
  const [etapa, setEtapa] = useState<"upload" | "preview" | "resultado">("upload");
  const [resultado, setResultado] = useState<{ criadas: any[]; erros: any[] } | null>(null);

  // ── Ler arquivos ──
  const lerArquivos = useCallback((files: FileList | File[]) => {
    const arr = Array.from(files).filter(f => f.name.toLowerCase().endsWith(".xml"));
    if (!arr.length) { toast.error("Selecione arquivos .xml"); return; }

    const novos: { nome: string; conteudo: string }[] = [];
    let lidos = 0;

    arr.forEach(file => {
      const reader = new FileReader();
      reader.onload = e => {
        novos.push({ nome: file.name, conteudo: e.target?.result as string });
        lidos++;
        if (lidos === arr.length) {
          setXmlsCarregados(prev => {
            const existentes = new Set(prev.map(x => x.nome));
            const filtrados = novos.filter(n => !existentes.has(n.nome));
            return [...prev, ...filtrados];
          });
          toast.success(`${arr.length} XML(s) carregado(s)`);
        }
      };
      reader.readAsText(file, "UTF-8");
    });
  }, []);

  const onFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) lerArquivos(e.target.files);
    e.target.value = "";
  };

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    lerArquivos(e.dataTransfer.files);
  };

  const removerXml = (idx: number) => {
    setXmlsCarregados(prev => prev.filter((_, i) => i !== idx));
  };

  // ── Preview mutation ──
  const previewMut = useMutation({
    mutationFn: async () => {
      const res = await fetch("/api/separacoes-xml/preview", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ xmls: xmlsCarregados }),
      });
      if (!res.ok) throw new Error("Erro ao analisar XMLs");
      return res.json() as Promise<{ resultados: XmlPreview[] }>;
    },
    onSuccess: (data) => {
      setPreviews(data.resultados);
      // Selecionar automaticamente os "ok"
      const okIdxs = data.resultados.filter(r => r.status === "ok").map(r => r.idx);
      setSelecionados(new Set(okIdxs));
      setEtapa("preview");
    },
    onError: () => toast.error("Erro ao analisar XMLs"),
  });

  // ── Confirmar mutation ──
  const confirmarMut = useMutation({
    mutationFn: async () => {
      const selecionadosArr = previews
        .filter(p => selecionados.has(p.idx) && p.depositanteId)
        .map(p => {
          const xml = xmlsCarregados.find(x => x.nome === p.nome);
          return {
            nome: p.nome,
            conteudo: xml?.conteudo ?? "",
            depositanteId: p.depositanteId!,
          };
        });

      if (!selecionadosArr.length) throw new Error("Nenhum XML selecionado com depositante vinculado");

      const res = await fetch("/api/separacoes-xml/confirmar", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ xmls: selecionadosArr, userId: session?.user?.id ?? "" }),
      });
      if (!res.ok) throw new Error("Erro ao gerar separações");
      return res.json();
    },
    onSuccess: (data) => {
      setResultado(data);
      setEtapa("resultado");
      toast.success(`${data.criadas.length} separação(ões) gerada(s)!`);
    },
    onError: (e: any) => toast.error(e.message ?? "Erro ao gerar separações"),
  });

  // ── Seleção ──
  const toggleSel = (idx: number) => {
    setSelecionados(prev => {
      const n = new Set(prev);
      if (n.has(idx)) n.delete(idx); else n.add(idx);
      return n;
    });
  };
  const selecionarTodos = () => {
    const elegíveis = previews.filter(p => p.status !== "erro" && p.depositanteId).map(p => p.idx);
    setSelecionados(new Set(elegíveis));
  };
  const desmarcarTodos = () => setSelecionados(new Set());

  const totalSelecionados = selecionados.size;
  const totalSemDepositante = previews.filter(p => selecionados.has(p.idx) && !p.depositanteId).length;

  // ── ETAPA UPLOAD ──
  if (etapa === "upload") return (
    <div className="p-6 max-w-4xl mx-auto space-y-6">
      <div className="flex items-center gap-3">
        <button onClick={() => navigate("/separacao")} className="p-2 rounded-lg hover:bg-gray-100 text-gray-500">
          <ArrowLeft size={20} />
        </button>
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Importar XMLs de NF de Venda</h1>
          <p className="text-sm text-gray-500 mt-0.5">Gere guias de separação a partir de NFs emitidas pelos depositantes</p>
        </div>
      </div>

      {/* Drop Zone */}
      <div
        ref={dropRef}
        onDragOver={e => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        onClick={() => fileInputRef.current?.click()}
        className={`border-2 border-dashed rounded-2xl p-12 text-center cursor-pointer transition-all
          ${dragging ? "border-blue-500 bg-blue-50" : "border-gray-300 hover:border-blue-400 hover:bg-gray-50"}`}
      >
        <input ref={fileInputRef} type="file" accept=".xml" multiple className="hidden" onChange={onFileChange} />
        <CloudArrowUp size={56} className={`mx-auto mb-4 ${dragging ? "text-blue-500" : "text-gray-400"}`} />
        <p className="text-lg font-semibold text-gray-700">Arraste XMLs aqui ou clique para selecionar</p>
        <p className="text-sm text-gray-500 mt-1">Suporta múltiplos arquivos — qualquer quantidade</p>
        <p className="text-xs text-gray-400 mt-2">CFOPs aceitos: 5.101, 5.102, 5.910 (bonificação), 5.911 (brinde), 5.917 (consignação) e outros</p>
      </div>

      {/* Lista carregados */}
      {xmlsCarregados.length > 0 && (
        <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100 bg-gray-50">
            <span className="font-semibold text-gray-700 flex items-center gap-2">
              <FileText size={16} /> {xmlsCarregados.length} arquivo(s) carregado(s)
            </span>
            <button onClick={() => setXmlsCarregados([])} className="text-xs text-red-500 hover:text-red-700">Limpar tudo</button>
          </div>
          <div className="divide-y divide-gray-100 max-h-64 overflow-y-auto">
            {xmlsCarregados.map((xml, i) => (
              <div key={i} className="flex items-center justify-between px-4 py-2.5">
                <span className="text-sm text-gray-700 truncate max-w-xs">{xml.nome}</span>
                <button onClick={() => removerXml(i)} className="text-gray-400 hover:text-red-500 ml-2">
                  <XCircle size={16} />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Info CFOPs */}
      <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 flex gap-3">
        <Info size={20} className="text-blue-500 flex-shrink-0 mt-0.5" />
        <div>
          <p className="text-sm font-semibold text-blue-800">Como funciona</p>
          <ul className="text-xs text-blue-700 mt-1 space-y-0.5 list-disc list-inside">
            <li>O sistema identifica o depositante pelo CNPJ emitente do XML</li>
            <li>Valida CFOPs de venda, bonificação, brinde e consignação</li>
            <li>Gera uma guia de separação individual por NF</li>
            <li>Ao concluir a separação, o estoque do depositante é baixado automaticamente</li>
          </ul>
        </div>
      </div>

      <button
        onClick={() => previewMut.mutate()}
        disabled={xmlsCarregados.length === 0 || previewMut.isPending}
        className="w-full py-3 bg-blue-600 text-white font-semibold rounded-xl hover:bg-blue-700 disabled:opacity-50 flex items-center justify-center gap-2"
      >
        {previewMut.isPending ? <Spinner size={20} className="animate-spin" /> : <FilePlus size={20} />}
        Analisar {xmlsCarregados.length > 0 ? `${xmlsCarregados.length} XML(s)` : "XMLs"}
      </button>
    </div>
  );

  // ── ETAPA PREVIEW ──
  if (etapa === "preview") {
    const oks = previews.filter(p => p.status === "ok").length;
    const avisos = previews.filter(p => p.status === "aviso").length;
    const erros = previews.filter(p => p.status === "erro").length;

    return (
      <div className="p-6 max-w-5xl mx-auto space-y-5">
        <div className="flex items-center gap-3">
          <button onClick={() => setEtapa("upload")} className="p-2 rounded-lg hover:bg-gray-100 text-gray-500">
            <ArrowLeft size={20} />
          </button>
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Análise dos XMLs</h1>
            <p className="text-sm text-gray-500">{previews.length} arquivo(s) analisado(s)</p>
          </div>
          <div className="ml-auto flex gap-2 text-sm">
            <span className="px-2 py-1 bg-green-100 text-green-700 rounded-lg font-medium">{oks} OK</span>
            {avisos > 0 && <span className="px-2 py-1 bg-yellow-100 text-yellow-700 rounded-lg font-medium">{avisos} Aviso</span>}
            {erros > 0 && <span className="px-2 py-1 bg-red-100 text-red-700 rounded-lg font-medium">{erros} Erro</span>}
          </div>
        </div>

        {/* Ações seleção */}
        <div className="flex items-center justify-between bg-gray-50 rounded-xl px-4 py-3 border border-gray-200">
          <div className="flex gap-3">
            <button onClick={selecionarTodos} className="text-sm text-blue-600 hover:text-blue-800 font-medium flex items-center gap-1">
              <CheckSquare size={16} /> Selecionar elegíveis
            </button>
            <button onClick={desmarcarTodos} className="text-sm text-gray-500 hover:text-gray-700 flex items-center gap-1">
              <Square size={16} /> Desmarcar todos
            </button>
          </div>
          <span className="text-sm text-gray-600">
            <strong>{totalSelecionados}</strong> selecionado(s)
            {totalSemDepositante > 0 && (
              <span className="text-yellow-600 ml-2">⚠ {totalSemDepositante} sem depositante</span>
            )}
          </span>
        </div>

        {/* Tabela */}
        <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 text-gray-600 text-xs uppercase tracking-wider">
                <tr>
                  <th className="px-3 py-3 text-left w-8"></th>
                  <th className="px-3 py-3 text-left">Arquivo</th>
                  <th className="px-3 py-3 text-left">NF / Série</th>
                  <th className="px-3 py-3 text-left">Emitente (Depositante)</th>
                  <th className="px-3 py-3 text-left">CFOPs</th>
                  <th className="px-3 py-3 text-right">Itens</th>
                  <th className="px-3 py-3 text-right">Valor</th>
                  <th className="px-3 py-3 text-center">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {previews.map(p => {
                  const sel = selecionados.has(p.idx);
                  const disabled = p.status === "erro";
                  return (
                    <tr
                      key={p.idx}
                      className={`cursor-pointer transition-colors ${sel ? "bg-blue-50" : "hover:bg-gray-50"} ${disabled ? "opacity-50" : ""}`}
                      onClick={() => !disabled && toggleSel(p.idx)}
                    >
                      <td className="px-3 py-3">
                        {disabled ? (
                          <Square size={18} className="text-gray-300" />
                        ) : sel ? (
                          <CheckSquare size={18} className="text-blue-600" weight="fill" />
                        ) : (
                          <Square size={18} className="text-gray-400" />
                        )}
                      </td>
                      <td className="px-3 py-3">
                        <span className="font-mono text-xs text-gray-600 truncate max-w-[160px] block" title={p.nome}>{p.nome}</span>
                      </td>
                      <td className="px-3 py-3">
                        <span className="font-semibold text-gray-900">{p.numero || "?"}</span>
                        <span className="text-gray-400 ml-1">/ {p.serie || "?"}</span>
                        <div className="text-xs text-gray-400">{formatDate(p.dataEmissao)}</div>
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex items-center gap-1.5">
                          {p.depositanteId ? (
                            <Storefront size={14} className="text-green-600 flex-shrink-0" />
                          ) : (
                            <Warning size={14} className="text-yellow-500 flex-shrink-0" />
                          )}
                          <div>
                            <div className="font-medium text-gray-800 text-xs leading-tight">{p.emitenteNome || p.emitenteCnpj}</div>
                            {p.depositanteNome && p.depositanteNome !== p.emitenteNome && (
                              <div className="text-xs text-green-700">→ {p.depositanteNome}</div>
                            )}
                            {!p.depositanteId && (
                              <div className="text-xs text-red-500">Não cadastrado</div>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex flex-wrap gap-1">
                          {p.cfops.map(cf => (
                            <span
                              key={cf}
                              className={`text-xs px-1.5 py-0.5 rounded font-mono ${p.cfopsValidos.includes(cf) ? "bg-green-100 text-green-700" : "bg-gray-100 text-gray-500"}`}
                            >
                              {cf}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="px-3 py-3 text-right">
                        <span className="font-semibold text-gray-800">{p.totalItens}</span>
                      </td>
                      <td className="px-3 py-3 text-right text-gray-700 text-xs">{formatMoney(p.valorTotal)}</td>
                      <td className="px-3 py-3 text-center">
                        <StatusBadge status={p.status} avisos={p.avisos} />
                        {p.avisos.length > 0 && (
                          <div className="text-xs text-gray-400 mt-0.5 max-w-[120px] text-left leading-tight" title={p.avisos.join("\n")}>
                            {p.avisos[0].substring(0, 40)}{p.avisos[0].length > 40 ? "…" : ""}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Resumo + confirmar */}
        <div className="flex items-center justify-between bg-blue-50 rounded-xl px-5 py-4 border border-blue-200">
          <div>
            <p className="font-semibold text-blue-900">
              {totalSelecionados} NF(s) selecionada(s) para separação
            </p>
            {totalSemDepositante > 0 && (
              <p className="text-sm text-yellow-700 mt-0.5">
                ⚠ {totalSemDepositante} item(ns) sem depositante cadastrado serão ignorados
              </p>
            )}
          </div>
          <button
            onClick={() => confirmarMut.mutate()}
            disabled={totalSelecionados === 0 || confirmarMut.isPending}
            className="px-6 py-2.5 bg-blue-600 text-white font-semibold rounded-xl hover:bg-blue-700 disabled:opacity-50 flex items-center gap-2"
          >
            {confirmarMut.isPending ? <Spinner size={18} className="animate-spin" /> : <ArrowRight size={18} />}
            Gerar {totalSelecionados} Separação(ões)
          </button>
        </div>
      </div>
    );
  }

  // ── ETAPA RESULTADO ──
  return (
    <div className="p-6 max-w-3xl mx-auto space-y-6">
      <div className="text-center py-8">
        <CheckCircle size={64} weight="fill" className="text-green-500 mx-auto mb-4" />
        <h1 className="text-2xl font-bold text-gray-900">Separações Geradas!</h1>
        <p className="text-gray-500 mt-1">{resultado?.criadas.length} guia(s) de separação criada(s) com sucesso</p>
      </div>

      {/* Criadas */}
      {resultado?.criadas && resultado.criadas.length > 0 && (
        <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
          <div className="px-4 py-3 bg-green-50 border-b border-green-100">
            <span className="font-semibold text-green-800 flex items-center gap-2">
              <CheckCircle size={16} weight="fill" /> Guias criadas
            </span>
          </div>
          <div className="divide-y divide-gray-100">
            {resultado.criadas.map((c: any, i: number) => (
              <div key={i} className="flex items-center justify-between px-4 py-3">
                <div>
                  <div className="font-semibold text-gray-800">Separação #{c.separacaoId} — NF {c.nfeNumero}</div>
                  <div className="text-xs text-gray-500">{c.emitenteNome} · {c.totalItens} iten(s)</div>
                </div>
                <button
                  onClick={() => navigate("/separacao")}
                  className="text-xs text-blue-600 hover:text-blue-800 font-medium flex items-center gap-1"
                >
                  Abrir <ArrowRight size={12} />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Erros */}
      {resultado?.erros && resultado.erros.length > 0 && (
        <div className="bg-red-50 rounded-xl border border-red-200 overflow-hidden">
          <div className="px-4 py-3 border-b border-red-100">
            <span className="font-semibold text-red-800 flex items-center gap-2">
              <XCircle size={16} weight="fill" /> Não gerados ({resultado.erros.length})
            </span>
          </div>
          <div className="divide-y divide-red-100">
            {resultado.erros.map((e: any, i: number) => (
              <div key={i} className="px-4 py-2.5">
                <div className="text-sm font-medium text-red-700">{e.nome}</div>
                <div className="text-xs text-red-500">{e.motivo}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="flex gap-3">
        <button
          onClick={() => { setEtapa("upload"); setXmlsCarregados([]); setPreviews([]); setSelecionados(new Set()); setResultado(null); }}
          className="flex-1 py-3 border border-gray-300 text-gray-700 font-semibold rounded-xl hover:bg-gray-50 flex items-center justify-center gap-2"
        >
          <CloudArrowUp size={18} /> Importar mais XMLs
        </button>
        <button
          onClick={() => navigate("/separacao")}
          className="flex-1 py-3 bg-blue-600 text-white font-semibold rounded-xl hover:bg-blue-700 flex items-center justify-center gap-2"
        >
          <Package size={18} /> Ver Separações
        </button>
      </div>
    </div>
  );
}

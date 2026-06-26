import { useState, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { MagnifyingGlass, Barcode, Package, MapPin, ArrowsLeftRight, Buildings, CaretRight } from "@phosphor-icons/react";

export function ConsultaPage() {
  const [busca, setBusca] = useState("");
  const [query, setQuery] = useState("");
  const [depositanteIdSelecionado, setDepositanteIdSelecionado] = useState<number | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const produtoQ = useQuery({
    queryKey: ["consulta-produto", query, depositanteIdSelecionado],
    queryFn: async () => {
      let url = `/api/produtos/consulta?q=${encodeURIComponent(query)}`;
      if (depositanteIdSelecionado) url += `&depositanteId=${depositanteIdSelecionado}`;
      const res = await fetch(url, { credentials: "include" });
      if (!res.ok) return null;
      return res.json();
    },
    enabled: !!query,
  });

  const data = produtoQ.data as any;
  const produto = data?.produto;
  const todos: { produto: any; depositante: any }[] = data?.todos ?? [];
  const posicoes = data?.posicoes ?? [];
  const depositante = data?.depositante;
  const ultimasMovs = data?.movimentacoes ?? [];

  // Produto encontrado em múltiplos depositantes → aguarda seleção
  const aguardandoSelecao = !produto && todos.length > 1;

  const handleBuscar = () => {
    const q = busca.trim();
    if (!q) return;
    setDepositanteIdSelecionado(null); // reset seleção ao nova busca
    setQuery(q);
  };

  const selecionarDepositante = (depId: number) => {
    setDepositanteIdSelecionado(depId);
  };

  return (
    <div className="p-6 flex flex-col gap-5 max-w-3xl mx-auto">
      <div>
        <h1 className="text-xl font-bold text-gray-900 dark:text-white">Consulta Universal de Produto</h1>
        <p className="text-sm text-gray-500 dark:text-gray-400">Busque por código interno, EAN/barcode ou descrição</p>
      </div>

      {/* Campo de busca */}
      <div className="bg-white dark:bg-gray-900 rounded-xl border border-gray-100 dark:border-gray-800 p-4">
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Barcode size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input ref={inputRef} value={busca} onChange={e => setBusca(e.target.value)}
              onKeyDown={e => e.key === "Enter" && handleBuscar()}
              placeholder="Digite o código, EAN ou aponte o leitor de barcode..."
              className="w-full pl-10 pr-4 py-3 border border-gray-200 dark:border-gray-700 rounded-lg text-sm bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-400" />
          </div>
          <button onClick={handleBuscar} disabled={!busca.trim() || produtoQ.isFetching}
            className="flex items-center gap-2 bg-orange-500 hover:bg-orange-600 text-white px-5 py-3 rounded-lg text-sm font-medium disabled:opacity-60">
            <MagnifyingGlass size={16} />
            {produtoQ.isFetching ? "Buscando..." : "Buscar"}
          </button>
        </div>
        <p className="text-xs text-gray-400 mt-2">Pressione Enter ou aponte o leitor — leitura automática ao capturar barcode</p>
      </div>

      {/* Resultado */}
      {produtoQ.isFetching && (
        <div className="flex items-center justify-center py-12">
          <div className="w-8 h-8 border-4 border-orange-500 border-t-transparent rounded-full animate-spin" />
        </div>
      )}

      {produtoQ.isFetched && !produto && !aguardandoSelecao && (
        <div className="bg-red-50 dark:bg-red-900/10 border border-red-200 dark:border-red-800 rounded-xl p-5 text-center">
          <MagnifyingGlass size={36} className="mx-auto mb-2 text-red-400 opacity-60" />
          <p className="text-red-700 dark:text-red-400 font-medium">Produto não encontrado</p>
          <p className="text-xs text-red-500 mt-1">Verifique o código: <strong>{query}</strong></p>
        </div>
      )}

      {/* ── Seletor de depositante quando produto existe em múltiplos ── */}
      {aguardandoSelecao && (
        <div className="bg-white dark:bg-gray-900 rounded-xl border border-orange-200 dark:border-orange-700 p-5">
          <div className="flex items-center gap-2 mb-1">
            <Buildings size={18} className="text-orange-500" />
            <h3 className="font-bold text-gray-900 dark:text-white">Produto encontrado em {todos.length} depositantes</h3>
          </div>
          <p className="text-xs text-gray-500 dark:text-gray-400 mb-4">
            Selecione o depositante para ver os detalhes do produto:
          </p>
          <div className="flex flex-col gap-2">
            {todos.map(({ produto: p, depositante: dep }) => (
              <button
                key={p.depositanteId}
                onClick={() => selecionarDepositante(p.depositanteId)}
                className="flex items-center gap-4 w-full text-left px-4 py-3 rounded-xl border border-gray-100 dark:border-gray-800 hover:border-orange-400 hover:bg-orange-50 dark:hover:bg-orange-900/10 transition-all group"
              >
                <div className="bg-orange-100 dark:bg-orange-900/20 p-2.5 rounded-lg">
                  <Buildings size={20} className="text-orange-500" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-gray-900 dark:text-white text-sm">
                    {dep?.nomeFantasia || dep?.razaoSocial || `Depositante #${p.depositanteId}`}
                  </p>
                  <p className="text-xs text-gray-400 font-mono">{dep?.cnpj?.startsWith("TEMP-") ? "CNPJ pendente" : dep?.cnpj}</p>
                  <div className="flex items-center gap-3 mt-1">
                    <span className={`text-xs font-bold ${(p.estoqueAtual ?? 0) === 0 ? "text-red-500" : (p.estoqueAtual ?? 0) <= (p.estoqueMinimo ?? 0) ? "text-yellow-500" : "text-green-600"}`}>
                      Estoque: {p.estoqueAtual ?? 0} {p.unidade ?? "UN"}
                    </span>
                    {p.colunaEstoque && (
                      <span className="text-xs text-gray-400 font-mono">Posição: {p.colunaEstoque}</span>
                    )}
                  </div>
                </div>
                <CaretRight size={16} className="text-gray-300 group-hover:text-orange-500 shrink-0 transition-colors" />
              </button>
            ))}
          </div>
        </div>
      )}

      {produto && (
        <div className="flex flex-col gap-4">
          {/* Card principal do produto */}
          <div className="bg-white dark:bg-gray-900 rounded-xl border border-orange-200 dark:border-orange-800 p-5">
            <div className="flex items-start gap-4">
              <div className="bg-orange-100 dark:bg-orange-900/20 p-3 rounded-xl">
                <Package size={28} className="text-orange-500" />
              </div>
              <div className="flex-1">
                <h2 className="font-bold text-lg text-gray-900 dark:text-white">{produto.descricao}</h2>
                <p className="text-sm text-gray-500 mt-0.5">Código: <span className="font-mono font-semibold text-gray-700 dark:text-gray-300">{produto.codigo}</span></p>
                {produto.ean && <p className="text-xs text-gray-400 mt-0.5">EAN: <span className="font-mono">{produto.ean}</span></p>}
                {produto.ncm && <p className="text-xs text-gray-400">NCM: {produto.ncm}</p>}
              </div>
              <div className="text-right">
                <div className={`text-3xl font-bold ${(produto.estoqueAtual ?? 0) === 0 ? "text-red-600" : (produto.estoqueAtual ?? 0) <= (produto.estoqueMinimo ?? 0) ? "text-yellow-600" : "text-green-600"}`}>
                  {produto.estoqueAtual ?? 0}
                </div>
                <div className="text-xs text-gray-500">{produto.unidade ?? "UN"} em estoque</div>
                {(produto.estoqueAtual ?? 0) === 0 && <div className="text-xs font-bold text-red-600 mt-1">ZERADO</div>}
                {(produto.estoqueAtual ?? 0) > 0 && (produto.estoqueAtual ?? 0) <= (produto.estoqueMinimo ?? 0) && (
                  <div className="text-xs font-bold text-yellow-600 mt-1">ABAIXO DO MÍNIMO</div>
                )}
              </div>
            </div>

            <div className="mt-4 grid grid-cols-2 md:grid-cols-4 gap-3 pt-4 border-t border-gray-100 dark:border-gray-800">
              <div className="text-center">
                <p className="text-xs text-gray-400">Preço Compra</p>
                <p className="font-semibold text-gray-700 dark:text-gray-300">R$ {(produto.precoCompra ?? 0).toFixed(2)}</p>
              </div>
              <div className="text-center">
                <p className="text-xs text-gray-400">Preço Venda</p>
                <p className="font-semibold text-gray-700 dark:text-gray-300">R$ {(produto.precoVenda ?? 0).toFixed(2)}</p>
              </div>
              <div className="text-center">
                <p className="text-xs text-gray-400">Estoque Mínimo</p>
                <p className="font-semibold text-gray-700 dark:text-gray-300">{produto.estoqueMinimo ?? 0}</p>
              </div>
              <div className="text-center">
                <p className="text-xs text-gray-400">Estoque Máximo</p>
                <p className="font-semibold text-gray-700 dark:text-gray-300">{produto.estoqueMaximo ?? 0}</p>
              </div>
            </div>
            {produto.fornecedor && (
              <p className="text-xs text-gray-400 mt-3">Fornecedor: <span className="text-gray-600 dark:text-gray-300">{produto.fornecedor}</span></p>
            )}
          </div>

          {/* Depositante */}
          {depositante && (
            <div className="bg-white dark:bg-gray-900 rounded-xl border border-gray-100 dark:border-gray-800 p-4 flex items-center gap-3">
              <Buildings size={20} className="text-blue-500 shrink-0" />
              <div>
                <p className="text-xs text-gray-400 font-medium">Depositante</p>
                <p className="text-sm font-semibold text-gray-700 dark:text-gray-300">{depositante.razaoSocial}</p>
                <p className="text-xs text-gray-400 font-mono">{depositante.cnpj}</p>
              </div>
            </div>
          )}

          {/* Localização */}
          {posicoes.length > 0 && (
            <div className="bg-white dark:bg-gray-900 rounded-xl border border-gray-100 dark:border-gray-800 p-4">
              <div className="flex items-center gap-2 mb-3">
                <MapPin size={18} className="text-green-500" />
                <h3 className="font-semibold text-gray-900 dark:text-white text-sm">Localização no Estoque</h3>
              </div>
              <div className="flex flex-wrap gap-2">
                {posicoes.map((p: any) => (
                  <div key={p.id} className="bg-green-50 dark:bg-green-900/10 border border-green-200 dark:border-green-800 rounded-lg px-3 py-2 text-sm">
                    <span className="font-mono font-bold text-green-700 dark:text-green-400">{p.endereco ?? `${p.rua}-${p.coluna ?? p.posicao}-${p.nivel}`}</span>
                    <span className="text-xs text-green-500 ml-2">Qtd: {p.quantidade}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Últimas movimentações */}
          {ultimasMovs.length > 0 && (
            <div className="bg-white dark:bg-gray-900 rounded-xl border border-gray-100 dark:border-gray-800 p-4">
              <div className="flex items-center gap-2 mb-3">
                <ArrowsLeftRight size={18} className="text-orange-500" />
                <h3 className="font-semibold text-gray-900 dark:text-white text-sm">Últimas Movimentações</h3>
              </div>
              <div className="flex flex-col gap-1">
                {ultimasMovs.map((m: any) => (
                  <div key={m.id} className="flex items-center gap-3 text-xs border-b border-gray-50 dark:border-gray-800 pb-1">
                    <span className={`font-bold w-16 ${m.tipo === "entrada" ? "text-green-600" : "text-red-600"}`}>
                      {m.tipo === "entrada" ? "▲ ENT" : "▼ SAÍ"}
                    </span>
                    <span className="font-mono font-semibold w-10">{m.quantidade}</span>
                    <span className="text-gray-500">Saldo: {m.quantidadePos}</span>
                    <span className="text-gray-400 flex-1 truncate">{m.motivo ?? "—"}</span>
                    <span className="text-gray-400 shrink-0">{m.createdAt ? new Date(m.createdAt).toLocaleDateString("pt-BR") : ""}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

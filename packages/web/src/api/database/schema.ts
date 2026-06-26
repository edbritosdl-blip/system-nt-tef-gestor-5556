import { sqliteTable, text, integer, real } from "drizzle-orm/sqlite-core";

// ─── AUTH (Better Auth managed) ──────────────────────────────────────────────
export * from "./auth-schema";

// ─── EMPRESAS DO GRUPO (proprietárias/gestoras) ───────────────────────────────
export const empresasGrupo = sqliteTable("empresas_grupo", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  razaoSocial: text("razao_social").notNull(),
  nomeFantasia: text("nome_fantasia"),
  cnpj: text("cnpj").notNull().unique(),
  ie: text("ie"),
  endereco: text("endereco"),
  cidade: text("cidade"),
  uf: text("uf").notNull().default("SP"),
  cep: text("cep"),
  telefone: text("telefone"),
  email: text("email"),
  logoBase64: text("logo_base64"),       // logo em base64 para uso em PDFs/tela
  corPrimaria: text("cor_primaria"),     // hex ex: #E87722 — personalização visual futura
  principal: integer("principal", { mode: "boolean" }).notNull().default(false), // NT-TEF = true
  ativo: integer("ativo", { mode: "boolean" }).notNull().default(true),
  createdAt: integer("created_at", { mode: "timestamp" }).$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp" }).$defaultFn(() => new Date()),
});

// ─── DEPOSITANTES ─────────────────────────────────────────────────────────────
export const depositantes = sqliteTable("depositantes", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  cnpj: text("cnpj").notNull().unique(),
  razaoSocial: text("razao_social").notNull(),
  nomeFantasia: text("nome_fantasia"),
  endereco: text("endereco"),
  telefone: text("telefone"),
  email: text("email"),
  regimeTributario: text("regime_tributario").default("simples"), // simples | presumido | real
  ie: text("ie"),
  empresaGestoraId: integer("empresa_gestora_id"), // FK → empresas_grupo.id (gestora preferencial)
  usarGestoraComoEmitente: integer("usar_gestora_como_emitente", { mode: "boolean" }).notNull().default(true),
  incompleto: integer("incompleto", { mode: "boolean" }).notNull().default(false), // criado automaticamente via importação — dados incompletos
  ativo: integer("ativo", { mode: "boolean" }).notNull().default(true),
  regimeRetornoSimbolicoNaoFiscal: integer("regime_retorno_simbolico_nao_fiscal", { mode: "boolean" }).notNull().default(false), // false = fiscal (padrão), true = não fiscal (isenta validações fiscais apenas no Retorno Simbólico)
  createdAt: integer("created_at", { mode: "timestamp" }).$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp" }).$defaultFn(() => new Date()),
});

// ─── USER PROFILES (roles + depositante) ─────────────────────────────────────
export const userProfiles = sqliteTable("user_profiles", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  userId: text("user_id").notNull(),
  depositanteId: integer("depositante_id"),
  role: text("role").notNull().default("operador"), // admin | operador | conferente
  ativo: integer("ativo", { mode: "boolean" }).notNull().default(true),
  createdAt: integer("created_at", { mode: "timestamp" }).$defaultFn(() => new Date()),
});

// ─── PRODUTOS ─────────────────────────────────────────────────────────────────
export const produtos = sqliteTable("produtos", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  depositanteId: integer("depositante_id").notNull(),
  codigo: text("codigo").notNull(),
  descricao: text("descricao").notNull(),
  ean: text("ean"),
  dun: text("dun"),
  ncm: text("ncm"),
  cest: text("cest"),
  unidade: text("unidade").notNull().default("UN"),
  precoCompra: real("preco_compra").default(0),
  precoVenda: real("preco_venda").default(0),
  estoqueMinimo: real("estoque_minimo").default(0),
  estoqueMaximo: real("estoque_maximo").default(0),
  estoqueAtual: real("estoque_atual").default(0),
  estoqueEmpenhado: real("estoque_empenhado").default(0), // reserva em separação — saldo real = estoqueAtual - estoqueEmpenhado
  categoria: text("categoria"),
  fornecedor: text("fornecedor"),
  colunaEstoque: text("coluna_estoque"),  // posição no estoque (ex: A-01-01)
  fotoUrl: text("foto_url"),
  ativo: integer("ativo", { mode: "boolean" }).notNull().default(true),
  createdAt: integer("created_at", { mode: "timestamp" }).$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp" }).$defaultFn(() => new Date()),
});

// ─── POSIÇÕES DE ESTOQUE ──────────────────────────────────────────────────────
export const posicoes = sqliteTable("posicoes", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  depositanteId: integer("depositante_id").notNull(),
  rua: text("rua").notNull(),
  coluna: text("coluna").notNull(),
  nivel: text("nivel").notNull(),
  endereco: text("endereco").notNull(),
  produtoId: integer("produto_id"),
  quantidade: real("quantidade").default(0),
  capacidade: real("capacidade"),
  ativo: integer("ativo", { mode: "boolean" }).notNull().default(true),
  createdAt: integer("created_at", { mode: "timestamp" }).$defaultFn(() => new Date()),
});

// ─── NF-e IMPORTADAS ─────────────────────────────────────────────────────────
export const nfes = sqliteTable("nfes", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  depositanteId: integer("depositante_id").notNull(),
  chaveAcesso: text("chave_acesso").notNull().unique(),
  numero: text("numero"),
  serie: text("serie"),
  tipo: text("tipo").notNull().default("entrada"),
  emitenteCnpj: text("emitente_cnpj"),
  emitenteNome: text("emitente_nome"),
  emitenteEndereco: text("emitente_endereco"),
  emitenteMunicipio: text("emitente_municipio"),
  emitenteUf: text("emitente_uf"),
  destinatarioCnpj: text("destinatario_cnpj"),
  destinatarioNome: text("destinatario_nome"),
  destinatarioEndereco: text("destinatario_endereco"),
  destinatarioMunicipio: text("destinatario_municipio"),
  destinatarioUf: text("destinatario_uf"),
  destinatarioCep: text("destinatario_cep"),
  transportadoraNome: text("transportadora_nome"),
  transportadoraCnpj: text("transportadora_cnpj"),
  dataEmissao: integer("data_emissao", { mode: "timestamp" }),
  valorTotal: real("valor_total"),
  status: text("status").notNull().default("pendente"),
  cfop: text("cfop"),                              // CFOP extraído do 1º item da NF
  direcaoCfop: text("direcao_cfop"),               // "entrada" | "saida" | "saida_fiscal"
  xmlContent: text("xml_content"),
  userId: text("user_id"),
  createdAt: integer("created_at", { mode: "timestamp" }).$defaultFn(() => new Date()),
});

export const nfeItens = sqliteTable("nfe_itens", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  nfeId: integer("nfe_id").notNull(),
  produtoId: integer("produto_id"),
  codigo: text("codigo").notNull(),
  descricao: text("descricao").notNull(),
  ean: text("ean"),
  ncm: text("ncm"),
  quantidade: real("quantidade").notNull(),
  unidade: text("unidade"),
  valorUnitario: real("valor_unitario"),
  valorTotal: real("valor_total"),
  quantidadeConferida: real("quantidade_conferida").default(0),
  statusConferencia: text("status_conferencia").default("pendente"),
});

// ─── MOVIMENTAÇÕES DE ESTOQUE ─────────────────────────────────────────────────
export const movimentacoes = sqliteTable("movimentacoes", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  depositanteId: integer("depositante_id").notNull(),
  produtoId: integer("produto_id").notNull(),
  tipo: text("tipo").notNull(),
  quantidade: real("quantidade").notNull(),
  quantidadeAnterior: real("quantidade_anterior"),
  quantidadePos: real("quantidade_pos"),
  valorUnitario: real("valor_unitario"),
  nfeId: integer("nfe_id"),
  nfeEmitidaId: integer("nfe_emitida_id"),
  posicaoId: integer("posicao_id"),
  motivo: text("motivo"),
  observacao: text("observacao"),
  userId: text("user_id").notNull(),
  createdAt: integer("created_at", { mode: "timestamp" }).$defaultFn(() => new Date()),
});

// ─── INVENTÁRIOS CÍCLICOS ─────────────────────────────────────────────────────
export const inventarios = sqliteTable("inventarios", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  depositanteId: integer("depositante_id").notNull(),
  nome: text("nome").notNull(),
  tipo: text("tipo").notNull().default("ciclico"),
  status: text("status").notNull().default("aberto"),
  filtroCategoria: text("filtro_categoria"),
  filtroPosicao: text("filtro_posicao"),
  userId: text("user_id").notNull(),
  createdAt: integer("created_at", { mode: "timestamp" }).$defaultFn(() => new Date()),
  encerradoAt: integer("encerrado_at", { mode: "timestamp" }),
});

export const inventarioItens = sqliteTable("inventario_itens", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  inventarioId: integer("inventario_id").notNull(),
  produtoId: integer("produto_id").notNull(),
  posicaoId: integer("posicao_id"),
  quantidadeSistema: real("quantidade_sistema"),
  quantidadeContada: real("quantidade_contada"),
  diferenca: real("diferenca"),
  ajustado: integer("ajustado", { mode: "boolean" }).default(false),
  userId: text("user_id"),
  contadoAt: integer("contado_at", { mode: "timestamp" }),
});

// ─── PEDIDOS DE COMPRA / REPOSIÇÃO ───────────────────────────────────────────
export const pedidosCompra = sqliteTable("pedidos_compra", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  depositanteId: integer("depositante_id").notNull(),
  numero: text("numero").notNull(),
  fornecedor: text("fornecedor"),
  status: text("status").notNull().default("rascunho"),
  tipo: text("tipo").notNull().default("manual"),
  valorTotal: real("valor_total"),
  observacao: text("observacao"),
  userId: text("user_id").notNull(),
  createdAt: integer("created_at", { mode: "timestamp" }).$defaultFn(() => new Date()),
  atualizadoAt: integer("atualizado_at", { mode: "timestamp" }).$defaultFn(() => new Date()),
});

export const pedidoItens = sqliteTable("pedido_itens", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  pedidoId: integer("pedido_id").notNull(),
  produtoId: integer("produto_id").notNull(),
  quantidadeSolicitada: real("quantidade_solicitada").notNull(),
  quantidadeRecebida: real("quantidade_recebida").default(0),
  valorUnitario: real("valor_unitario"),
  valorTotal: real("valor_total"),
});

// ─── TEMPLATES DE ETIQUETAS ───────────────────────────────────────────────────
export const labelTemplates = sqliteTable("label_templates", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  depositanteId: integer("depositante_id"),
  nome: text("nome").notNull(),
  larguraMm: real("largura_mm").notNull().default(80),
  alturaMm: real("altura_mm").notNull().default(40),
  layoutJson: text("layout_json"),
  imagemBase64: text("imagem_base64"),
  ativo: integer("ativo", { mode: "boolean" }).notNull().default(true),
  createdAt: integer("created_at", { mode: "timestamp" }).$defaultFn(() => new Date()),
});

// ─── SNAPSHOTS DIÁRIOS ────────────────────────────────────────────────────────
export const stockSnapshots = sqliteTable("stock_snapshots", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  depositanteId: integer("depositante_id").notNull(),
  data: text("data").notNull(),
  valorTotalEstoque: real("valor_total_estoque").default(0),
  quantidadeTotalItens: real("quantidade_total_itens").default(0),
  totalEntradas: real("total_entradas").default(0),
  totalSaidas: real("total_saidas").default(0),
  createdAt: integer("created_at", { mode: "timestamp" }).$defaultFn(() => new Date()),
});

// ─── AUDIT LOG ────────────────────────────────────────────────────────────────
export const auditLog = sqliteTable("audit_log", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  userId: text("user_id").notNull(),
  depositanteId: integer("depositante_id"),
  acao: text("acao").notNull(),
  entidade: text("entidade").notNull(),
  entidadeId: text("entidade_id"),
  dadosAntes: text("dados_antes"),
  dadosDepois: text("dados_depois"),
  ip: text("ip"),
  createdAt: integer("created_at", { mode: "timestamp" }).$defaultFn(() => new Date()),
});

// ══════════════════════════════════════════════════════════════════════════════
// MÓDULO FISCAL 3PL
// ══════════════════════════════════════════════════════════════════════════════

// ─── CERTIFICADOS DIGITAIS A1 ────────────────────────────────────────────────
export const certificadosDigitais = sqliteTable("certificados_digitais", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  // null = certificado do operador logístico (CNPJ próprio)
  depositanteId: integer("depositante_id"),
  cnpjTitular: text("cnpj_titular").notNull(),
  razaoSocial: text("razao_social").notNull(),
  pfxBase64: text("pfx_base64").notNull(),   // conteúdo .pfx em base64 (criptografado)
  senha: text("senha").notNull(),             // senha do .pfx (criptografada)
  validade: integer("validade", { mode: "timestamp" }),
  serialNumber: text("serial_number"),
  ativo: integer("ativo", { mode: "boolean" }).notNull().default(true),
  createdAt: integer("created_at", { mode: "timestamp" }).$defaultFn(() => new Date()),
});

// ─── SÉRIE / NUMERAÇÃO NF-e ───────────────────────────────────────────────────
export const seriesNfe = sqliteTable("series_nfe", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  cnpjEmitente: text("cnpj_emitente").notNull(),
  serie: text("serie").notNull().default("001"),
  ultimoNumero: integer("ultimo_numero").notNull().default(0),
  ambiente: text("ambiente").notNull().default("homologacao"), // homologacao | producao
  ativo: integer("ativo", { mode: "boolean" }).notNull().default(true),
  createdAt: integer("created_at", { mode: "timestamp" }).$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp" }).$defaultFn(() => new Date()),
});

// ─── CFOPs CADASTRADOS ────────────────────────────────────────────────────────
export const cfops = sqliteTable("cfops", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  codigo: text("codigo").notNull().unique(),       // ex: 5.905
  descricao: text("descricao").notNull(),
  tipo: text("tipo").notNull(),                    // remessa | retorno_simbolico | transferencia | complementar | outros
  operacao: text("operacao").notNull().default("saida"), // entrada | saida
  observacao: text("observacao"),
});

// ─── NF-e EMITIDAS ────────────────────────────────────────────────────────────
export const nfeEmitidas = sqliteTable("nfe_emitidas", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  depositanteId: integer("depositante_id").notNull(),   // depositante relacionado
  // Identificação
  chaveAcesso: text("chave_acesso").unique(),
  numero: text("numero").notNull(),
  serie: text("serie").notNull().default("001"),
  ambiente: text("ambiente").notNull().default("homologacao"), // homologacao | producao
  // Tipo de operação 3PL
  tipoOperacao: text("tipo_operacao").notNull(), // remessa | retorno_simbolico | transferencia | complementar_frete
  cfop: text("cfop").notNull(),                  // ex: 5.949
  naturezaOperacao: text("natureza_operacao").notNull(),
  // Emitente (operador logístico)
  emitenteCnpj: text("emitente_cnpj").notNull(),
  emitenteRazao: text("emitente_razao").notNull(),
  emitenteEndereco: text("emitente_endereco"),
  emitenteUf: text("emitente_uf").notNull().default("SP"),
  emitenteIe: text("emitente_ie"),
  // Destinatário (depositante ou destino)
  destinatarioCnpj: text("destinatario_cnpj").notNull(),
  destinatarioRazao: text("destinatario_razao").notNull(),
  destinatarioEndereco: text("destinatario_endereco"),
  destinatarioUf: text("destinatario_uf"),
  destinatarioIe: text("destinatario_ie"),
  // Valores
  valorProdutos: real("valor_produtos").default(0),
  valorFrete: real("valor_frete").default(0),
  valorTotal: real("valor_total").default(0),
  // Transporte
  modalidadeFrete: text("modalidade_frete").default("9"), // 9=sem frete, 0=emitente, 1=destinatário
  transportadoraCnpj: text("transportadora_cnpj"),
  transportadoraNome: text("transportadora_nome"),
  placaVeiculo: text("placa_veiculo"),
  // Status SEFAZ
  status: text("status").notNull().default("rascunho"),
  // rascunho | enviando | autorizada | rejeitada | cancelada | inutilizada | denegada
  codigoStatus: text("codigo_status"),     // código retorno SEFAZ
  motivoStatus: text("motivo_status"),     // mensagem retorno SEFAZ
  protocoloAutorizacao: text("protocolo_autorizacao"),
  dataAutorizacao: integer("data_autorizacao", { mode: "timestamp" }),
  // XML
  xmlEnviado: text("xml_enviado"),
  xmlAutorizado: text("xml_autorizado"),
  xmlCancelamento: text("xml_cancelamento"),
  // Vínculo com NF-e de entrada (remessa originou retorno)
  nfeOrigemId: integer("nfe_origem_id"),         // nfes.id (NF importada que originou)
  nfeRetornoId: integer("nfe_retorno_id"),       // nfe_emitidas.id do retorno simbólico vinculado
  // Controle
  userId: text("user_id").notNull(),
  observacao: text("observacao"),
  createdAt: integer("created_at", { mode: "timestamp" }).$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp" }).$defaultFn(() => new Date()),
});

// ─── ITENS DA NF-e EMITIDA ────────────────────────────────────────────────────
export const nfeEmitidaItens = sqliteTable("nfe_emitida_itens", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  nfeEmitidaId: integer("nfe_emitida_id").notNull(),
  produtoId: integer("produto_id"),
  numeroItem: integer("numero_item").notNull(),
  // Produto
  codigo: text("codigo").notNull(),
  descricao: text("descricao").notNull(),
  ncm: text("ncm"),
  cest: text("cest"),
  cfop: text("cfop").notNull(),
  unidade: text("unidade").notNull().default("UN"),
  ean: text("ean"),
  // Quantidades e valores
  quantidade: real("quantidade").notNull(),
  valorUnitario: real("valor_unitario").notNull(),
  valorTotal: real("valor_total").notNull(),
  // Tributação
  origemMercadoria: text("origem_mercadoria").default("0"), // 0=nacional
  cstIcms: text("cst_icms"),
  modalidadeBcIcms: text("modalidade_bc_icms"),
  baseCalcIcms: real("base_calc_icms").default(0),
  aliquotaIcms: real("aliquota_icms").default(0),
  valorIcms: real("valor_icms").default(0),
  cstPis: text("cst_pis").default("07"),
  cstCofins: text("cst_cofins").default("07"),
  valorPis: real("valor_pis").default(0),
  valorCofins: real("valor_cofins").default(0),
});

// ─── VÍNCULO RETORNO SIMBÓLICO ────────────────────────────────────────────────
// Controla o ciclo: NF remessa → NF retorno simbólico (obrigatório para 3PL)
export const vinculosRetorno = sqliteTable("vinculos_retorno", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  depositanteId: integer("depositante_id").notNull(),
  // NF de remessa (entrada da mercadoria no armazém)
  nfeRemessaId: integer("nfe_remessa_id"),       // nfes.id (importada)
  nfeRemessaEmitidaId: integer("nfe_remessa_emitida_id"), // nfe_emitidas.id (se emitida pelo operador)
  // NF de retorno simbólico emitida
  nfeRetornoId: integer("nfe_retorno_id"),        // nfe_emitidas.id
  // Status do ciclo
  statusCiclo: text("status_ciclo").notNull().default("pendente"),
  // pendente | retorno_emitido | encerrado
  dataEncerramento: integer("data_encerramento", { mode: "timestamp" }),
  observacao: text("observacao"),
  userId: text("user_id").notNull(),
  createdAt: integer("created_at", { mode: "timestamp" }).$defaultFn(() => new Date()),
});

// ─── INUTILIZAÇÕES DE NUMERAÇÃO ───────────────────────────────────────────────
export const nfeInutilizacoes = sqliteTable("nfe_inutilizacoes", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  cnpjEmitente: text("cnpj_emitente").notNull(),
  serie: text("serie").notNull(),
  numeroInicio: integer("numero_inicio").notNull(),
  numeroFim: integer("numero_fim").notNull(),
  justificativa: text("justificativa").notNull(),
  protocolo: text("protocolo"),
  xmlRetorno: text("xml_retorno"),
  status: text("status").default("pendente"), // pendente | inutilizada | erro
  ambiente: text("ambiente").notNull().default("homologacao"),
  userId: text("user_id").notNull(),
  createdAt: integer("created_at", { mode: "timestamp" }).$defaultFn(() => new Date()),
});

// ─── CONFIGURAÇÕES FISCAIS 3PL ────────────────────────────────────────────────
// Uma linha por CNPJ emitente — guarda preferências do módulo fiscal
export const configuracoesFiscais = sqliteTable("configuracoes_fiscais", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  cnpjEmitente: text("cnpj_emitente").notNull().unique(),
  // Retorno simbólico: "auto" = gerado e emitido junto com a remessa | "manual" = admin aciona quando quiser
  retornoSimbolicoModo: text("retorno_simbolico_modo").notNull().default("manual"), // "auto" | "manual"
  // Se automático, emite direto ou só gera rascunho?
  retornoSimbolicoAutoEmitir: integer("retorno_simbolico_auto_emitir", { mode: "boolean" }).default(false),
  // Ambiente padrão para novas NF-e
  ambientePadrao: text("ambiente_padrao").notNull().default("homologacao"),
  // Série padrão
  seriePadrao: text("serie_padrao").notNull().default("001"),
  // Observação padrão para retorno simbólico
  observacaoPadraoRetorno: text("observacao_padrao_retorno"),
  updatedAt: integer("updated_at", { mode: "timestamp" }).$defaultFn(() => new Date()),
  userId: text("user_id"),
});

// ─── SEPARAÇÕES ───────────────────────────────────────────────────────────────
export const separacoes = sqliteTable("separacoes", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  depositanteId: integer("depositante_id").notNull(),
  descricao: text("descricao"),
  status: text("status").notNull().default("aberta"), // aberta | concluida | finalizada | cancelada | checkout
  // Origem da separação
  origem: text("origem").notNull().default("manual"), // manual | xml_venda
  nfeId: integer("nfe_id"),                           // FK → nfes.id quando originada de NF
  checkoutStatus: text("checkout_status"),            // null | manual | coletorRF
  totalVolumes: integer("total_volumes"),             // qtd volumes para etiquetas destinatário
  nfeOrigemChave: text("nfe_origem_chave"),           // chave de acesso do XML do depositante
  depositanteOrigemCnpj: text("depositante_origem_cnpj"), // CNPJ emitente do XML
  nfeNumero: text("nfe_numero"),
  nfeSerie: text("nfe_serie"),
  emitenteNome: text("emitente_nome"),
  userId: text("user_id").notNull(),
  createdAt: integer("created_at", { mode: "timestamp" }).$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp" }).$defaultFn(() => new Date()),
});

export const separacaoItens = sqliteTable("separacao_itens", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  separacaoId: integer("separacao_id").notNull(),
  produtoId: integer("produto_id"),
  codigo: text("codigo").notNull(),
  descricao: text("descricao"),
  quantidadeSolicitada: real("quantidade_solicitada").notNull().default(0),
  quantidadeSeparada: real("quantidade_separada").notNull().default(0),
  status: text("status").notNull().default("pendente"), // pendente | parcial | ok | excesso
});

// ─── DEVOLUÇÕES NF ────────────────────────────────────────────────────────────
export const devolucoes = sqliteTable("devolucoes", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  depositanteId: integer("depositante_id").notNull(),
  nfeId: integer("nfe_id").notNull(),
  tipo: text("tipo").notNull().default("total"), // total | parcial
  status: text("status").notNull().default("pendente"), // pendente | confirmada | cancelada
  motivo: text("motivo"),
  userId: text("user_id").notNull(),
  createdAt: integer("created_at", { mode: "timestamp" }).$defaultFn(() => new Date()),
});

export const devolucaoItens = sqliteTable("devolucao_itens", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  devolucaoId: integer("devolucao_id").notNull(),
  nfeItemId: integer("nfe_item_id").notNull(),
  produtoId: integer("produto_id"),
  codigo: text("codigo").notNull(),
  descricao: text("descricao"),
  quantidadeOriginal: real("quantidade_original").notNull().default(0),
  quantidadeDevolvida: real("quantidade_devolvida").notNull().default(0),
});

// ─── SOLICITAÇÕES DE MOVIMENTAÇÃO ─────────────────────────────────────────────
export const solicitacoes = sqliteTable("solicitacoes", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  depositanteId: integer("depositante_id").notNull(),
  tipo: text("tipo").notNull().default("saida"), // entrada | saida
  status: text("status").notNull().default("pendente"), // pendente | em_separacao | concluida | cancelada
  nfeVinculadaId: integer("nfe_vinculada_id"),       // opcional — nfes.id
  nfeChave: text("nfe_chave"),                        // chave acesso se vinculada
  nfeNumero: text("nfe_numero"),
  nfeSerie: text("nfe_serie"),
  observacao: text("observacao"),
  solicitante: text("solicitante"),
  userId: text("user_id").notNull(),
  createdAt: integer("created_at", { mode: "timestamp" }).$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp" }).$defaultFn(() => new Date()),
});

export const solicitacaoItens = sqliteTable("solicitacao_itens", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  solicitacaoId: integer("solicitacao_id").notNull(),
  produtoId: integer("produto_id"),
  codigo: text("codigo").notNull(),
  descricao: text("descricao"),
  quantidade: real("quantidade").notNull().default(0),
  quantidadeSeparada: real("quantidade_separada").notNull().default(0),
  status: text("status").notNull().default("pendente"), // pendente | parcial | ok
});

// ─── ROTEIRIZAÇÃO ─────────────────────────────────────────────────────────────
export const veiculosRoteirizacao = sqliteTable("veiculos_roteirizacao", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  depositanteId: integer("depositante_id"),
  nome: text("nome").notNull(),                    // ex: "Truck 01"
  placa: text("placa"),
  motorista: text("motorista"),
  cnhCategoria: text("cnh_categoria").default("B"), // B | C | D | E
  capacidadePeso: real("capacidade_peso").default(0),   // kg
  capacidadeVolume: real("capacidade_volume").default(0), // m³
  jornada: real("jornada").default(8),              // horas/dia padrão
  toxicologico: integer("toxicologico", { mode: "boolean" }).default(false),
  ativo: integer("ativo", { mode: "boolean" }).notNull().default(true),
  createdAt: integer("created_at", { mode: "timestamp" }).$defaultFn(() => new Date()),
});

export const roteirizacoes = sqliteTable("roteirizacoes", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  depositanteId: integer("depositante_id"),
  nome: text("nome").notNull(),
  data: text("data").notNull(),                     // YYYY-MM-DD
  status: text("status").notNull().default("rascunho"), // rascunho | otimizado | em_execucao | concluido
  totalParadas: integer("total_paradas").default(0),
  totalPeso: real("total_peso").default(0),
  totalVolume: real("total_volume").default(0),
  observacao: text("observacao"),
  userId: text("user_id").notNull(),
  createdAt: integer("created_at", { mode: "timestamp" }).$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp" }).$defaultFn(() => new Date()),
});

export const roteirizacaoRotas = sqliteTable("roteirizacao_rotas", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  roteirizacaoId: integer("roteirizacao_id").notNull(),
  veiculoId: integer("veiculo_id"),
  nomeVeiculo: text("nome_veiculo"),
  cor: text("cor").default("#E87722"),
  totalParadas: integer("total_paradas").default(0),
  totalPeso: real("total_peso").default(0),
  totalVolume: real("total_volume").default(0),
  distanciaEstimadaKm: real("distancia_estimada_km").default(0),
  tempoEstimadoMin: integer("tempo_estimado_min").default(0),
  horasExtras: real("horas_extras").default(0),
  linkGoogleMaps: text("link_google_maps"),         // link completo gerado
  createdAt: integer("created_at", { mode: "timestamp" }).$defaultFn(() => new Date()),
});

export const roteirizacaoParadas = sqliteTable("roteirizacao_paradas", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  rotaId: integer("rota_id").notNull(),
  roteirizacaoId: integer("roteirizacao_id").notNull(),
  nfeId: integer("nfe_id"),                         // FK → nfes.id se veio do módulo NF-e
  ordem: integer("ordem").notNull().default(0),
  // Destinatário
  nome: text("nome"),
  cnpjCpf: text("cnpj_cpf"),
  // Endereço
  logradouro: text("logradouro"),
  numero: text("numero"),
  complemento: text("complemento"),
  bairro: text("bairro"),
  cidade: text("cidade"),
  uf: text("uf"),
  cep: text("cep"),
  pais: text("pais").default("Brasil"),
  enderecoCompleto: text("endereco_completo"),
  // Geocodificação
  lat: real("lat"),
  lng: real("lng"),
  latitude: real("latitude"),
  longitude: real("longitude"),
  geocodificado: integer("geocodificado", { mode: "boolean" }).default(false),
  regiao: text("regiao"),
  // Entrega (campos verdes — respeitados pelo algoritmo)
  peso: real("peso").default(0),
  volume: real("volume").default(0),
  volumeM3: real("volume_m3").default(0),
  valorRs: real("valor_rs").default(0),
  tempoAtendimento: integer("tempo_atendimento").default(15),  // minutos
  prioridade: integer("prioridade").default(0),
  // Janelas de atendimento (verde)
  janelaInicio: text("janela_inicio"),
  janelaFim: text("janela_fim"),
  janela2Inicio: text("janela2_inicio"),
  janela2Fim: text("janela2_fim"),
  janela3Inicio: text("janela3_inicio"),
  janela3Fim: text("janela3_fim"),
  // Restrições de veículo (verde)
  veiculosProibidos: text("veiculos_proibidos"),
  veiculosPermitidos: text("veiculos_permitidos"),
  caracteristicas: text("caracteristicas"),
  // Outros campos
  transportador: text("transportador"),
  depositante: text("depositante"),
  email: text("email"),
  numeroPedido: text("numero_pedido"),
  infoAdicional1: text("info_adicional1"),
  infoAdicional2: text("info_adicional2"),
  // Status / Docs
  status: text("status").default("pendente"),
  observacao: text("observacao"),
  nfeNumero: text("nfe_numero"),
  createdAt: integer("created_at", { mode: "timestamp" }).$defaultFn(() => new Date()),
});

// ─── RETORNOS SIMBÓLICOS (emitidos a partir de NF-es importadas/separadas) ───
export const retornosSimbolicosEmitidos = sqliteTable("retornos_simbolicos_emitidos", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  // Numeração própria sequencial
  numero: text("numero").notNull(),            // ex: "000001"
  serie: text("serie").notNull().default("1"), // série SEFAZ
  // NF-es originais vinculadas (IDs separados por vírgula — redundante, FK real em retorno_simbolico_nfes_ref)
  nfeIdsVinculadas: text("nfe_ids_vinculadas"), // "1,2,3"
  // Dados do emitente (operador logístico / depositante emissor)
  emitenteCnpj: text("emitente_cnpj"),
  emitenteRazao: text("emitente_razao"),
  emitenteUf: text("emitente_uf"),
  // Dados do destinatário (depositante que recebe o retorno simbólico)
  destinatarioCnpj: text("destinatario_cnpj"),
  destinatarioRazao: text("destinatario_razao"),
  destinatarioUf: text("destinatario_uf"),
  // Dados fiscais
  cfop: text("cfop").notNull().default("5.949"),
  naturezaOperacao: text("natureza_operacao").notNull().default("Retorno Simbólico de Mercadoria — 3PL"),
  ambiente: text("ambiente").notNull().default("homologacao"),
  modalidade: text("modalidade").notNull().default("individual"), // individual | lote
  quantidadeNfsVinculadas: integer("quantidade_nfs_vinculadas").notNull().default(1),
  valorTotalMercadorias: real("valor_total_mercadorias").notNull().default(0),
  // Observações (contém lista das NF-es de origem)
  observacoes: text("observacoes"),
  // ── Referência NF de Entrada (remessa/guarda que originou este retorno) ──
  nfEntradaId: integer("nf_entrada_id"),          // FK → nfes.id
  nfEntradaChave: text("nf_entrada_chave"),        // chave 44 dígitos para <refNFe>
  nfEntradaNumero: text("nf_entrada_numero"),      // número legível
  nfEntradaSerie: text("nf_entrada_serie"),
  nfEntradaRazao: text("nf_entrada_razao"),        // emitente da NF de entrada
  nfEntradaCnpj: text("nf_entrada_cnpj"),
  // Status e PDF
  status: text("status").notNull().default("emitido"), // emitido | cancelado
  pdfGerado: integer("pdf_gerado", { mode: "boolean" }).default(false),
  pdfPath: text("pdf_path"),
  // Regime utilizado na emissão
  regimeNaoFiscal: integer("regime_nao_fiscal", { mode: "boolean" }).notNull().default(false), // true = emitido em modo não fiscal
  // Auditoria
  userId: text("user_id"),
  depositanteId: integer("depositante_id"),
  createdAt: integer("created_at", { mode: "timestamp" }).$defaultFn(() => new Date()),
});

// ─── REFERÊNCIAS: NF-es importadas → Retorno Simbólico ───────────────────────
export const retornoSimbolicoRefs = sqliteTable("retorno_simbolico_refs", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  retornoSimbolicoId: integer("retorno_simbolico_id").notNull(),
  nfeId: integer("nfe_id").notNull(),           // FK → nfes.id
  nfeChave: text("nfe_chave"),
  nfeNumero: text("nfe_numero"),
  nfeSerie: text("nfe_serie"),
  emitenteNome: text("emitente_nome"),
  emitenteCnpj: text("emitente_cnpj"),
  valorTotal: real("valor_total"),
  dataEmissao: integer("data_emissao", { mode: "timestamp" }),
  separacaoId: integer("separacao_id"),         // FK → separacoes.id
});

// ─── SEQUÊNCIA RETORNO SIMBÓLICO (controle de número sequencial por série) ───
export const retornoSimbolicoSequencia = sqliteTable("retorno_simbolico_sequencia", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  serie: text("serie").notNull().default("1"),
  ambiente: text("ambiente").notNull().default("homologacao"),
  ultimoNumero: integer("ultimo_numero").notNull().default(0),
  prefixo: text("prefixo").notNull().default("NRS"),
  updatedAt: integer("updated_at", { mode: "timestamp" }).$defaultFn(() => new Date()),
});

// ─── PERFIS DE ACESSO CUSTOMIZADOS ───────────────────────────────────────────
export const perfisAcesso = sqliteTable("perfis_acesso", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  nome: text("nome").notNull().unique(),          // ex: "supervisor", "logística"
  descricao: text("descricao"),
  permissoes: text("permissoes").notNull().default("[]"), // JSON array de módulos
  fixo: integer("fixo", { mode: "boolean" }).notNull().default(false), // true = não editável
  createdAt: integer("created_at", { mode: "timestamp" }).$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp" }).$defaultFn(() => new Date()),
});

// ─── TABELA DE CFOPs — Classificação Automática ───────────────────────────────
// Direção: "entrada" | "saida" | "saida_fiscal" (5907 = baixa fiscal apenas)
export const cfopsClassificacao = sqliteTable("cfops_classificacao", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  cfop: text("cfop").notNull().unique(),
  descricao: text("descricao").notNull(),
  direcao: text("direcao").notNull(), // "entrada" | "saida" | "saida_fiscal"
  ativo: integer("ativo", { mode: "boolean" }).notNull().default(true),
  createdAt: integer("created_at", { mode: "timestamp" }).$defaultFn(() => new Date()),
});

// ─── CHECKOUTS DE RECEBIMENTO (Entrada) ──────────────────────────────────────
export const checkoutsRecebimento = sqliteTable("checkouts_recebimento", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  nfeId: integer("nfe_id").notNull(),              // FK → nfes.id
  depositanteId: integer("depositante_id").notNull(),
  cfop: text("cfop"),
  direcaoCfop: text("direcao_cfop"),               // "entrada" | "saida" | "saida_fiscal"
  status: text("status").notNull().default("pendente"), // pendente | em_recebimento | total | parcial | concluido
  tipoRecebimento: text("tipo_recebimento"),        // "total" | "parcial"
  totalItensNf: integer("total_itens_nf").default(0),
  totalItensRecebidos: integer("total_itens_recebidos").default(0),
  totalItensComDivergencia: integer("total_itens_com_divergencia").default(0),
  observacao: text("observacao"),
  userId: text("user_id"),
  concluidoEm: integer("concluido_em", { mode: "timestamp" }),
  createdAt: integer("created_at", { mode: "timestamp" }).$defaultFn(() => new Date()),
});

// ─── ITENS DO CHECKOUT DE RECEBIMENTO ────────────────────────────────────────
export const checkoutsRecebimentoItens = sqliteTable("checkouts_recebimento_itens", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  checkoutId: integer("checkout_id").notNull(),
  nfeItemId: integer("nfe_item_id").notNull(),      // FK → nfe_itens.id
  produtoId: integer("produto_id"),
  codigo: text("codigo").notNull(),
  descricao: text("descricao").notNull(),
  ean: text("ean"),
  quantidadeNf: real("quantidade_nf").notNull(),    // qtd na NF
  quantidadeRecebida: real("quantidade_recebida").default(0), // qtd confirmada no checkout
  quantidadeDivergente: real("quantidade_divergente").default(0), // qtd faltante
  status: text("status").notNull().default("pendente"), // pendente | ok | divergente
  createdAt: integer("created_at", { mode: "timestamp" }).$defaultFn(() => new Date()),
});

// ─── DEVOLUÇÕES DE RECEBIMENTO PARCIAL ───────────────────────────────────────
export const devolucoesRecebimento = sqliteTable("devolucoes_recebimento", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  checkoutId: integer("checkout_id").notNull(),     // FK → checkouts_recebimento.id
  nfeId: integer("nfe_id").notNull(),               // NF de origem
  depositanteId: integer("depositante_id").notNull(),
  cfopDevolucao: text("cfop_devolucao"),            // CFOP escolhido pelo admin
  status: text("status").notNull().default("rascunho"), // rascunho | emitida | cancelada
  observacao: text("observacao"),
  userId: text("user_id"),
  createdAt: integer("created_at", { mode: "timestamp" }).$defaultFn(() => new Date()),
});

export const devolucoesRecebimentoItens = sqliteTable("devolucoes_recebimento_itens", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  devolucaoId: integer("devolucao_id").notNull(),
  codigo: text("codigo").notNull(),
  descricao: text("descricao").notNull(),
  quantidadeNf: real("quantidade_nf").notNull(),
  quantidadeRecebida: real("quantidade_recebida").notNull(),
  quantidadeDevolucao: real("quantidade_devolucao").notNull(), // = qtdNf - qtdRecebida
  valorUnitario: real("valor_unitario"),
  createdAt: integer("created_at", { mode: "timestamp" }).$defaultFn(() => new Date()),
});

// ══════════════════════════════════════════════════════════════════════════════
// MÓDULO COLETOR RF — fila de tarefas + aprovações
// ══════════════════════════════════════════════════════════════════════════════

// ─── TAREFAS DO COLETOR (fila enviada pelo gestor ao coletor RF) ─────────────
export const tarefasColetor = sqliteTable("tarefas_coletor", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  depositanteId: integer("depositante_id").notNull(),
  tipo: text("tipo").notNull(),                    // separacao | checkout | inventario | ajuste | movimentacao | etiqueta | consulta
  referenciaId: integer("referencia_id"),          // id da separação / inventário / nfe / etc
  referenciaTipo: text("referencia_tipo"),         // separacao | inventario | nfe | checkout_recebimento ...
  titulo: text("titulo"),                          // descrição curta da tarefa
  descricao: text("descricao"),
  prioridade: integer("prioridade").notNull().default(0), // 0 normal, 1 alta, 2 urgente
  // Modo de envio configurável do gestor
  modoEnvio: text("modo_envio").notNull().default("indicacao"), // onda | indicacao | tipo_usuario
  onda: text("onda"),                              // identificador da onda (se modoEnvio=onda)
  perfilDestino: text("perfil_destino"),           // perfil-alvo (se modoEnvio=tipo_usuario)
  operadorId: text("operador_id"),                 // usuário designado (se modoEnvio=indicacao)
  operadorNome: text("operador_nome"),
  status: text("status").notNull().default("pendente"),
  // pendente | em_execucao | concluida | aguardando_aprovacao | rejeitada | cancelada
  payloadResultado: text("payload_resultado"),     // JSON do que o coletor devolveu
  iniciadoEm: integer("iniciado_em", { mode: "timestamp" }),
  concluidoEm: integer("concluido_em", { mode: "timestamp" }),
  enviadoPor: text("enviado_por"),                 // userId que enviou ao coletor
  origem: text("origem").notNull().default("gestor"), // gestor | coletor
  createdAt: integer("created_at", { mode: "timestamp" }).$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp" }).$defaultFn(() => new Date()),
});

// ─── APROVAÇÕES DO COLETOR (ajustes e movimentações que exigem OK do supervisor) ─
export const aprovacoesColetor = sqliteTable("aprovacoes_coletor", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  depositanteId: integer("depositante_id").notNull(),
  tarefaId: integer("tarefa_id"),                  // tarefa_coletor.id (opcional)
  tipo: text("tipo").notNull(),                    // ajuste_estoque | movimentacao_posicao
  // Dados do produto/posição envolvidos
  produtoId: integer("produto_id"),
  produtoCodigo: text("produto_codigo"),
  produtoDescricao: text("produto_descricao"),
  // Ajuste de estoque
  quantidadeAnterior: real("quantidade_anterior"),
  quantidadeNova: real("quantidade_nova"),
  ajusteTipo: text("ajuste_tipo"),                 // positivo | negativo
  // Movimentação entre posições
  posicaoOrigemId: integer("posicao_origem_id"),
  posicaoOrigem: text("posicao_origem"),
  posicaoDestinoId: integer("posicao_destino_id"),
  posicaoDestino: text("posicao_destino"),
  quantidadeMovimentada: real("quantidade_movimentada"),
  motivo: text("motivo"),
  status: text("status").notNull().default("pendente"), // pendente | aprovada | rejeitada
  solicitanteId: text("solicitante_id").notNull(),       // operador do coletor
  solicitanteNome: text("solicitante_nome"),
  aprovadorId: text("aprovador_id"),                     // supervisor/admin
  aprovadorNome: text("aprovador_nome"),
  motivoRejeicao: text("motivo_rejeicao"),
  decididoEm: integer("decidido_em", { mode: "timestamp" }),
  createdAt: integer("created_at", { mode: "timestamp" }).$defaultFn(() => new Date()),
});

// ══════════════════════════════════════════════════════════════════════════════
// MÓDULO CONFERÊNCIA DE ENTRADA (NF-e)
// ══════════════════════════════════════════════════════════════════════════════

// ─── CONFERÊNCIAS DE ENTRADA ─────────────────────────────────────────────────
export const conferenciasEntrada = sqliteTable("conferencias_entrada", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  depositanteId: integer("depositante_id").notNull(),
  nfeId: integer("nfe_id").notNull(),               // FK → nfes.id
  status: text("status").notNull().default("em_conferencia"), // em_conferencia | processada | divergente
  temDivergencia: integer("tem_divergencia", { mode: "boolean" }).default(false),
  observacao: text("observacao"),
  userId: text("user_id").notNull(),
  concluidoEm: integer("concluido_em", { mode: "timestamp" }),
  createdAt: integer("created_at", { mode: "timestamp" }).$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp" }).$defaultFn(() => new Date()),
});

// ─── ITENS DA CONFERÊNCIA ─────────────────────────────────────────────────────
export const conferenciaItens = sqliteTable("conferencia_itens", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  conferenciaId: integer("conferencia_id").notNull(), // FK → conferencias_entrada.id
  nfeItemId: integer("nfe_item_id").notNull(),         // FK → nfe_itens.id
  codigo: text("codigo").notNull(),
  descricao: text("descricao").notNull(),
  ean: text("ean"),
  quantidadeNf: real("quantidade_nf").notNull().default(0),
  quantidadeConferida: real("quantidade_conferida").notNull().default(0),
  quantidadeDivergente: real("quantidade_divergente").notNull().default(0), // abs(conferida - nf)
  status: text("status").notNull().default("pendente"), // pendente | ok | divergente
  createdAt: integer("created_at", { mode: "timestamp" }).$defaultFn(() => new Date()),
});

// ─── DEVOLUÇÕES DE CONFERÊNCIA (divergências) ─────────────────────────────────
export const devolucoesDivergencia = sqliteTable("devolucoes_divergencia", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  conferenciaId: integer("conferencia_id").notNull(), // FK → conferencias_entrada.id
  nfeId: integer("nfe_id").notNull(),
  depositanteId: integer("depositante_id").notNull(),
  status: text("status").notNull().default("pendente"), // pendente | ajustado | concluido
  observacao: text("observacao"),
  userId: text("user_id").notNull(),
  createdAt: integer("created_at", { mode: "timestamp" }).$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp" }).$defaultFn(() => new Date()),
});

export const devolucaoDivergenciaItens = sqliteTable("devolucao_divergencia_itens", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  devolucaoId: integer("devolucao_id").notNull(),
  conferenciaItemId: integer("conferencia_item_id").notNull(),
  codigo: text("codigo").notNull(),
  descricao: text("descricao").notNull(),
  quantidadeNf: real("quantidade_nf").notNull().default(0),
  quantidadeConferida: real("quantidade_conferida").notNull().default(0),
  quantidadeDivergente: real("quantidade_divergente").notNull().default(0),
  resolucao: text("resolucao"), // "aceitar" | "devolver" | "ajustar"
  quantidadeResolvida: real("quantidade_resolvida").default(0),
  observacao: text("observacao"),
});

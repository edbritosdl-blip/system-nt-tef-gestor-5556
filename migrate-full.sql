-- ============================================================
-- NT-TEF Gestor de Estoque — Script de Migração Completo
-- Compatível com: Turso (libSQL) / SQLite
-- Gerado em: 2026-06-19
-- ============================================================
-- Execute este script uma única vez no banco de destino.
-- CREATE TABLE IF NOT EXISTS ignora tabelas já existentes.
-- ============================================================

-- ─── AUTH (Better Auth) ──────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "user" (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  email_verified INTEGER NOT NULL DEFAULT 0,
  image TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS "session" (
  id TEXT PRIMARY KEY,
  expires_at INTEGER NOT NULL,
  token TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  ip_address TEXT,
  user_agent TEXT,
  user_id TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS "account" (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL,
  provider_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  access_token TEXT,
  refresh_token TEXT,
  id_token TEXT,
  access_token_expires_at INTEGER,
  refresh_token_expires_at INTEGER,
  scope TEXT,
  password TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS "verification" (
  id TEXT PRIMARY KEY,
  identifier TEXT NOT NULL,
  value TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  created_at INTEGER,
  updated_at INTEGER
);

-- ─── EMPRESAS DO GRUPO (operador logístico / gestoras) ───────────────────────
CREATE TABLE IF NOT EXISTS "empresas_grupo" (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  razao_social TEXT NOT NULL,
  nome_fantasia TEXT,
  cnpj TEXT NOT NULL UNIQUE,
  ie TEXT,
  endereco TEXT,
  cidade TEXT,
  uf TEXT NOT NULL DEFAULT 'SP',
  cep TEXT,
  telefone TEXT,
  email TEXT,
  logo_base64 TEXT,
  cor_primaria TEXT,
  principal INTEGER NOT NULL DEFAULT 0,
  ativo INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER,
  updated_at INTEGER
);

-- ─── DEPOSITANTES ─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "depositantes" (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  cnpj TEXT NOT NULL UNIQUE,
  razao_social TEXT NOT NULL,
  nome_fantasia TEXT,
  endereco TEXT,
  telefone TEXT,
  email TEXT,
  regime_tributario TEXT DEFAULT 'simples',
  ie TEXT,
  empresa_gestora_id INTEGER,
  usar_gestora_como_emitente INTEGER NOT NULL DEFAULT 1,
  ativo INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER,
  updated_at INTEGER
);

-- ─── PERFIS DE USUÁRIO ────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "user_profiles" (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL,
  depositante_id INTEGER,
  role TEXT NOT NULL DEFAULT 'operador',
  ativo INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER
);

-- ─── PRODUTOS ─────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "produtos" (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  depositante_id INTEGER NOT NULL,
  codigo TEXT NOT NULL,
  descricao TEXT NOT NULL,
  ean TEXT,
  dun TEXT,
  ncm TEXT,
  cest TEXT,
  unidade TEXT NOT NULL DEFAULT 'UN',
  preco_compra REAL DEFAULT 0,
  preco_venda REAL DEFAULT 0,
  estoque_minimo REAL DEFAULT 0,
  estoque_maximo REAL DEFAULT 0,
  estoque_atual REAL DEFAULT 0,
  categoria TEXT,
  fornecedor TEXT,
  foto_url TEXT,
  ativo INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER,
  updated_at INTEGER
);

-- ─── POSIÇÕES DE ESTOQUE ──────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "posicoes" (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  depositante_id INTEGER NOT NULL,
  rua TEXT NOT NULL,
  coluna TEXT NOT NULL,
  nivel TEXT NOT NULL,
  endereco TEXT NOT NULL,
  produto_id INTEGER,
  quantidade REAL DEFAULT 0,
  capacidade REAL,
  ativo INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER
);

-- ─── NF-e IMPORTADAS (entradas) ───────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "nfes" (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  depositante_id INTEGER NOT NULL,
  chave_acesso TEXT NOT NULL UNIQUE,
  numero TEXT,
  serie TEXT,
  tipo TEXT NOT NULL DEFAULT 'entrada',
  emitente_cnpj TEXT,
  emitente_nome TEXT,
  destinatario_cnpj TEXT,
  destinatario_nome TEXT,
  data_emissao INTEGER,
  valor_total REAL,
  status TEXT NOT NULL DEFAULT 'pendente',
  xml_content TEXT,
  user_id TEXT,
  created_at INTEGER
);

CREATE TABLE IF NOT EXISTS "nfe_itens" (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nfe_id INTEGER NOT NULL,
  produto_id INTEGER,
  codigo TEXT NOT NULL,
  descricao TEXT NOT NULL,
  ean TEXT,
  ncm TEXT,
  quantidade REAL NOT NULL,
  unidade TEXT,
  valor_unitario REAL,
  valor_total REAL,
  quantidade_conferida REAL DEFAULT 0,
  status_conferencia TEXT DEFAULT 'pendente'
);

-- ─── MOVIMENTAÇÕES DE ESTOQUE ─────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "movimentacoes" (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  depositante_id INTEGER NOT NULL,
  produto_id INTEGER NOT NULL,
  tipo TEXT NOT NULL,
  quantidade REAL NOT NULL,
  quantidade_anterior REAL,
  quantidade_pos REAL,
  valor_unitario REAL,
  nfe_id INTEGER,
  nfe_emitida_id INTEGER,
  posicao_id INTEGER,
  motivo TEXT,
  observacao TEXT,
  user_id TEXT NOT NULL,
  created_at INTEGER
);

-- ─── INVENTÁRIOS CÍCLICOS ─────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "inventarios" (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  depositante_id INTEGER NOT NULL,
  nome TEXT NOT NULL,
  tipo TEXT NOT NULL DEFAULT 'ciclico',
  status TEXT NOT NULL DEFAULT 'aberto',
  filtro_categoria TEXT,
  filtro_posicao TEXT,
  user_id TEXT NOT NULL,
  created_at INTEGER,
  encerrado_at INTEGER
);

CREATE TABLE IF NOT EXISTS "inventario_itens" (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  inventario_id INTEGER NOT NULL,
  produto_id INTEGER NOT NULL,
  posicao_id INTEGER,
  quantidade_sistema REAL,
  quantidade_contada REAL,
  diferenca REAL,
  ajustado INTEGER DEFAULT 0,
  user_id TEXT,
  contado_at INTEGER
);

-- ─── PEDIDOS DE COMPRA / REPOSIÇÃO ───────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "pedidos_compra" (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  depositante_id INTEGER NOT NULL,
  numero TEXT NOT NULL,
  fornecedor TEXT,
  status TEXT NOT NULL DEFAULT 'rascunho',
  tipo TEXT NOT NULL DEFAULT 'manual',
  valor_total REAL,
  observacao TEXT,
  user_id TEXT NOT NULL,
  created_at INTEGER,
  atualizado_at INTEGER
);

CREATE TABLE IF NOT EXISTS "pedido_itens" (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  pedido_id INTEGER NOT NULL,
  produto_id INTEGER NOT NULL,
  quantidade_solicitada REAL NOT NULL,
  quantidade_recebida REAL DEFAULT 0,
  valor_unitario REAL,
  valor_total REAL
);

-- ─── TEMPLATES DE ETIQUETAS ───────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "label_templates" (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  depositante_id INTEGER,
  nome TEXT NOT NULL,
  largura_mm REAL NOT NULL DEFAULT 80,
  altura_mm REAL NOT NULL DEFAULT 40,
  layout_json TEXT,
  imagem_base64 TEXT,
  ativo INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER
);

-- ─── SNAPSHOTS DIÁRIOS DE ESTOQUE ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "stock_snapshots" (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  depositante_id INTEGER NOT NULL,
  data TEXT NOT NULL,
  valor_total_estoque REAL DEFAULT 0,
  quantidade_total_itens REAL DEFAULT 0,
  total_entradas REAL DEFAULT 0,
  total_saidas REAL DEFAULT 0,
  created_at INTEGER
);

-- ─── AUDIT LOG ────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "audit_log" (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL,
  depositante_id INTEGER,
  acao TEXT NOT NULL,
  entidade TEXT NOT NULL,
  entidade_id TEXT,
  dados_antes TEXT,
  dados_depois TEXT,
  ip TEXT,
  created_at INTEGER
);

-- ══════════════════════════════════════════════════════════════════════════════
-- MÓDULO FISCAL 3PL
-- ══════════════════════════════════════════════════════════════════════════════

-- ─── CERTIFICADOS DIGITAIS A1 ────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "certificados_digitais" (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  depositante_id INTEGER,
  cnpj_titular TEXT NOT NULL,
  razao_social TEXT NOT NULL,
  pfx_base64 TEXT NOT NULL,
  senha TEXT NOT NULL,
  validade INTEGER,
  serial_number TEXT,
  ativo INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER
);

-- ─── SÉRIE / NUMERAÇÃO NF-e ───────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "series_nfe" (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  cnpj_emitente TEXT NOT NULL,
  serie TEXT NOT NULL DEFAULT '001',
  ultimo_numero INTEGER NOT NULL DEFAULT 0,
  ambiente TEXT NOT NULL DEFAULT 'homologacao',
  ativo INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER,
  updated_at INTEGER
);

-- ─── CFOPs CADASTRADOS ────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "cfops" (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  codigo TEXT NOT NULL UNIQUE,
  descricao TEXT NOT NULL,
  tipo TEXT NOT NULL,
  operacao TEXT NOT NULL DEFAULT 'saida',
  observacao TEXT
);

-- ─── NF-e EMITIDAS ────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "nfe_emitidas" (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  depositante_id INTEGER NOT NULL,
  chave_acesso TEXT UNIQUE,
  numero TEXT NOT NULL,
  serie TEXT NOT NULL DEFAULT '001',
  ambiente TEXT NOT NULL DEFAULT 'homologacao',
  tipo_operacao TEXT NOT NULL,
  cfop TEXT NOT NULL,
  natureza_operacao TEXT NOT NULL,
  emitente_cnpj TEXT NOT NULL,
  emitente_razao TEXT NOT NULL,
  emitente_endereco TEXT,
  emitente_uf TEXT NOT NULL DEFAULT 'SP',
  emitente_ie TEXT,
  destinatario_cnpj TEXT NOT NULL,
  destinatario_razao TEXT NOT NULL,
  destinatario_endereco TEXT,
  destinatario_uf TEXT,
  destinatario_ie TEXT,
  valor_produtos REAL DEFAULT 0,
  valor_frete REAL DEFAULT 0,
  valor_total REAL DEFAULT 0,
  modalidade_frete TEXT DEFAULT '9',
  transportadora_cnpj TEXT,
  transportadora_nome TEXT,
  placa_veiculo TEXT,
  status TEXT NOT NULL DEFAULT 'rascunho',
  codigo_status TEXT,
  motivo_status TEXT,
  protocolo_autorizacao TEXT,
  data_autorizacao INTEGER,
  xml_enviado TEXT,
  xml_autorizado TEXT,
  xml_cancelamento TEXT,
  nfe_origem_id INTEGER,
  nfe_retorno_id INTEGER,
  user_id TEXT NOT NULL,
  observacao TEXT,
  created_at INTEGER,
  updated_at INTEGER
);

-- ─── ITENS DA NF-e EMITIDA ────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "nfe_emitida_itens" (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nfe_emitida_id INTEGER NOT NULL,
  produto_id INTEGER,
  numero_item INTEGER NOT NULL,
  codigo TEXT NOT NULL,
  descricao TEXT NOT NULL,
  ncm TEXT,
  cest TEXT,
  cfop TEXT NOT NULL,
  unidade TEXT NOT NULL DEFAULT 'UN',
  ean TEXT,
  quantidade REAL NOT NULL,
  valor_unitario REAL NOT NULL,
  valor_total REAL NOT NULL,
  origem_mercadoria TEXT DEFAULT '0',
  cst_icms TEXT,
  modalidade_bc_icms TEXT,
  base_calc_icms REAL DEFAULT 0,
  aliquota_icms REAL DEFAULT 0,
  valor_icms REAL DEFAULT 0,
  cst_pis TEXT DEFAULT '07',
  cst_cofins TEXT DEFAULT '07',
  valor_pis REAL DEFAULT 0,
  valor_cofins REAL DEFAULT 0
);

-- ─── VÍNCULO RETORNO SIMBÓLICO ────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "vinculos_retorno" (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  depositante_id INTEGER NOT NULL,
  nfe_remessa_id INTEGER,
  nfe_remessa_emitida_id INTEGER,
  nfe_retorno_id INTEGER,
  status_ciclo TEXT NOT NULL DEFAULT 'pendente',
  data_encerramento INTEGER,
  observacao TEXT,
  user_id TEXT NOT NULL,
  created_at INTEGER
);

-- ─── INUTILIZAÇÕES DE NUMERAÇÃO ───────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "nfe_inutilizacoes" (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  cnpj_emitente TEXT NOT NULL,
  serie TEXT NOT NULL,
  numero_inicio INTEGER NOT NULL,
  numero_fim INTEGER NOT NULL,
  justificativa TEXT NOT NULL,
  protocolo TEXT,
  xml_retorno TEXT,
  status TEXT DEFAULT 'pendente',
  ambiente TEXT NOT NULL DEFAULT 'homologacao',
  user_id TEXT NOT NULL,
  created_at INTEGER
);

-- ─── CONFIGURAÇÕES FISCAIS 3PL ────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "configuracoes_fiscais" (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  cnpj_emitente TEXT NOT NULL UNIQUE,
  retorno_simbolico_modo TEXT NOT NULL DEFAULT 'manual',
  retorno_simbolico_auto_emitir INTEGER DEFAULT 0,
  ambiente_padrao TEXT NOT NULL DEFAULT 'homologacao',
  serie_padrao TEXT NOT NULL DEFAULT '001',
  observacao_padrao_retorno TEXT,
  updated_at INTEGER,
  user_id TEXT
);

-- ─── SEPARAÇÕES ───────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "separacoes" (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  depositante_id INTEGER NOT NULL,
  descricao TEXT,
  status TEXT NOT NULL DEFAULT 'aberta',
  origem TEXT NOT NULL DEFAULT 'manual',
  nfe_origem_chave TEXT,
  depositante_origem_cnpj TEXT,
  nfe_numero TEXT,
  nfe_serie TEXT,
  emitente_nome TEXT,
  user_id TEXT NOT NULL,
  created_at INTEGER,
  updated_at INTEGER
);

CREATE TABLE IF NOT EXISTS "separacao_itens" (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  separacao_id INTEGER NOT NULL,
  produto_id INTEGER,
  codigo TEXT NOT NULL,
  descricao TEXT,
  quantidade_solicitada REAL NOT NULL DEFAULT 0,
  quantidade_separada REAL NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pendente'
);

-- ─── DEVOLUÇÕES NF ────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "devolucoes" (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  depositante_id INTEGER NOT NULL,
  nfe_id INTEGER NOT NULL,
  tipo TEXT NOT NULL DEFAULT 'total',
  status TEXT NOT NULL DEFAULT 'pendente',
  motivo TEXT,
  user_id TEXT NOT NULL,
  created_at INTEGER
);

CREATE TABLE IF NOT EXISTS "devolucao_itens" (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  devolucao_id INTEGER NOT NULL,
  nfe_item_id INTEGER NOT NULL,
  produto_id INTEGER,
  codigo TEXT NOT NULL,
  descricao TEXT,
  quantidade_original REAL NOT NULL DEFAULT 0,
  quantidade_devolvida REAL NOT NULL DEFAULT 0
);

-- ─── CFOPs padrão 3PL ─────────────────────────────────────────────────────────
INSERT OR IGNORE INTO cfops (codigo, descricao, tipo, operacao) VALUES
  ('5.905', 'Remessa para depósito fechado ou armazém geral', 'remessa', 'saida'),
  ('5.906', 'Retorno de mercadoria depositada em depósito fechado ou armazém geral', 'retorno_simbolico', 'saida'),
  ('6.905', 'Remessa para depósito fechado ou armazém geral (interestadual)', 'remessa', 'saida'),
  ('6.906', 'Retorno de mercadoria depositada em depósito fechado ou armazém geral (interestadual)', 'retorno_simbolico', 'saida'),
  ('1.905', 'Entrada de mercadoria recebida de depósito fechado ou armazém geral', 'retorno_simbolico', 'entrada'),
  ('2.905', 'Entrada de mercadoria recebida de depósito fechado ou armazém geral (interestadual)', 'retorno_simbolico', 'entrada'),
  ('5.949', 'Outra saída de mercadoria ou prestação de serviço não especificado', 'outros', 'saida'),
  ('1.949', 'Outra entrada de mercadoria ou prestação de serviço não especificado', 'outros', 'entrada');

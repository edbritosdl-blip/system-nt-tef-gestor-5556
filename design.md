# Design System — Gestor de Estoque NT-TEF

## Identidade Visual

App profissional de gestão de estoque industrial/comercial. Visual denso, funcional, eficiente.
Inspirado em ERPs modernos como SAP Fiori e apps de logística.

## Paleta de Cores

### Modo Claro
- Primary: #E87722 (laranja vibrante — ações principais, destaques)
- Primary Dark: #C45E0A
- Secondary: #2D5016 (verde escuro — confirmações, itens OK)
- Background: #F5F5F5
- Surface: #FFFFFF
- Surface2: #F0EDE8 (creme leve)
- Text Primary: #1A1A1A
- Text Secondary: #666666
- Border: #E0E0E0
- Error: #D32F2F
- Warning: #F57C00
- Success: #388E3C
- Info: #1976D2

### Modo Escuro
- Background: #121212
- Surface: #1E1E1E
- Surface2: #2C2C2C
- Text Primary: #F5F5F5
- Text Secondary: #AAAAAA
- Border: #333333
- Primary: #E87722 (mantém)
- Secondary: #4CAF50

## Tipografia

- **Display / Headers**: Poppins (700/600)
- **Body / Labels**: Poppins (400/500)
- **Mono / Códigos/EAN**: JetBrains Mono
- Hierarquia:
  - H1: 24px bold
  - H2: 20px semibold
  - H3: 16px semibold
  - Body: 14px regular
  - Caption: 12px regular
  - Badge/Tag: 11px medium

## Layout

- Sidebar fixa no web (240px) com ícones + labels
- Bottom tabs no mobile (5 tabs principais)
- Cards com shadow leve, border-radius 8px
- Tabelas com zebra striping (alternância de fundo)
- Densidade alta: mais dados visíveis por tela
- Header fixo com breadcrumb e ações contextuais

## Componentes Chave

- **StatusBadge**: pill colorido (OK, Alerta, Crítico, Zerado)
- **QuantityInput**: campo com +/- e unidade
- **BarcodeField**: input com ícone de câmera/scanner, auto-focus
- **NFCard**: card de NF com CNPJ, chave, status, itens
- **StockPositionTag**: tag de localização (Ex: A-01-03)
- **AlertBanner**: banner de alerta no topo
- **MetricCard**: KPI card com valor, variação e ícone

## Iconografia

- Phosphor Icons (duotone onde aplicável)
- Tamanho padrão: 20px (inline), 24px (nav), 32px (empty states)

## Motion / Animações

- Transições de tela: slide lateral (mobile), fade (web)
- Scan barcode: feedback vibratório + flash verde no campo
- Alertas: entrada com slide-down suave
- Loading: skeleton screens (não spinner isolado)

## UX Patterns

- Barcode input: auto-focus, captura por leitor USB (HID) no web, câmera no mobile
- Confirmações destrutivas: modal de confirmação obrigatório
- Erros de NF: highlight vermelho na linha divergente
- Offline indicator: banner amarelo persistente no topo
- Ações em lote: checkbox + toolbar flutuante

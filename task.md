# App Coletor RF "NT-TEF Coletor"

## Backend (gestor) — packages/web
- [x] Schema: tabela `tarefas_coletor`
- [x] Schema: tabela `aprovacoes_coletor`
- [x] Migration (tabelas criadas via SQL direto)
- [x] Rota /api/tarefas-coletor
- [x] Rota /api/aprovacoes-coletor
- [x] Registrar rotas no index.ts
- [x] Web: painel "Aprovações do Coletor" nas telas admin/supervisor
- [x] Build + restart

## App Coletor (mobile Expo) — packages/mobile
- [x] Config URL servidor + identidade NT-TEF Coletor
- [x] Login (mesmos usuários/perfis) + seleção depositante
- [x] lib: api, auth, storage offline, scanner físico hook
- [x] Dashboard (tarefas pendentes do operador)
- [x] Separação/picking c/ bipagem
- [x] Checkout/recebimento c/ bipagem
- [x] Consulta produto barcode/EAN
- [x] Inventário cíclico
- [x] Ajustes (-> aprovação supervisor)
- [x] Movimentação posições (-> aprovação supervisor)
- [x] Etiquetas térmicas
- [x] Relatórios simples
- [x] Câmera + scanner físico (wedge)
- [x] Fila local estruturada (offline fase 2)

## Decisões
- Sem banco próprio no app; consome API do gestor via URL configurável
- Online agora; offline sync = fase 2 (fila local já estruturada)
- Ajustes e Movimentação ficam PENDENTES aprovação supervisor/admin
- Câmera + scanner físico wedge
- Paleta laranja #E87722 / marrom #3D1F00

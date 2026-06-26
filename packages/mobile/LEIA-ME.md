# NT-TEF Coletor — App Mobile (Expo)

Terminal operacional do **Gestor de Estoque NT-TEF**. O app **não tem banco próprio**:
ele se comunica com o backend do gestor via API, usando uma URL configurável.

## Pré-requisitos
- Node.js 20+ e Bun instalados
- Conta Expo (gratuita) para gerar o APK/IPA
- O **Gestor de Estoque NT-TEF** hospedado no seu domínio (a API precisa estar acessível)

## Instalar dependências
```bash
cd mobile
bun install
```

## Rodar em desenvolvimento
```bash
bun run dev        # abre o Expo Dev Server (QR code)
```
Use o app **Expo Go** no celular para escanear o QR e testar.

## Configurar a URL do servidor
Na primeira abertura, o app pede a **URL do servidor do gestor** (ex.: `https://meudominio.com.br`).
A URL fica salva no dispositivo (SecureStore) e pode ser alterada na tela **Config**.

## Login
Use os **mesmos usuários e perfis do gestor**: admin, operador, conferente, supervisor.
Após o login, selecione o **depositante** (CNPJ) que vai operar.

## Módulos (v1)
- Dashboard de tarefas pendentes
- Separação / picking com bipagem
- Checkout / recebimento com bipagem
- Consulta de produto por barcode/EAN
- Inventário cíclico
- Ajustes de estoque  → **ficam pendentes de aprovação do supervisor/admin**
- Movimentação entre posições → **ficam pendentes de aprovação do supervisor/admin**
- Etiquetas térmicas
- Relatórios simples
- Leitura: câmera **+** scanner físico (wedge / teclado)
- Fila offline estruturada (sincronização completa = fase 2)

## Aprovações (fluxo)
Ajustes e movimentações executados no coletor geram um registro **PENDENTE**.
O supervisor/admin aprova ou rejeita no painel web do gestor, em **"Coletor RF"**
(há um badge com a contagem de pendências). Só após a aprovação o estoque é alterado.

## Gerar APK / IPA (publicar)
Não compile no sandbox. No preview mobile da plataforma Runable, use a opção
**Publicar**, conecte sua conta Expo e dispare o build (Android/iOS) por lá.

## Variáveis de ambiente (opcional)
A URL também pode ser pré-definida via:
```
EXPO_PUBLIC_API_URL=https://meudominio.com.br
```
Mas a configuração pela tela do app tem prioridade.

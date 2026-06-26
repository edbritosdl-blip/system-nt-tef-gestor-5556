# NT-TEF — Guia de Hospedagem Externa

## Stack
- **Runtime:** Bun (>= 1.1)
- **Framework:** Hono (API) + React + Vite (frontend)
- **Banco:** Turso (libSQL remoto) ou SQLite local
- **Auth:** Better Auth
- **Storage:** S3-compatível (Cloudflare R2, AWS S3, Tigris etc.)

---

## 1. Requisitos do servidor

- Bun >= 1.1 instalado
- Node.js >= 18 (opcional, para PM2)
- Porta liberada (padrão: 4200)

---

## 2. Variáveis de Ambiente

Crie o arquivo `packages/web/.env` com:

```env
NODE_ENV=production
PORT=4200

# Banco de dados — Turso
DATABASE_URL=libsql://SEU_BANCO.turso.io
DATABASE_AUTH_TOKEN=SEU_TOKEN_TURSO

# Banco alternativo SQLite local (usar um ou outro)
# DATABASE_URL=file:./local.db

# Storage S3-compatível
S3_ENDPOINT=https://...
S3_BUCKET=nome-do-bucket
S3_ACCESS_KEY_ID=...
S3_SECRET_ACCESS_KEY=...

# URL pública do app
WEBSITE_URL=https://seu-dominio.com.br

# Better Auth (gere uma string aleatória segura)
BETTER_AUTH_SECRET=GERE_UMA_STRING_ALEATORIA_32_CHARS
```

---

## 3. Banco de Dados

### Opção A — Turso (recomendado para produção)
1. Crie conta em https://turso.tech
2. Crie um banco: `turso db create nt-tef`
3. Pegue a URL e token: `turso db show nt-tef` e `turso db tokens create nt-tef`
4. Aplique a migração:
   ```bash
   # Instale turso CLI
   curl -sSfL https://get.tur.so/install.sh | bash
   turso db shell nt-tef < migrate-full.sql
   ```

### Opção B — SQLite local
1. No `.env`, use: `DATABASE_URL=file:./local.db`
2. Execute: `bun run packages/web/src/api/database/migrate-gestora.ts`

---

## 4. Deploy

```bash
# 1. Instalar dependências
bun install

# 2. Build do frontend
cd packages/web && bun run build && cd ../..

# 3. Iniciar servidor (produção)
cd packages/web && bun run start

# Ou com PM2:
npx pm2 start ecosystem.config.cjs
npx pm2 save
```

---

## 5. Primeiro acesso

Após subir o servidor, crie o usuário admin:

```bash
curl -X POST http://localhost:4200/api/auth/sign-up/email \
  -H "Content-Type: application/json" \
  -d '{"email":"admin@nttef.com","password":"Admin@2024","name":"Administrador"}'
```

Depois acesse: `http://seu-servidor:4200`

---

## 6. Nginx (proxy reverso — opcional)

```nginx
server {
    listen 80;
    server_name seu-dominio.com.br;

    location / {
        proxy_pass http://localhost:4200;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_cache_bypass $http_upgrade;
    }
}
```

---

## Estrutura do projeto

```
gestor-estoque-nt-tef/
├── packages/
│   └── web/
│       ├── src/
│       │   ├── api/          ← Hono API (backend)
│       │   └── web/          ← React frontend
│       ├── dist/             ← Build do frontend (gerado)
│       └── .env              ← Variáveis de ambiente
├── migrate-full.sql          ← Script SQL completo do banco
└── ecosystem.config.cjs      ← Config PM2
```

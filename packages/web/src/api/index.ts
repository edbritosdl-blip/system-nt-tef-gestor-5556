import { Hono } from 'hono';
import { cors } from "hono/cors";
import { auth } from "./auth";
import { authMiddleware } from "./middleware/auth";
import { depositantesRoutes } from "./routes/depositantes";
import { produtosRoutes } from "./routes/produtos";
import { movimentacoesRoutes } from "./routes/movimentacoes";
import { nfesRoutes } from "./routes/nfes";
import { inventariosRoutes } from "./routes/inventarios";
import { posicoesRoutes } from "./routes/posicoes";
import { pedidosRoutes } from "./routes/pedidos";
import { relatoriosRoutes } from "./routes/relatorios";
import { etiquetasRoutes } from "./routes/etiquetas";
import { usuariosRoutes } from "./routes/usuarios";
import { fiscalRoutes } from "./routes/fiscal";
import { certificadosRoutes } from "./routes/certificados";
import { fiscalConfigRoutes } from "./routes/fiscal-config";
import { separacoesRoutes } from "./routes/separacoes";
import { separacoesXmlRoutes } from "./routes/separacoes-xml";
import { devolucoesRoutes } from "./routes/devolucoes";
import { empresasGrupoRoutes } from "./routes/empresas-grupo";
import { solicitacoesRoutes } from "./routes/solicitacoes";
import { roteirizacaoRoutes } from "./routes/roteirizacao";
import { retornoSimbolicoRoutes } from "./routes/retorno-simbolico";
import { perfisRoutes } from "./routes/perfis";
import { checkoutRecebimentoRoutes } from "./routes/checkout-recebimento";
import { cfopsClassificacaoRoutes } from "./routes/cfops-classificacao";
import { tarefasColetorRoutes } from "./routes/tarefas-coletor";
import { aprovacoesColetorRoutes } from "./routes/aprovacoes-coletor";
import { conferenciasRoutes } from "./routes/conferencias";

const app = new Hono()
  .use(cors({ origin: (origin) => origin ?? "*", credentials: true, exposeHeaders: ["set-auth-token"] }))
  .on(["GET", "POST"], "/api/auth/*", (c) => auth.handler(c.req.raw))
  .use(authMiddleware)
  .basePath("api")
  .get('/health', (c) => c.json({ status: 'ok' }, 200))
  .route("/depositantes", depositantesRoutes)
  .route("/produtos", produtosRoutes)
  .route("/movimentacoes", movimentacoesRoutes)
  .route("/nfes", nfesRoutes)
  .route("/inventarios", inventariosRoutes)
  .route("/posicoes", posicoesRoutes)
  .route("/pedidos", pedidosRoutes)
  .route("/relatorios", relatoriosRoutes)
  .route("/etiquetas", etiquetasRoutes)
  .route("/usuarios", usuariosRoutes)
  .route("/fiscal", fiscalRoutes)
  .route("/fiscal-config", fiscalConfigRoutes)
  .route("/certificados", certificadosRoutes)
  .route("/separacoes", separacoesRoutes)
  .route("/separacoes-xml", separacoesXmlRoutes)
  .route("/devolucoes", devolucoesRoutes)
  .route("/empresas-grupo", empresasGrupoRoutes)
  .route("/solicitacoes", solicitacoesRoutes)
  .route("/roteirizacao", roteirizacaoRoutes)
  .route("/retorno-simbolico", retornoSimbolicoRoutes)
  .route("/perfis", perfisRoutes)
  .route("/checkout-recebimento", checkoutRecebimentoRoutes)
  .route("/cfops-classificacao", cfopsClassificacaoRoutes)
  .route("/tarefas-coletor", tarefasColetorRoutes)
  .route("/aprovacoes-coletor", aprovacoesColetorRoutes)
  .route("/conferencias", conferenciasRoutes);

app.onError((err, c) => {
  console.error("[API Error]", err);
  return c.json({ message: err.message ?? "Erro interno do servidor" }, 500);
});

export type AppType = typeof app;
export default app;

import { Route, Switch, Redirect, useLocation } from "wouter";
import { Toaster } from "sonner";
import { authClient } from "./lib/auth";
import { SignInPage } from "./pages/sign-in";
import { DashboardPage } from "./pages/dashboard";
import { ProdutosPage } from "./pages/produtos";
import { EstoquePage } from "./pages/estoque";
import { NfePage } from "./pages/nfe";
import { InventarioPage } from "./pages/inventario";
import { AjustesPage } from "./pages/ajustes";
import { EtiquetasPage } from "./pages/etiquetas";
import { PedidosPage } from "./pages/pedidos";
import { RelatoriosPage } from "./pages/relatorios";
import { ConfigPage } from "./pages/config";
import FiscalPage from "./pages/fiscal";
import CertificadosPage from "./pages/certificados";
import { AppLayout } from "./components/layout";
import { useTheme } from "./hooks/use-theme";
import { SaldoPage } from "./pages/saldo";
import { KardexPage } from "./pages/kardex";
import { SeparacaoPage } from "./pages/separacao";
import { SeparacaoXmlPage } from "./pages/separacao-xml";
import { ConsultaPage } from "./pages/consulta";
import { DevolucaoNfPage } from "./pages/devolucao-nf";
import { RelatorioNfPage } from "./pages/relatorio-nf";
import { RoteirizacaoPage } from "./pages/roteirizacao";
import { CfopsClassificacaoPage } from "./pages/cfops-classificacao";
import { AprovacoesColetorPage } from "./pages/aprovacoes-coletor";

const LOADING = (
  <div className="flex items-center justify-center min-h-screen bg-gray-50 dark:bg-gray-900">
    <div className="flex flex-col items-center gap-3">
      <div className="w-10 h-10 border-4 border-orange-500 border-t-transparent rounded-full animate-spin" />
      <span className="text-gray-500 dark:text-gray-400 text-sm">Carregando...</span>
    </div>
  </div>
);

function ProtectedLayout() {
  const { data: session, isPending } = authClient.useSession();
  const [location] = useLocation();

  if (isPending) return LOADING;
  if (!session) return <Redirect to="/login" />;

  return (
    <AppLayout>
      <Switch>
        <Route path="/" component={DashboardPage} />
        <Route path="/produtos" component={ProdutosPage} />
        <Route path="/estoque" component={EstoquePage} />
        <Route path="/nfe" component={NfePage} />
        <Route path="/inventario" component={InventarioPage} />
        <Route path="/ajustes" component={AjustesPage} />
        <Route path="/etiquetas" component={EtiquetasPage} />
        <Route path="/pedidos" component={PedidosPage} />
        <Route path="/relatorios" component={RelatoriosPage} />
        <Route path="/config" component={ConfigPage} />
        <Route path="/fiscal" component={FiscalPage} />
        <Route path="/certificados" component={CertificadosPage} />
        <Route path="/saldo" component={SaldoPage} />
        <Route path="/kardex" component={KardexPage} />
        <Route path="/separacao" component={SeparacaoPage} />
        <Route path="/separacao/importar-xml" component={SeparacaoXmlPage} />
        <Route path="/consulta" component={ConsultaPage} />
        <Route path="/devolucao-nf" component={DevolucaoNfPage} />
        <Route path="/relatorio-nf" component={RelatorioNfPage} />
        <Route path="/roteirizacao" component={RoteirizacaoPage} />
        <Route path="/cfops-classificacao" component={CfopsClassificacaoPage} />
        <Route path="/aprovacoes-coletor" component={AprovacoesColetorPage} />
        <Route>
          <Redirect to="/" />
        </Route>
      </Switch>
    </AppLayout>
  );
}

export default function App() {
  const { theme } = useTheme();
  return (
    <div className={`notranslate ${theme === "dark" ? "dark" : ""}`} translate="no" style={{ minHeight: "100vh" }}>
      <Toaster richColors position="top-right" />
      <Switch>
        <Route path="/login" component={SignInPage} />
        <Route component={ProtectedLayout} />
      </Switch>
    </div>
  );
}

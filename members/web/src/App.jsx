import { BrowserRouter, Navigate, Route, Routes } from "react-router";
import { SessionProvider, useSession } from "./lib/session";
import { Layout } from "./components/Layout";
import { LoginPage } from "./pages/LoginPage";
import { DemoPage } from "./pages/DemoPage";
import { HomePage } from "./pages/HomePage";

// Pages réservées aux membres connectés
const Protected = ({ children }) => {
  const { member, status, demoEnabled } = useSession();
  if (status === "loading") {
    return (
      <div className="splash" role="status">
        Chargement…
      </div>
    );
  }
  if (!member) return <Navigate to={demoEnabled ? "/demo" : "/connexion"} replace />;
  return children;
};

const MyProfilePlaceholder = () => (
  <section className="card muted-card">
    <h1>Mon profil</h1>
    <p>La modification du profil arrive dans la prochaine version du prototype.</p>
  </section>
);

export const App = () => (
  <SessionProvider>
    <BrowserRouter>
      <Routes>
        <Route path="/connexion" element={<LoginPage />} />
        <Route path="/demo" element={<DemoPage />} />
        <Route
          element={
            <Protected>
              <Layout />
            </Protected>
          }
        >
          <Route index element={<HomePage />} />
          <Route path="moi" element={<MyProfilePlaceholder />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  </SessionProvider>
);

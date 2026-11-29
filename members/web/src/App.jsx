import { BrowserRouter, Navigate, Route, Routes } from "react-router";
import { SessionProvider, useSession } from "./lib/session";
import { Layout } from "./components/Layout";
import { LoginPage } from "./pages/LoginPage";
import { DemoPage } from "./pages/DemoPage";
import { TrombiPage } from "./pages/TrombiPage";
import { MemberPage } from "./pages/MemberPage";
import { MyProfilePage } from "./pages/MyProfilePage";
import { InstrumentsPage } from "./pages/instruments/InstrumentsPage";
import { InstrumentPage } from "./pages/instruments/InstrumentPage";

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

// Pages réservées à une permission (l'API vérifie aussi, ceci évite d'afficher une page vide)
const RequirePermission = ({ permission, children }) => {
  const { can } = useSession();
  return can(permission) ? children : <Navigate to="/" replace />;
};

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
          <Route index element={<TrombiPage />} />
          <Route path="membres/:id" element={<MemberPage />} />
          <Route path="moi" element={<MyProfilePage />} />
          <Route
            path="instruments"
            element={
              <RequirePermission permission="instruments.read">
                <InstrumentsPage />
              </RequirePermission>
            }
          />
          <Route
            path="instruments/:id"
            element={
              <RequirePermission permission="instruments.read">
                <InstrumentPage />
              </RequirePermission>
            }
          />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  </SessionProvider>
);

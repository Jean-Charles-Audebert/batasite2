import { BrowserRouter, Navigate, Route, Routes } from "react-router";
import { SessionProvider, useSession } from "./lib/session";
import { Layout } from "./components/Layout";
import { LoginPage } from "./pages/LoginPage";
import { DemoPage } from "./pages/DemoPage";
import { TrombiPage } from "./pages/TrombiPage";
import { MemberPage } from "./pages/MemberPage";
import { MyProfilePage } from "./pages/MyProfilePage";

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
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  </SessionProvider>
);

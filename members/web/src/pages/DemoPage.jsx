import { useEffect, useState } from "react";
import { Link, Navigate, useNavigate } from "react-router";
import { demoApi } from "../lib/api";
import { Credit } from "../components/Credit";
import { useSession } from "../lib/session";

const CODE_KEY = "membres-demo-code";

/**
 * Prototype : « Essayer en tant que… ». Le code de démonstration est demandé une fois
 * puis gardé pour la session du navigateur, pour passer facilement d'un profil à l'autre.
 */
export const DemoPage = () => {
  const { demoEnabled, demoPublic, demoLogin, status, org } = useSession();
  const navigate = useNavigate();
  const [personas, setPersonas] = useState([]);
  const [code, setCode] = useState(() => {
    try {
      return sessionStorage.getItem(CODE_KEY) || "";
    } catch {
      return "";
    }
  });
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(null);

  useEffect(() => {
    if (demoEnabled) demoApi.personas().then((d) => setPersonas(d.personas)).catch(() => {});
  }, [demoEnabled]);

  if (status === "ready" && !demoEnabled) return <Navigate to="/connexion" replace />;

  const choose = async (persona) => {
    setBusy(persona);
    setError(null);
    try {
      await demoLogin(code, persona);
      try {
        sessionStorage.setItem(CODE_KEY, code);
      } catch {
        // stockage indisponible : il faudra ressaisir le code
      }
      navigate("/");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="auth-screen">
      <div className="auth-card demo-card">
        <img src="/api/brand/logo" alt="" className="auth-logo" width="72" height="72" />
        <h1>{demoPublic ? `${org.name} : essayez l'application` : "Prototype – essayer en tant que…"}</h1>
        <p className="muted">
          {demoPublic
            ? "Choisissez un profil pour découvrir l'application telle que la voit un membre, un meneur ou le bureau. "
            : ""}
          Toutes les données sont <strong>fictives</strong> et remises à zéro {demoPublic ? "chaque nuit" : "régulièrement"}.
        </p>

        {!demoPublic && (
          <>
            <label htmlFor="demo-code">Code de démonstration</label>
            <input
              id="demo-code"
              type="password"
              autoComplete="off"
              value={code}
              onChange={(e) => setCode(e.target.value)}
            />
          </>
        )}

        <p className="form-error" role="alert">
          {error}
        </p>

        <ul className="persona-list">
          {personas.map((p) => (
            <li key={p.key}>
              <button
                type="button"
                className="persona"
                onClick={() => choose(p.key)}
                disabled={(!demoPublic && !code) || Boolean(busy)}
              >
                <strong>{p.label}</strong>
                <span>{p.description}</span>
                {busy === p.key && <span className="muted">Connexion…</span>}
              </button>
            </li>
          ))}
        </ul>

        {!demoPublic && (
          <p className="auth-alt">
            <Link to="/connexion">Connexion avec un compte</Link>
          </p>
        )}
        <Credit />
      </div>
    </div>
  );
};

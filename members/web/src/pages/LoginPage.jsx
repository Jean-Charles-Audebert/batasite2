import { useState } from "react";
import { Link, Navigate } from "react-router";
import { useSession } from "../lib/session";
import { Credit } from "../components/Credit";

const logo = "/api/brand/logo"; // logo de l'organisation, généré par l'API

export const LoginPage = () => {
  const { member, login, demoEnabled, org } = useSession();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  if (member) return <Navigate to="/" replace />;

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await login(email, password);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth-screen">
      <form className="auth-card" onSubmit={submit}>
        <img src={logo} alt={org.name} className="auth-logo" width="96" height="96" />
        <h1>Espace membres</h1>

        <label htmlFor="email">E-mail</label>
        <input
          id="email"
          type="email"
          autoComplete="username"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
        />

        <label htmlFor="password">Mot de passe</label>
        <input
          id="password"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
        />

        <p className="form-error" role="alert">
          {error}
        </p>

        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy ? "Connexion…" : "Se connecter"}
        </button>

        <p className="auth-alt">
          <Link to="/mot-de-passe-oublie">Mot de passe oublié ?</Link>
        </p>

        {demoEnabled && (
          <p className="auth-alt">
            Prototype : <Link to="/demo">essayer avec un profil de démonstration</Link>
          </p>
        )}
        <Credit />
      </form>
    </div>
  );
};

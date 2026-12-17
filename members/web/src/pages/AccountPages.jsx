import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { authApi } from "../lib/api";
import { useSession } from "../lib/session";
const logo = "/api/brand/logo"; // logo de l'organisation, généré par l'API

/**
 * /activer?jeton=… : choisir son mot de passe (invitation ou mot de passe oublié), puis connexion directe.
 */
export const ActivatePage = () => {
  const [params] = useSearchParams();
  const token = params.get("jeton") || "";
  const navigate = useNavigate();
  const { reload, org } = useSession();
  const [info, setInfo] = useState(null);
  const [error, setError] = useState(null);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    authApi
      .tokenInfo(token)
      .then(setInfo)
      .catch((err) => setError(err.message));
  }, [token]);

  const submit = async (e) => {
    e.preventDefault();
    if (password !== confirm) {
      setError("Les deux mots de passe ne correspondent pas");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await authApi.activate(token, password);
      await reload();
      navigate("/", { replace: true });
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
        {info ? (
          <>
            <h1>{info.purpose === "invitation" ? `Bienvenue ${info.firstName} !` : `Bonjour ${info.firstName}`}</h1>
            <p className="muted">Choisissez votre mot de passe (10 caractères minimum).</p>
            <label htmlFor="pw1">Mot de passe</label>
            <input id="pw1" type="password" autoComplete="new-password" minLength={10} value={password} onChange={(e) => setPassword(e.target.value)} required />
            <label htmlFor="pw2">Confirmation</label>
            <input id="pw2" type="password" autoComplete="new-password" minLength={10} value={confirm} onChange={(e) => setConfirm(e.target.value)} required />
            <p className="form-error" role="alert">
              {error}
            </p>
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {busy ? "Enregistrement…" : "Valider et me connecter"}
            </button>
          </>
        ) : (
          <>
            <h1>Lien de connexion</h1>
            <p className="form-error" role="alert">
              {error || "Vérification du lien…"}
            </p>
            {error && (
              <p className="auth-alt">
                <Link to="/mot-de-passe-oublie">Recevoir un nouveau lien</Link>
              </p>
            )}
          </>
        )}
      </form>
    </div>
  );
};

/**
 * /mot-de-passe-oublie : recevoir un lien par e-mail (réponse identique que le compte existe ou non).
 */
export const ForgotPage = () => {
  const { org } = useSession();
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      setMessage((await authApi.forgot(email)).message);
    } catch (err) {
      setMessage(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth-screen">
      <form className="auth-card" onSubmit={submit}>
        <img src={logo} alt={org.name} className="auth-logo" width="96" height="96" />
        <h1>Mot de passe oublié</h1>
        {message ? (
          <p role="status">{message}</p>
        ) : (
          <>
            <label htmlFor="fp-email">Votre e-mail</label>
            <input id="fp-email" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required />
            <div className="form-actions">
              <button type="submit" className="btn btn-primary" disabled={busy}>
                Recevoir un lien
              </button>
            </div>
          </>
        )}
        <p className="auth-alt">
          <Link to="/connexion">Retour à la connexion</Link>
        </p>
      </form>
    </div>
  );
};

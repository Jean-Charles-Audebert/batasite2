import { useEffect, useState } from "react";
import { Link } from "react-router";
import { calendarApi } from "../../lib/api";

/**
 * Abonnement à l'agenda depuis Google Agenda, l'iPhone, Outlook… : lien personnel, montré une seule fois
 * à sa création (il n'est pas conservé en clair). En créer un nouveau désactive l'ancien.
 */
export const CalendarSubscribePage = () => {
  const [active, setActive] = useState(null);
  const [url, setUrl] = useState(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    calendarApi
      .status()
      .then((d) => setActive(d.active))
      .catch((err) => setError(err.message));
  }, []);

  const run = (action) => async () => {
    setError(null);
    setCopied(false);
    try {
      const d = await action();
      setActive(d.active);
      setUrl(d.url || null);
    } catch (err) {
      setError(err.message);
    }
  };
  const copy = async () => {
    await navigator.clipboard.writeText(url);
    setCopied(true);
  };

  return (
    <section>
      <Link to="/agenda" className="back-link">
        ← Agenda
      </Link>
      <h1>S'abonner à l'agenda</h1>
      <p className="muted">
        Les événements de l'association apparaissent dans l'agenda de votre téléphone et se mettent à jour tout seuls (en quelques heures
        selon l'application). Les répétitions annulées y sont barrées ou retirées.
      </p>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}

      {url && (
        <div className="card">
          <h2>Votre lien personnel</h2>
          <input readOnly value={url} aria-label="Lien d'abonnement" onFocus={(e) => e.target.select()} />
          <div className="form-actions">
            <a className="btn btn-primary" href={url.replace(/^https?:/, "webcal:")}>
              Ouvrir dans mon agenda
            </a>
            <button type="button" className="btn btn-secondary" onClick={copy}>
              {copied ? "Copié ✓" : "Copier le lien"}
            </button>
          </div>
          <p className="muted small">Ce lien n'est affiché qu'une fois : gardez-le pour vous, il donne accès à l'agenda sans mot de passe.</p>
          <ul className="small help-list">
            <li>
              <strong>iPhone, Mac</strong> : « Ouvrir dans mon agenda », puis « S'abonner ».
            </li>
            <li>
              <strong>Google Agenda</strong> : sur ordinateur, « Autres agendas », « + », « À partir de l'URL », puis collez le lien.
            </li>
            <li>
              <strong>Outlook</strong> : « Ajouter un calendrier », « S'abonner à partir du web », puis collez le lien.
            </li>
          </ul>
        </div>
      )}

      {active !== null && (
        <div className="card">
          {active && !url && <p>Votre lien d'abonnement est actif. Si vous l'avez perdu, créez-en un nouveau : l'ancien cessera de fonctionner.</p>}
          {!active && <p>Vous n'avez pas de lien d'abonnement.</p>}
          <div className="form-actions">
            <button type="button" className={`btn ${active ? "btn-secondary" : "btn-primary"}`} onClick={run(calendarApi.create)}>
              {active ? "Créer un nouveau lien" : "Créer mon lien"}
            </button>
            {active && (
              <button type="button" className="btn btn-ghost" onClick={run(calendarApi.remove)}>
                Désactiver
              </button>
            )}
          </div>
        </div>
      )}
    </section>
  );
};

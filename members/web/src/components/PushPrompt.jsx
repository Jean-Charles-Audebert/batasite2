import { useEffect, useState } from "react";
import { Link } from "react-router";
import { currentSubscription, enablePush, pushPermission, pushSupport } from "../lib/push";

const DISMISSED_KEY = "push-prompt-dismissed-at";
const PAUSE_DAYS = 30;

const recentlyDismissed = () => Number(localStorage.getItem(DISMISSED_KEY) || 0) > Date.now() - PAUSE_DAYS * 86400000;

/**
 * Invitation à activer les notifications push, au bon moment : juste après avoir répondu à un événement.
 * Pas montrée si elles sont déjà activées, refusées, ou écartées il y a moins de 30 jours.
 */
export const PushPrompt = () => {
  const support = pushSupport();
  // Sur iPhone sans l'appli installée : l'aide s'affiche d'emblée ; ailleurs, seulement si pas encore abonné
  const [visible, setVisible] = useState(() => support === "ios-install" && !recentlyDismissed());
  const [error, setError] = useState(null);

  useEffect(() => {
    if (recentlyDismissed() || support !== "ok" || pushPermission() !== "default") return;
    currentSubscription()
      .then((s) => setVisible(!s))
      .catch(() => {});
  }, [support]);

  if (!visible) return null;
  const later = () => {
    localStorage.setItem(DISMISSED_KEY, String(Date.now()));
    setVisible(false);
  };
  const enable = async () => {
    try {
      await enablePush();
      setVisible(false);
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div className="card push-prompt" role="region" aria-label="Notifications">
      <p>
        <strong>Être prévenu sur ce téléphone ?</strong> Nouveaux événements et relances avant la date limite, même l'appli
        fermée.
      </p>
      {support === "ios-install" ? (
        <p className="small">
          Sur iPhone, ajoutez d'abord l'appli à l'écran d'accueil : <Link to="/moi#notifications">voir comment</Link>.
        </p>
      ) : (
        error && (
          <p className="form-error small" role="alert">
            {error}
          </p>
        )
      )}
      <div className="form-actions start">
        {support === "ok" && (
          <button type="button" className="btn btn-primary btn-small" onClick={enable}>
            Activer
          </button>
        )}
        <button type="button" className="btn btn-ghost btn-small" onClick={later}>
          Plus tard
        </button>
      </div>
    </div>
  );
};

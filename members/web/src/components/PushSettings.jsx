import { useEffect, useRef, useState } from "react";
import { currentSubscription, disablePush, enablePush, pushPermission, pushSupport, testPush } from "../lib/push";

// Aide pour l'iPhone : les notifications n'y marchent que depuis l'appli ajoutée à l'écran d'accueil
export const IosInstallHelp = () => (
  <ol className="small help-list">
    <li>Ouvrez cette page dans Safari.</li>
    <li>Touchez le bouton Partager (le carré avec une flèche vers le haut).</li>
    <li>Choisissez « Sur l'écran d'accueil », puis « Ajouter ».</li>
    <li>Ouvrez l'appli depuis sa nouvelle icône et revenez ici pour activer les notifications.</li>
  </ol>
);

/**
 * Notifications push sur cet appareil : état, activation, essai et désactivation.
 */
export const PushSettings = () => {
  const support = pushSupport();
  const [enabled, setEnabled] = useState(null);
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);
  const ref = useRef(null);

  // Arrivée depuis l'invitation (lien « voir comment ») : on amène l'aide à l'écran
  useEffect(() => {
    if (window.location.hash === "#notifications") ref.current?.scrollIntoView({ block: "start" });
  }, []);

  useEffect(() => {
    if (support !== "ok") return;
    currentSubscription()
      .then((s) => setEnabled(Boolean(s) && pushPermission() === "granted"))
      .catch(() => setEnabled(false));
  }, [support]);

  const run = (action, done) => async () => {
    setBusy(true);
    setMessage(null);
    try {
      await action();
      done();
    } catch (err) {
      setMessage(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="push-settings" ref={ref}>
      <h3 className="small">Sur ce téléphone</h3>
      {support === "unsupported" && <p className="muted small">Ce navigateur ne prend pas en charge les notifications.</p>}
      {support === "ios-install" && (
        <>
          <p className="small">Sur iPhone, les notifications ne marchent qu'avec l'appli ajoutée à l'écran d'accueil :</p>
          <IosInstallHelp />
        </>
      )}
      {support === "ok" && pushPermission() === "denied" && (
        <p className="small">
          Les notifications sont bloquées pour ce site. Autorisez-les dans les réglages du navigateur (le cadenas à côté de
          l'adresse), puis revenez ici.
        </p>
      )}
      {support === "ok" && pushPermission() !== "denied" && enabled !== null && (
        <>
          <p className="small">
            {enabled
              ? "Activées : vous êtes prévenu ici, même l'appli fermée."
              : "Recevez ici les nouveaux événements, les relances et les réparations, même l'appli fermée."}
          </p>
          <div className="form-actions start">
            {enabled ? (
              <>
                <button
                  type="button"
                  className="btn btn-secondary btn-small"
                  disabled={busy}
                  onClick={run(testPush, () => setMessage("Essai envoyé : la notification arrive dans quelques secondes."))}
                >
                  Envoyer un essai
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-small"
                  disabled={busy}
                  onClick={run(disablePush, () => setEnabled(false))}
                >
                  Désactiver
                </button>
              </>
            ) : (
              <button
                type="button"
                className="btn btn-primary btn-small"
                disabled={busy}
                onClick={run(enablePush, () => setEnabled(true))}
              >
                Activer les notifications
              </button>
            )}
          </div>
        </>
      )}
      {message && (
        <p className="small" role="status">
          {message}
        </p>
      )}
    </div>
  );
};

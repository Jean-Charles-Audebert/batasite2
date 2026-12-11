import { useEffect, useState } from "react";
import { syncPending } from "../lib/api";
import { pending, subscribe } from "../lib/offline";

/**
 * Bandeau de synchronisation : signale le mode hors ligne et les actions en attente, les envoie au retour du réseau
 * (et à l'ouverture de l'application), puis indique celles que le serveur a refusées.
 */
export const SyncBanner = () => {
  const [online, setOnline] = useState(navigator.onLine);
  const [queue, setQueue] = useState([]);
  const [failures, setFailures] = useState([]);

  useEffect(() => {
    const sync = () => syncPending().then((failed) => failed.length && setFailures(failed));
    const goOnline = () => {
      setOnline(true);
      sync();
    };
    const goOffline = () => setOnline(false);
    window.addEventListener("online", goOnline);
    window.addEventListener("offline", goOffline);
    pending().then(setQueue);
    if (navigator.onLine) sync();
    const unsubscribe = subscribe(setQueue);
    return () => {
      window.removeEventListener("online", goOnline);
      window.removeEventListener("offline", goOffline);
      unsubscribe();
    };
  }, []);

  if (online && !queue.length && !failures.length) return null;
  return (
    <div className="sync-banner" role="status">
      {!online && <strong>Hors ligne. </strong>}
      {queue.length > 0 &&
        `${queue.length} modification${queue.length > 1 ? "s" : ""} en attente d'envoi${online ? "…" : " au retour du réseau."}`}
      {!online && !queue.length && "Les pages déjà ouvertes restent consultables."}
      {failures.map((f) => (
        <p key={f.label + f.message} className="small">
          Non envoyé ({f.label}) : {f.message}
        </p>
      ))}
      {failures.length > 0 && (
        <button type="button" className="btn btn-ghost btn-small" onClick={() => setFailures([])}>
          OK
        </button>
      )}
    </div>
  );
};

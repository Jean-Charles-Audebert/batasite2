import { useEffect, useState } from "react";
import { Link, useOutletContext } from "react-router";
import { notificationsApi } from "../lib/api";
import { useSession } from "../lib/session";

const formatWhen = (d) =>
  new Date(d).toLocaleString("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/**
 * Notifications de l'application. En démo, affiche aussi les e-mails qui auraient été envoyés.
 */
export const NotificationsPage = () => {
  const { demoEnabled } = useSession();
  const { refreshUnread: onChange } = useOutletContext() || {};
  const [data, setData] = useState(null);
  const [emails, setEmails] = useState([]);

  const load = () =>
    notificationsApi.list().then((d) => {
      setData(d);
      onChange?.();
    });

  useEffect(() => {
    notificationsApi.list().then((d) => {
      setData(d);
      onChange?.();
    });
    if (demoEnabled) notificationsApi.demoEmails().then((d) => setEmails(d.emails)).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [demoEnabled]);

  if (!data) return <p className="muted" role="status">Chargement…</p>;

  return (
    <section className="notifications">
      <div className="page-head">
        <h1>Notifications</h1>
        {data.unread > 0 && (
          <button type="button" className="btn btn-ghost" onClick={async () => { await notificationsApi.readAll(); await load(); }}>
            Tout marquer comme lu
          </button>
        )}
      </div>

      {!data.notifications.length && <p className="muted empty">Aucune notification.</p>}
      <ul className="notif-list">
        {data.notifications.map((n) => (
          <li key={n.id} className={n.read ? "" : "unread"}>
            <Link to={n.link || "#"} onClick={() => !n.read && notificationsApi.read(n.id).then(onChange)}>
              <strong>{n.title}</strong>
              {n.body && <span className="muted small">{n.body}</span>}
              <span className="muted small">{formatWhen(n.createdAt)}</span>
            </Link>
          </li>
        ))}
      </ul>

      {demoEnabled && (
        <div className="card demo-inbox">
          <h2>📬 Boîte de réception de démonstration</h2>
          <p className="muted small">
            En démo, aucun e-mail n'est réellement envoyé. Voici ceux que vous auriez reçus, selon votre réglage
            dans votre profil (votre photo, en haut).
          </p>
          {!emails.length && <p className="muted">Aucun e-mail.</p>}
          {emails.map((e) => (
            <details key={e.id} className="demo-mail">
              <summary>
                <strong>{e.subject}</strong> <span className="muted small">· {formatWhen(e.createdAt)}</span>{" "}
                {e.status === "differe" && (
                  <span className="chip repair-pris_en_charge">Partira le {formatWhen(e.scheduledAt)} si non lue</span>
                )}
                {e.status === "annule" && <span className="chip chip-off">Non envoyé : lue à temps</span>}
              </summary>
              <pre>{e.body}</pre>
            </details>
          ))}
        </div>
      )}
    </section>
  );
};

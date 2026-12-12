import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router";
import { Avatar } from "../../components/Identity";
import { adminApi } from "../../lib/api";
import { AdminBack } from "./AdminBack";
import { ACTIONS, DOMAINS, readableDetails, targetLink } from "./auditLabels";

const when = (at) =>
  new Date(at).toLocaleString("fr-FR", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

const Target = ({ target }) => {
  if (!target) return null;
  const label = target.label || `n° ${target.id}`;
  const link = target.label && targetLink(target);
  return link ? <Link to={link}>{label}</Link> : <strong>{label}</strong>;
};

const Entry = ({ entry, onActor }) => {
  const details = readableDetails(entry.details, Boolean(entry.target?.label));
  return (
    <li className="audit-entry">
      {entry.actor ? (
        <Avatar member={{ ...entry.actor, nickname: entry.actor.displayName }} size={32} />
      ) : (
        <span className="audit-system">⚙️</span>
      )}
      <div>
        <p>
          {entry.actor ? (
            <button
              type="button"
              className="audit-actor"
              title="Voir ses seules modifications"
              onClick={() => onActor(entry.actor)}
            >
              {entry.actor.displayName}
            </button>
          ) : (
            "Système"
          )}{" "}
          {ACTIONS[entry.action] || entry.action} <Target target={entry.target} />
        </p>
        <p className="muted small">
          {when(entry.at)}
          {details && ` · ${details}`}
        </p>
      </div>
    </li>
  );
};

/**
 * Journal des modifications (admin du site) : qui a fait quoi, quand, du plus récent au plus ancien. Filtres par
 * domaine et par auteur (un clic sur son nom) ; les plus anciennes se chargent à la demande.
 */
export const AuditLogPage = () => {
  const [domain, setDomain] = useState("");
  const [actor, setActor] = useState(null);
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);

  const load = useCallback(
    (before) =>
      adminApi
        .auditLog({ domaine: domain || undefined, membre: actor?.id, avant: before })
        .then((page) => setData((current) => (before ? { ...page, entries: [...current.entries, ...page.entries] } : page)))
        .catch((err) => setError(err.message)),
    [domain, actor],
  );
  useEffect(() => {
    load();
  }, [load]);

  return (
    <section>
      <AdminBack />
      <h1>Journal des modifications</h1>
      <div className="filters">
        <label htmlFor="audit-domain">Domaine</label>
        <select id="audit-domain" value={domain} onChange={(e) => setDomain(e.target.value)}>
          <option value="">Tous</option>
          {data?.domains.map((d) => (
            <option key={d} value={d}>
              {DOMAINS[d] || d}
            </option>
          ))}
        </select>
        {actor && (
          <button type="button" className="btn btn-ghost btn-small" onClick={() => setActor(null)}>
            {actor.displayName} ✕
          </button>
        )}
      </div>
      {error && <p className="form-error">{error}</p>}
      {!data && !error && <p className="muted">Chargement…</p>}
      {data && (
        <>
          <ul className="audit-list card">
            {data.entries.map((e) => (
              <Entry key={e.id} entry={e} onActor={setActor} />
            ))}
          </ul>
          {!data.entries.length && <p className="muted">Aucune modification.</p>}
          {data.more && (
            <button type="button" className="btn btn-secondary" onClick={() => load(data.entries.at(-1).id)}>
              Plus anciennes
            </button>
          )}
        </>
      )}
    </section>
  );
};

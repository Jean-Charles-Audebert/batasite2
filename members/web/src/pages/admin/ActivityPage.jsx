import { useCallback, useEffect, useState } from "react";
import { Link, Navigate, useParams } from "react-router";
import { Avatar } from "../../components/Identity";
import { adminApi } from "../../lib/api";
import { AdminBack } from "./AdminBack";
import { when } from "./auditLabels";
import { JournalNav } from "./JournalNav";

// Rubriques de l'appli, d'après le début de l'adresse d'une page vue
const SECTIONS = {
  "": "Trombinoscope",
  membres: "Fiche d'un membre",
  moi: "Mon profil",
  agenda: "Agenda",
  instruments: "Instruments",
  signaler: "Signalement",
  reparations: "Réparations",
  lumieres: "Lumières",
  costumes: "Costumes",
  notifications: "Notifications",
  gestion: "Gestion",
};

const pageLabel = (path) => {
  const [section, ...rest] = path.split("/").filter(Boolean);
  return [SECTIONS[section ?? ""] || section, ...rest].join(" › ");
};

// Ce que dit chaque ligne, selon la vue
const describe = {
  connexions: (e) =>
    e.kind === "echec" ? (
      <>
        <span className="audit-failed">connexion refusée</span> ({e.detail.reason})
      </>
    ) : (
      <>connexion réussie{e.detail.via !== "mot de passe" && ` (${e.detail.via})`}</>
    ),
  parcours: (e) => (
    <>
      a ouvert <Link to={e.path}>{pageLabel(e.path)}</Link>
    </>
  ),
  erreurs: (e) => (
    <>
      {e.detail.source === "api" ? `erreur de l'API (${e.detail.method} ${e.path})` : `erreur du navigateur sur ${e.path}`}
      <span className="audit-error">{e.detail.message}</span>
    </>
  ),
};

const MISSING = { connexions: "Visiteur", parcours: "Membre supprimé", erreurs: "Visiteur" };

const Entry = ({ entry, view, onMember }) => (
  <li className="audit-entry">
    {entry.member ? (
      <Avatar member={{ ...entry.member, nickname: entry.member.displayName }} size={32} />
    ) : (
      <span className="audit-system">{view === "erreurs" ? "⚠️" : "❔"}</span>
    )}
    <div>
      <p>
        {entry.member ? (
          <button type="button" className="audit-actor" title="Voir sa seule activité" onClick={() => onMember(entry.member)}>
            {entry.member.displayName}
          </button>
        ) : (
          <strong>{MISSING[view]}</strong>
        )}{" "}
        {describe[view](entry)}
      </p>
      <p className="muted small">
        {when(entry.at)}
        {entry.detail?.device && ` · ${entry.detail.device}`}
      </p>
    </div>
  </li>
);

const EMPTY = { connexions: "Aucune connexion.", parcours: "Aucune page vue.", erreurs: "Aucune erreur. 🎉" };

/**
 * Journal d'activité (admin du site) : connexions, parcours (pages vues) ou erreurs, du plus récent au plus ancien.
 * Un clic sur un nom ne garde que son activité ; les plus anciennes se chargent à la demande.
 */
const ActivityView = ({ view }) => {
  const [member, setMember] = useState(null);
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);

  const load = useCallback(
    (before) =>
      adminApi
        .activity({ vue: view, membre: member?.id, avant: before })
        .then((page) => setData((current) => (before ? { ...page, entries: [...current.entries, ...page.entries] } : page)))
        .catch((err) => setError(err.message)),
    [view, member],
  );
  useEffect(() => {
    load();
  }, [load]);

  return (
    <section>
      <AdminBack />
      <h1>Journal</h1>
      <JournalNav />
      <p className="muted small">Conservé 90 jours, puis effacé.</p>
      {member && (
        <div className="filters">
          <button type="button" className="btn btn-ghost btn-small" onClick={() => setMember(null)}>
            {member.displayName} ✕
          </button>
        </div>
      )}
      {error && <p className="form-error">{error}</p>}
      {!data && !error && <p className="muted">Chargement…</p>}
      {data && (
        <>
          <ul className="audit-list card">
            {data.entries.map((e) => (
              <Entry key={e.id} entry={e} view={view} onMember={setMember} />
            ))}
          </ul>
          {!data.entries.length && <p className="muted">{EMPTY[view]}</p>}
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

// Une vue neuve à chaque onglet, pour ne jamais afficher les lignes d'une vue avec le texte d'une autre
export const ActivityPage = () => {
  const { view } = useParams();
  return describe[view] ? <ActivityView key={view} view={view} /> : <Navigate to="/gestion/journal" replace />;
};

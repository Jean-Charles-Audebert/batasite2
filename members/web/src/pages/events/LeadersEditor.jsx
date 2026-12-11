import { useEffect, useState } from "react";
import { eventsApi, membersApi } from "../../lib/api";
import { Avatar } from "../../components/Identity";

const isMeneur = (m) => m.roles.some((r) => r.key === "meneur");
const sameLeader = (a, b) => (a.userId ? a.userId === b.userId : a.name === b.name);

/**
 * Choix des meneurs d'un événement : les meneurs de l'association en un clic,
 * un autre membre par recherche, ou un nom libre (personne extérieure).
 */
export const LeadersEditor = ({ event, onSaved, onCancel }) => {
  const [members, setMembers] = useState([]);
  const [chosen, setChosen] = useState(event.leaders);
  const [query, setQuery] = useState("");
  const [freeName, setFreeName] = useState("");
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    membersApi.trombinoscope().then((d) => setMembers(d.members));
  }, []);

  const toggle = (leader) =>
    setChosen((list) => (list.some((l) => sameLeader(l, leader)) ? list.filter((l) => !sameLeader(l, leader)) : [...list, leader]));
  const asLeader = (m) => ({ userId: m.id, displayName: m.displayName, avatarPath: m.avatarPath, firstName: m.firstName, lastName: m.lastName, nickname: m.nickname });

  const addFreeName = () => {
    const name = freeName.trim();
    if (name && !chosen.some((l) => l.name === name)) setChosen([...chosen, { name }]);
    setFreeName("");
  };

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const leaders = chosen.map((l) => (l.userId ? { userId: l.userId } : { name: l.name }));
      onSaved((await eventsApi.setLeaders(event.id, leaders)).event);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  const q = query.trim().toLowerCase();
  const others = q
    ? members.filter((m) => !isMeneur(m) && `${m.displayName} ${m.firstName} ${m.lastName}`.toLowerCase().includes(q)).slice(0, 8)
    : [];

  return (
    <div className="card leaders-editor">
      <h2>Meneurs</h2>
      <ul className="leader-chosen">
        {chosen.length === 0 && <li className="muted small">Aucun meneur choisi.</li>}
        {chosen.map((l) => (
          <li key={l.userId || l.name}>
            {l.userId ? <Avatar member={l} size={28} /> : <span aria-hidden="true">👤</span>}
            <span>{l.displayName || l.name}</span>
            <button type="button" className="btn btn-ghost btn-small" onClick={() => toggle(l)} aria-label={`Retirer ${l.displayName || l.name}`}>
              ✕
            </button>
          </li>
        ))}
      </ul>

      <h3 className="small">Meneurs de l'association</h3>
      <div className="leader-choices">
        {members.filter(isMeneur).map((m) => (
          <label key={m.id} className="check">
            <input type="checkbox" checked={chosen.some((l) => l.userId === m.id)} onChange={() => toggle(asLeader(m))} /> {m.displayName}
          </label>
        ))}
      </div>

      <label htmlFor="le-search">Autre membre</label>
      <input id="le-search" type="search" placeholder="Rechercher un membre…" value={query} onChange={(e) => setQuery(e.target.value)} />
      <ul className="pick-list">
        {others.map((m) => (
          <li key={m.id}>
            <button type="button" className="pick" onClick={() => toggle(asLeader(m))}>
              <Avatar member={m} size={28} />
              <span>{m.displayName}</span>
            </button>
          </li>
        ))}
      </ul>

      <label htmlFor="le-free">Personne extérieure</label>
      <div className="inline-field">
        <input id="le-free" value={freeName} maxLength={80} onChange={(e) => setFreeName(e.target.value)} placeholder="Nom de la personne" />
        <button type="button" className="btn btn-secondary btn-small" onClick={addFreeName}>
          Ajouter
        </button>
      </div>

      <p className="form-error" role="alert">
        {error}
      </p>
      <div className="form-actions end">
        <button type="button" className="btn btn-ghost" onClick={onCancel} disabled={busy}>
          Annuler
        </button>
        <button type="button" className="btn btn-primary" onClick={save} disabled={busy}>
          Enregistrer
        </button>
      </div>
    </div>
  );
};

import { useEffect, useState } from "react";
import { eventsApi, membersApi } from "../../lib/api";
import { Avatar } from "../../components/Identity";

const ACCOMPANY = "accompagne";

// Valeur du choix d'un membre : "", "absent", "accompagne" ou "present:<pupitre>" (pupitre vide = non précisé)
const valuesOf = (responses) =>
  new Map([
    ...responses.present.map((p) => [p.userId, `present:${p.pupitre || ""}`]),
    ...responses.accompanists.map((p) => [p.userId, ACCOMPANY]),
    ...responses.absent.map((p) => [p.userId, "absent"]),
  ]);

const toCorrection = (value) => {
  if (!value) return { answer: null };
  if (value === "absent") return { answer: "absent" };
  if (value === ACCOMPANY) return { answer: "present", accompanies: true };
  return { answer: "present", pupitre: value.slice("present:".length) || null };
};

/**
 * Correction des présences par les meneurs et le bureau, sans faire l'appel : chaque choix est enregistré aussitôt.
 */
export const AttendanceEditor = ({ event, responses, pupitres, onChange, onClose }) => {
  const [members, setMembers] = useState([]);
  const [query, setQuery] = useState("");
  const [saving, setSaving] = useState(null);
  const [error, setError] = useState(null);
  const values = valuesOf(responses);

  useEffect(() => {
    membersApi.trombinoscope().then((d) => setMembers(d.members));
  }, []);

  const save = async (userId, value) => {
    setSaving(userId);
    setError(null);
    try {
      onChange((await eventsApi.correctResponse(event.id, userId, toCorrection(value))).responses);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(null);
    }
  };

  const q = query.trim().toLowerCase();
  const shown = members.filter((m) => !q || `${m.displayName} ${m.firstName} ${m.lastName}`.toLowerCase().includes(q));
  const options = [
    ["", "— Pas de réponse"],
    ["absent", "Absent"],
    ...pupitres.map((p) => [`present:${p.key}`, `Présent · ${p.label}`]),
    ["present:", "Présent · pupitre non précisé"],
    ...(event.kind === "prestation" ? [[ACCOMPANY, "Accompagne, sans jouer"]] : []),
  ];

  return (
    <div className="card">
      <h2>Corriger les présences</h2>
      <p className="muted small">Chaque choix est enregistré aussitôt. Le commentaire éventuel du membre est conservé.</p>
      <input type="search" aria-label="Rechercher un membre" placeholder="Rechercher un membre…" value={query} onChange={(e) => setQuery(e.target.value)} />
      <p className="form-error" role="alert">
        {error}
      </p>
      <ul className="attendance-list">
        {shown.map((m) => (
          <li key={m.id}>
            <span className="leader">
              <Avatar member={m} size={28} /> {m.displayName}
            </span>
            <select
              aria-label={`Présence de ${m.displayName}`}
              value={values.get(m.id) || ""}
              onChange={(e) => save(m.id, e.target.value)}
              disabled={saving === m.id}
            >
              {options.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </li>
        ))}
      </ul>
      <div className="form-actions end">
        <button type="button" className="btn btn-primary" onClick={onClose}>
          Terminé
        </button>
      </div>
    </div>
  );
};

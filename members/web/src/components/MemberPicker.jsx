import { useEffect, useMemo, useState } from "react";
import { membersApi } from "../lib/api";
import { Avatar } from "./Identity";

const normalize = (s) =>
  String(s || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

/**
 * Choix d'un membre actif (recherche par nom ou surnom).
 */
export const MemberPicker = ({ onPick, disabled, hint }) => {
  const [members, setMembers] = useState([]);
  const [query, setQuery] = useState("");

  useEffect(() => {
    membersApi.trombinoscope().then((d) => setMembers(d.members));
  }, []);

  const list = useMemo(() => {
    const q = normalize(query.trim());
    return members
      .filter((m) => !q || normalize(`${m.displayName} ${m.firstName} ${m.lastName}`).includes(q))
      .slice(0, 30);
  }, [members, query]);

  return (
    <div className="member-picker">
      <input
        type="search"
        placeholder="Rechercher un membre…"
        aria-label="Rechercher un membre"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        autoFocus
      />
      <ul className="pick-list">
        {list.map((m) => (
          <li key={m.id}>
            <button type="button" className="pick" onClick={() => onPick(m)} disabled={disabled}>
              <Avatar member={m} size={32} />
              <span>{m.displayName}</span>
              <span className="muted small">{hint ? hint(m) : m.instrumentCode || ""}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
};

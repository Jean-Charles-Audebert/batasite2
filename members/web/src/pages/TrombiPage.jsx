import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router";
import { membersApi } from "../lib/api";
import { daysUntilBirthday, formatBirthday } from "../lib/dates";
import { Avatar, MemberBadges } from "../components/Identity";

// Recherche insensible aux accents et à la casse
const normalize = (s) =>
  String(s || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

const MemberCard = ({ m }) => (
  <li>
    <Link to={`/membres/${m.id}`} className={`trombi-card ${m.isMe ? "is-me" : ""}`}>
      <Avatar member={m} size={76} />
      <span className="trombi-name">{m.displayName}</span>
      <MemberBadges member={m} compact />
    </Link>
  </li>
);

/**
 * Accueil : trombinoscope des membres actifs, rangés par pupitre (instrument principal).
 */
export const TrombiPage = () => {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [query, setQuery] = useState("");

  useEffect(() => {
    membersApi.trombinoscope().then(setData).catch((err) => setError(err.message));
  }, []);

  const filtered = useMemo(() => {
    if (!data) return [];
    const q = normalize(query.trim());
    if (!q) return data.members;
    return data.members.filter((m) =>
      normalize(`${m.displayName} ${m.firstName} ${m.lastName} ${m.nickname || ""}`).includes(q)
    );
  }, [data, query]);

  // Anniversaires des 7 prochains jours
  const birthdays = useMemo(() => {
    if (!data) return [];
    return data.members
      .filter((m) => m.birthday && daysUntilBirthday(m.birthday) <= 7)
      .sort((a, b) => daysUntilBirthday(a.birthday) - daysUntilBirthday(b.birthday));
  }, [data]);

  if (error) return <p className="form-error">{error}</p>;
  if (!data) return <p className="muted" role="status">Chargement du trombinoscope…</p>;

  const sections = [
    ...data.pupitres.map((p) => ({ key: p.key, label: p.label, members: filtered.filter((m) => m.pupitre === p.key) })),
    { key: "aucun", label: "Sans instrument", members: filtered.filter((m) => !m.pupitre) },
  ].filter((s) => s.members.length);

  return (
    <section className="trombi">
      {birthdays.length > 0 && !query && (
        <aside className="birthdays" aria-label="Anniversaires de la semaine">
          <span aria-hidden="true">🎂</span>
          <ul>
            {birthdays.map((m) => {
              const days = daysUntilBirthday(m.birthday);
              return (
                <li key={m.id}>
                  <Link to={`/membres/${m.id}`}>{m.displayName}</Link>{" "}
                  <span className="muted">
                    {days === 0 ? "aujourd'hui !" : days === 1 ? "demain" : formatBirthday(m.birthday)}
                  </span>
                </li>
              );
            })}
          </ul>
        </aside>
      )}

      <div className="trombi-search">
        <label htmlFor="trombi-q" className="sr-only">
          Rechercher un membre
        </label>
        <input
          id="trombi-q"
          type="search"
          placeholder="Rechercher un nom ou un surnom…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <span className="muted">{filtered.length} membre(s)</span>
      </div>

      {sections.length === 0 && <p className="muted">Aucun membre ne correspond à « {query} ».</p>}

      {sections.map((s) => (
        <section key={s.key} className="pupitre" aria-labelledby={`pupitre-${s.key}`}>
          <h2 id={`pupitre-${s.key}`}>
            {s.label} <span className="pupitre-count">{s.members.length}</span>
          </h2>
          <ul className="trombi-grid">
            {s.members.map((m) => (
              <MemberCard key={m.id} m={m} />
            ))}
          </ul>
        </section>
      ))}
    </section>
  );
};

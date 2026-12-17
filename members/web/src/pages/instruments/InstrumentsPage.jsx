import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router";
import { instrumentsApi } from "../../lib/api";
import { useOrganisation, useSession } from "../../lib/session";
import { Avatar } from "../../components/Identity";
import { InstrumentForm } from "./InstrumentForm";
import { AdminBack } from "../admin/AdminBack";

const normalize = (s) =>
  String(s || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

const STATUS_FILTERS = [
  { key: "tous", label: "Tous" },
  { key: "dispo", label: "Dispo" },
  { key: "attribue", label: "Attribués" },
  { key: "reparer", label: "À réparer" },
  { key: "hors", label: "Hors service" },
];

// Étiquettes d'un instrument (lumière, sticker, personnel)
export const InstrumentTags = ({ i }) => (
  <span className="tags">
    {i.needsRepair && <span className="tag tag-repair">🔧 À réparer</span>}
    {i.hasLight && <span className="tag" title="Avec lumière">💡 Lumière</span>}
    {i.hasSticker && <span className="tag" title="Avec sticker">Sticker</span>}
    {i.isPersonal && <span className="tag tag-perso">Perso</span>}
  </span>
);

export const StatusChip = ({ i }) =>
  i.outOfService ? (
    <span className="chip chip-off">Hors service</span>
  ) : i.status === "dispo" ? (
    <span className="chip chip-free">Dispo</span>
  ) : (
    <span className="chip chip-taken">Attribué</span>
  );

/**
 * Parc d'instruments : consultation (meneurs, bureau) et gestion (Com' Instru).
 */
export const InstrumentsPage = () => {
  const { can } = useSession();
  const { lightsEnabled } = useOrganisation();
  const canManage = can("instruments.manage");
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [pupitre, setPupitre] = useState("tous");
  const [status, setStatus] = useState("tous");
  const [onlyLight, setOnlyLight] = useState(false);
  const [onlyPerso, setOnlyPerso] = useState(false);
  const [query, setQuery] = useState("");
  const [creating, setCreating] = useState(false);

  const load = () => instrumentsApi.list().then(setData).catch((err) => setError(err.message));
  useEffect(() => {
    load();
  }, []);

  const filtered = useMemo(() => {
    if (!data) return [];
    const q = normalize(query.trim());
    return data.instruments.filter((i) => {
      if (pupitre !== "tous" && i.pupitre !== pupitre) return false;
      if (status === "hors" && !i.outOfService) return false;
      if (status === "reparer" && !i.needsRepair) return false;
      if (!["hors", "tous", "reparer"].includes(status) && (i.outOfService || i.status !== status)) return false;
      if (onlyLight && !i.hasLight) return false;
      if (onlyPerso && !i.isPersonal) return false;
      if (q) {
        const h = i.assignment?.holder;
        const text = `${i.code} ${h ? `${h.displayName} ${h.firstName} ${h.lastName}` : ""}`;
        if (!normalize(text).includes(q)) return false;
      }
      return true;
    });
  }, [data, pupitre, status, onlyLight, onlyPerso, query]);

  if (error) return <p className="form-error">{error}</p>;
  if (!data) return <p className="muted" role="status">Chargement du parc…</p>;

  // Synthèse par pupitre (instruments en service)
  const summary = data.pupitres.map((p) => {
    const list = data.instruments.filter((i) => i.pupitre === p.key && !i.outOfService);
    return { ...p, total: list.length, free: list.filter((i) => i.status === "dispo").length };
  });

  return (
    <section className="instruments">
      <AdminBack />
      <div className="page-head">
        <h1>Instruments</h1>
        <div className="head-actions">
          {lightsEnabled && (
            <Link to="/lumieres" className="btn btn-secondary">
              💡 Lumières
            </Link>
          )}
          <Link to="/reparations" className="btn btn-secondary">
            🔧 Réparations
            {data.instruments.some((i) => i.needsRepair) && (
              <span className="tab-count">{data.instruments.filter((i) => i.needsRepair).length}</span>
            )}
          </Link>
          {canManage && (
            <button type="button" className="btn btn-primary" onClick={() => setCreating(true)}>
              + Nouvel instrument
            </button>
          )}
        </div>
      </div>

      {creating && (
        <div className="card">
          <h2>Nouvel instrument</h2>
          <InstrumentForm
            pupitres={data.pupitres}
            onCancel={() => setCreating(false)}
            onSaved={async () => {
              setCreating(false);
              await load();
            }}
          />
        </div>
      )}

      <ul className="summary">
        {summary.map((p) => (
          <li key={p.key}>
            <button
              type="button"
              className={`summary-card ${pupitre === p.key ? "active" : ""}`}
              onClick={() => setPupitre(pupitre === p.key ? "tous" : p.key)}
              aria-pressed={pupitre === p.key}
            >
              <strong>{p.label}</strong>
              <span>{p.total} instr.</span>
              <span className={p.free ? "free" : "muted"}>{p.free} dispo</span>
            </button>
          </li>
        ))}
      </ul>

      <div className="filters">
        <input
          type="search"
          placeholder="Code ou nom du joueur…"
          aria-label="Rechercher un instrument ou un joueur"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <div className="segmented" role="group" aria-label="Statut">
          {STATUS_FILTERS.map((f) => (
            <button
              key={f.key}
              type="button"
              className={status === f.key ? "active" : ""}
              aria-pressed={status === f.key}
              onClick={() => setStatus(f.key)}
            >
              {f.label}
            </button>
          ))}
        </div>
        <label className="check">
          <input type="checkbox" checked={onlyLight} onChange={(e) => setOnlyLight(e.target.checked)} /> Avec lumière
        </label>
        <label className="check">
          <input type="checkbox" checked={onlyPerso} onChange={(e) => setOnlyPerso(e.target.checked)} /> Personnels
        </label>
        <span className="muted small">{filtered.length} instrument(s)</span>
      </div>

      {data.pupitres.map((p) => {
        const list = filtered.filter((i) => i.pupitre === p.key);
        if (!list.length) return null;
        return (
          <section key={p.key} className="pupitre" aria-labelledby={`ip-${p.key}`}>
            <h2 id={`ip-${p.key}`}>
              {p.label} <span className="pupitre-count">{list.length}</span>
            </h2>
            <ul className="instrument-list">
              {list.map((i) => {
                const h = i.assignment?.holder;
                return (
                  <li key={i.id}>
                    <Link to={`/instruments/${i.id}`} className={`instrument-row ${i.outOfService ? "is-off" : ""}`}>
                      <span className="instrument-code">{i.code}</span>
                      <span className="instrument-holder">
                        {h ? (
                          <>
                            <Avatar member={h} size={28} />
                            <span>
                              {h.displayName}
                              {!i.assignment.isPrimary && <span className="muted small"> · secondaire</span>}
                            </span>
                          </>
                        ) : (
                          <StatusChip i={i} />
                        )}
                      </span>
                      <InstrumentTags i={i} />
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
      {!filtered.length && <p className="muted">Aucun instrument ne correspond aux filtres.</p>}
    </section>
  );
};

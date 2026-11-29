import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router";
import { lightsApi } from "../../lib/api";
import { useSession } from "../../lib/session";
import { Avatar } from "../../components/Identity";

const normalize = (s) =>
  String(s || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

const STATUS = [
  { key: "tous", label: "Tous" },
  { key: "en_stock", label: "En stock" },
  { key: "prete", label: "Prêtés" },
  { key: "hs", label: "Hors service" },
];

export const LightStatus = ({ status }) =>
  status === "en_stock" ? (
    <span className="chip chip-free">En stock</span>
  ) : status === "prete" ? (
    <span className="chip chip-taken">Prêté</span>
  ) : (
    <span className="chip chip-off">Hors service</span>
  );

/**
 * Matériel lumière : batteries, modules de commande et câbles, avec leurs prêts.
 */
export const LightsPage = () => {
  const { can } = useSession();
  const canManage = can("instruments.manage");
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [status, setStatus] = useState("tous");
  const [type, setType] = useState("tous");
  const [query, setQuery] = useState("");
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ code: "", type: "batterie", observation: "" });

  const load = () => lightsApi.list().then(setData).catch((err) => setError(err.message));
  useEffect(() => {
    load();
  }, []);

  const filtered = useMemo(() => {
    if (!data) return [];
    const q = normalize(query.trim());
    return data.equipment.filter((e) => {
      if (status !== "tous" && e.status !== status) return false;
      if (type !== "tous" && e.type !== type) return false;
      if (q) {
        const b = e.loan?.borrower;
        if (!normalize(`${e.code} ${b ? `${b.displayName} ${b.firstName} ${b.lastName}` : ""} ${e.loan?.instrument?.code || ""}`).includes(q)) return false;
      }
      return true;
    });
  }, [data, status, type, query]);

  if (error && !data) return <p className="form-error">{error}</p>;
  if (!data) return <p className="muted" role="status">Chargement du matériel…</p>;

  const create = async (e) => {
    e.preventDefault();
    setError(null);
    try {
      await lightsApi.create({ ...form, observation: form.observation || null });
      setCreating(false);
      setForm({ code: "", type: form.type, observation: "" });
      await load();
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <section className="lights">
      <Link to="/instruments" className="back-link">
        ← Instruments
      </Link>
      <div className="page-head">
        <h1>Matériel lumière</h1>
        {canManage && (
          <button type="button" className="btn btn-primary" onClick={() => setCreating(!creating)}>
            + Nouvel équipement
          </button>
        )}
      </div>

      {creating && (
        <form className="card" onSubmit={create}>
          <h2>Nouvel équipement</h2>
          <div className="grid-2">
            <div>
              <label htmlFor="le-code">Code</label>
              <input id="le-code" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} required />
            </div>
            <div>
              <label htmlFor="le-type">Type</label>
              <select id="le-type" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
                {data.types.map((t) => (
                  <option key={t.key} value={t.key}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <label htmlFor="le-obs">Observation</label>
          <input id="le-obs" value={form.observation} onChange={(e) => setForm({ ...form, observation: e.target.value })} />
          <p className="form-error" role="alert">
            {error}
          </p>
          <div className="form-actions end">
            <button type="button" className="btn btn-ghost" onClick={() => setCreating(false)}>
              Annuler
            </button>
            <button type="submit" className="btn btn-primary">
              Enregistrer
            </button>
          </div>
        </form>
      )}

      <ul className="summary summary-4">
        {data.types.map((t) => {
          const list = data.equipment.filter((e) => e.type === t.key);
          const inStock = list.filter((e) => e.status === "en_stock").length;
          return (
            <li key={t.key}>
              <button
                type="button"
                className={`summary-card ${type === t.key ? "active" : ""}`}
                aria-pressed={type === t.key}
                onClick={() => setType(type === t.key ? "tous" : t.key)}
              >
                <strong>{t.label}</strong>
                <span>{list.length} au total</span>
                <span className={inStock ? "free" : "muted"}>{inStock} en stock</span>
              </button>
            </li>
          );
        })}
      </ul>

      <div className="filters">
        <input
          type="search"
          placeholder="Code, membre ou instrument…"
          aria-label="Rechercher"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <div className="segmented" role="group" aria-label="Statut">
          {STATUS.map((s) => (
            <button
              key={s.key}
              type="button"
              className={status === s.key ? "active" : ""}
              aria-pressed={status === s.key}
              onClick={() => setStatus(s.key)}
            >
              {s.label}
            </button>
          ))}
        </div>
        <span className="muted small">{filtered.length} équipement(s)</span>
      </div>

      {data.types.map((t) => {
        const list = filtered.filter((e) => e.type === t.key);
        if (!list.length) return null;
        return (
          <section key={t.key} className="pupitre">
            <h2>
              {t.label} <span className="pupitre-count">{list.length}</span>
            </h2>
            <ul className="instrument-list">
              {list.map((e) => (
                <li key={e.id}>
                  <Link to={`/lumieres/${e.id}`} className={`instrument-row ${e.status === "hs" ? "is-off" : ""}`}>
                    <span className="instrument-code">{e.code}</span>
                    <span className="instrument-holder">
                      {e.loan ? (
                        <>
                          <Avatar member={e.loan.borrower} size={28} />
                          <span>
                            {e.loan.borrower.displayName}
                            {e.loan.instrument && <span className="muted small"> · {e.loan.instrument.code}</span>}
                          </span>
                        </>
                      ) : (
                        <LightStatus status={e.status} />
                      )}
                    </span>
                    {e.observation && <span className="tags"><span className="tag">{e.observation}</span></span>}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      {!filtered.length && <p className="muted">Aucun équipement ne correspond aux filtres.</p>}
    </section>
  );
};

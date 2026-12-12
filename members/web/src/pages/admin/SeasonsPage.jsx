import { useEffect, useState } from "react";
import { adminApi } from "../../lib/api";
import { useSession } from "../../lib/session";
import { AdminBack } from "./AdminBack";

const formatDate = (d) => new Date(d).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });

// Montant de la cotisation : sert aux recettes des cotisations payées sans montant précisé
const DuesAmount = ({ season, canEdit, onSaved }) => {
  const [error, setError] = useState(null);
  const save = async (e) => {
    const value = e.target.value.trim().replace(",", ".");
    const amount = value === "" ? null : Number(value);
    if (amount === season.duesAmount) return;
    setError(null);
    try {
      onSaved((await adminApi.setDuesAmount(season.id, amount)).seasons);
    } catch (err) {
      setError(err.message);
    }
  };
  if (!canEdit) return season.duesAmount ? <p className="small">Cotisation : {season.duesAmount} €</p> : null;
  return (
    <div className="inline-field dues-amount">
      <label htmlFor={`dues-${season.id}`}>Cotisation (€)</label>
      <input
        id={`dues-${season.id}`}
        defaultValue={season.duesAmount ?? ""}
        inputMode="decimal"
        placeholder="non fixée"
        onBlur={save}
      />
      {error && (
        <span className="form-error" role="alert">
          {error}
        </span>
      )}
    </div>
  );
};

/**
 * Saisons : chiffres de chaque saison et ouverture de la suivante (fin septembre).
 */
export const SeasonsPage = () => {
  const { can } = useSession();
  const [seasons, setSeasons] = useState(null);
  const [carry, setCarry] = useState(true);
  const [status, setStatus] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    adminApi.seasons().then((d) => setSeasons(d.seasons));
  }, []);

  if (!seasons) return <p className="muted" role="status">Chargement…</p>;
  const current = seasons.find((s) => s.isCurrent);
  const nextLabel = current ? `${current.label.slice(5)}-${Number(current.label.slice(5)) + 1}` : null;

  const open = async () => {
    if (!window.confirm(`Ouvrir la saison ${nextLabel} ? Elle deviendra la saison en cours et toutes les cotisations repartiront à « non payée ».`)) return;
    setBusy(true);
    setStatus(null);
    try {
      const r = await adminApi.openSeason(carry);
      setStatus({
        type: "success",
        text: `Saison ${r.label} ouverte : ${r.memberships} adhésion(s) créée(s)${carry ? `, ${r.commissions} place(s) en commission reconduite(s)` : ""}.`,
      });
      setSeasons((await adminApi.seasons()).seasons);
    } catch (err) {
      setStatus({ type: "error", text: err.message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="admin">
      <AdminBack />
      <h1>Saisons</h1>
      {status && (
        <p className={`notice ${status.type}`} role="status">
          {status.text}
        </p>
      )}

      <ul className="season-list">
        {seasons.map((s) => (
          <li key={s.id} className={`card ${s.isCurrent ? "current" : ""}`}>
            <div className="card-head">
              <h2>
                Saison {s.label} {s.isCurrent && <span className="chip chip-free">En cours</span>}
              </h2>
            </div>
            <p className="muted small">
              Du {formatDate(s.startDate)} au {formatDate(s.endDate)}
            </p>
            <p>
              {s.stats.members} adhérent(s) · <strong>{s.stats.paid}</strong> cotisation(s) payée(s), {s.stats.partial} partielle(s) ·{" "}
              {s.stats.deposits} caution(s)
            </p>
            <DuesAmount season={s} canEdit={can("seasons.manage") || can("dues.manage")} onSaved={setSeasons} />
          </li>
        ))}
      </ul>

      {can("seasons.manage") && nextLabel && (
        <div className="card">
          <h2>Ouvrir la saison {nextLabel}</h2>
          <p className="muted small">
            À faire fin septembre. Chaque membre actif reçoit une adhésion « non payée » ; les cautions données sont reconduites.
          </p>
          <label className="check">
            <input type="checkbox" checked={carry} onChange={(e) => setCarry(e.target.checked)} /> Reconduire les commissions
            (élus et suppléants), modifiables ensuite
          </label>
          <div className="form-actions start">
            <button type="button" className="btn btn-primary" disabled={busy} onClick={open}>
              Ouvrir la saison {nextLabel}
            </button>
          </div>
        </div>
      )}
    </section>
  );
};

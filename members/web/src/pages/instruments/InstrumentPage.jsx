import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router";
import { instrumentsApi, lightsApi, membersApi, repairsApi } from "../../lib/api";
import { RepairStatus } from "../repairs/RepairStatus";
import { formatDay } from "../repairs/format";
import { useSession } from "../../lib/session";
import { Avatar } from "../../components/Identity";
import { InstrumentForm } from "./InstrumentForm";
import { InstrumentTags, StatusChip } from "./InstrumentsPage";

const PUPITRE_LABELS = { basse1: "Basse 1", basse2: "Basse 2", dobra: "Dobra", caixa: "Caixa", repinique: "Répinique" };
const formatDate = (d) => (d ? new Date(d).toLocaleDateString("fr-FR") : "");

const normalize = (s) =>
  String(s || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

/**
 * Choix du membre à qui attribuer l'instrument.
 */
const AssignPanel = ({ instrument, onCancel, onDone }) => {
  const [members, setMembers] = useState([]);
  const [query, setQuery] = useState("");
  const [isPrimary, setIsPrimary] = useState(true);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    membersApi.trombinoscope().then((d) => setMembers(d.members));
  }, []);

  const list = useMemo(() => {
    const q = normalize(query.trim());
    return members
      .filter((m) => !q || normalize(`${m.displayName} ${m.firstName} ${m.lastName}`).includes(q))
      .slice(0, 30);
  }, [members, query]);

  const choose = async (m) => {
    const taken = instrument.assignment;
    if (taken && !window.confirm(`${instrument.code} est attribué à ${taken.holder.displayName}. Le lui retirer pour l'attribuer à ${m.displayName} ?`)) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const { instrument: updated } = await instrumentsApi.assign(instrument.id, m.id, isPrimary, Boolean(taken));
      onDone(updated);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="card assign-panel">
      <h2>Attribuer {instrument.code}</h2>
      <input
        type="search"
        placeholder="Rechercher un membre…"
        aria-label="Rechercher un membre"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        autoFocus
      />
      <label className="check">
        <input type="checkbox" checked={isPrimary} onChange={(e) => setIsPrimary(e.target.checked)} /> Instrument principal
        (détermine le pupitre du membre)
      </label>
      <p className="form-error" role="alert">
        {error}
      </p>
      <ul className="pick-list">
        {list.map((m) => (
          <li key={m.id}>
            <button type="button" className="pick" onClick={() => choose(m)} disabled={busy}>
              <Avatar member={m} size={32} />
              <span>{m.displayName}</span>
              <span className="muted small">{m.instrumentCode || "sans instrument"}</span>
            </button>
          </li>
        ))}
      </ul>
      <div className="form-actions end">
        <button type="button" className="btn btn-ghost" onClick={onCancel}>
          Annuler
        </button>
      </div>
    </div>
  );
};

export const InstrumentPage = () => {
  const { id } = useParams();
  const { can } = useSession();
  const canManage = can("instruments.manage");
  const [instrument, setInstrument] = useState(null);
  const [error, setError] = useState(null);
  const [mode, setMode] = useState(null); // null | "assign" | "edit"
  const [busy, setBusy] = useState(false);
  const [repairs, setRepairs] = useState([]);

  useEffect(() => {
    instrumentsApi
      .get(id)
      .then((d) => setInstrument(d.instrument))
      .catch((err) => setError(err.message));
    repairsApi
      .forInstrument(id)
      .then((d) => setRepairs(d.repairs))
      .catch(() => {});
  }, [id]);

  if (error && !instrument) return <p className="form-error">{error}</p>;
  if (!instrument) return <p className="muted" role="status">Chargement…</p>;

  const i = instrument;
  const holder = i.assignment?.holder;

  const run = async (action, confirmText) => {
    if (confirmText && !window.confirm(confirmText)) return;
    setBusy(true);
    setError(null);
    try {
      const { instrument: updated } = await action();
      setInstrument(updated);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <article className="instrument-detail">
      <Link to="/instruments" className="back-link">
        ← Instruments
      </Link>

      <header className="instrument-head">
        <h1>{i.code}</h1>
        <StatusChip i={i} />
        <p className="muted">
          {PUPITRE_LABELS[i.pupitre]}
          {i.weightKg ? ` · ${i.weightKg} kg` : ""}
        </p>
        <InstrumentTags i={i} />
        {canManage && (
          <Link to={`/signaler/${i.id}`} className="btn btn-secondary btn-small">
            Signaler un problème
          </Link>
        )}
      </header>

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}

      <div className="card">
        <h2>Attribution</h2>
        {holder ? (
          <Link to={`/membres/${holder.id}`} className="holder">
            <Avatar member={holder} size={56} />
            <span>
              <strong>{holder.displayName}</strong>
              <span className="muted small">
                {i.assignment.isPrimary ? "Instrument principal" : "Instrument secondaire"} · depuis le{" "}
                {formatDate(i.assignment.startDate)}
              </span>
            </span>
          </Link>
        ) : (
          <p className="muted">{i.outOfService ? "Retiré du parc." : "Disponible : attribué à personne."}</p>
        )}

        {canManage && !mode && (
          <div className="form-actions start">
            {!i.outOfService && (
              <button type="button" className="btn btn-primary" onClick={() => setMode("assign")} disabled={busy}>
                {holder ? "Réattribuer" : "Attribuer"}
              </button>
            )}
            {holder && !i.assignment.isPrimary && (
              <button
                type="button"
                className="btn btn-secondary"
                disabled={busy}
                onClick={() => run(() => instrumentsApi.setPrimary(i.id))}
              >
                En faire l'instrument principal
              </button>
            )}
            {holder && (
              <button
                type="button"
                className="btn btn-secondary"
                disabled={busy}
                onClick={() =>
                  run(() => instrumentsApi.release(i.id), `Libérer ${i.code} (rendu par ${holder.displayName}) ?`)
                }
              >
                Libérer
              </button>
            )}
            {holder && i.hasLight && (
              <button
                type="button"
                className="btn btn-secondary"
                disabled={busy}
                onClick={async () => {
                  if (!window.confirm(`Prêter un kit lumière complet à ${holder.displayName} pour ${i.code} ?`)) return;
                  setBusy(true);
                  setError(null);
                  try {
                    const { equipment } = await lightsApi.lendKit(i.id, holder.id);
                    window.alert(`Kit prêté : ${equipment.map((e) => e.code).join(", ")}`);
                  } catch (err) {
                    setError(err.message);
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                💡 Prêter un kit lumière
              </button>
            )}
          </div>
        )}
      </div>

      {mode === "assign" && (
        <AssignPanel
          instrument={i}
          onCancel={() => setMode(null)}
          onDone={(updated) => {
            setInstrument(updated);
            setMode(null);
          }}
        />
      )}

      <div className="card">
        <div className="card-head">
          <h2>Caractéristiques</h2>
          {canManage && mode !== "edit" && (
            <button type="button" className="btn btn-ghost" onClick={() => setMode("edit")}>
              Modifier
            </button>
          )}
        </div>
        {mode === "edit" ? (
          <InstrumentForm
            instrument={i}
            pupitres={Object.entries(PUPITRE_LABELS).map(([key, label]) => ({ key, label }))}
            onCancel={() => setMode(null)}
            onSaved={(saved) => {
              setInstrument((prev) => ({ ...saved, history: saved.history || prev.history }));
              setMode(null);
            }}
          />
        ) : (
          <dl className="facts">
            <dt>Observation</dt>
            <dd>{i.observation || "—"}</dd>
          </dl>
        )}
        {canManage && mode !== "edit" && !holder && (
          <div className="form-actions start">
            <button
              type="button"
              className="btn btn-ghost"
              disabled={busy}
              onClick={() =>
                run(
                  () => instrumentsApi.update(i.id, { outOfService: !i.outOfService }),
                  i.outOfService ? null : `Retirer ${i.code} du parc ?`
                )
              }
            >
              {i.outOfService ? "Remettre en service" : "Retirer du parc"}
            </button>
          </div>
        )}
      </div>

      <div className="card">
        <h2>Réparations</h2>
        {repairs.length ? (
          <ul className="my-reports">
            {repairs.map((r) => (
              <li key={r.id}>
                <Link to={`/reparations/${r.id}`}>{r.typeLabel}</Link>{" "}
                <span className="muted small">· {formatDay(r.createdAt)}</span> <RepairStatus status={r.status} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted">Aucune réparation signalée.</p>
        )}
      </div>

      <div className="card">
        <h2>Historique des attributions</h2>
        {i.history?.length ? (
          <ol className="history">
            {i.history.map((h) => (
              <li key={h.id}>
                <Avatar member={h.holder} size={28} />
                <span>
                  <strong>{h.holder.displayName}</strong>
                  {h.holder.status !== "actif" && <span className="muted small"> (ancien membre)</span>}
                  <span className="muted small">
                    {" "}
                    · {formatDate(h.startDate)} → {h.endDate ? formatDate(h.endDate) : "aujourd'hui"}
                    {h.isPrimary ? "" : " · secondaire"}
                  </span>
                </span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="muted">Jamais attribué.</p>
        )}
      </div>
    </article>
  );
};

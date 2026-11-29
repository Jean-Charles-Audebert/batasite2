import { useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import { repairsApi } from "../../lib/api";
import { useSession } from "../../lib/session";
import { Avatar } from "../../components/Identity";
import { RepairStatus } from "./RepairStatus";
import { formatDay } from "./format";

const ANSWER_LABELS = { oui: "Oui", non: "Non", non_verifie: "Pas vérifié" };

/**
 * Fiche d'une réparation : détail du signalement, prise en charge, affectation, résolution.
 */
export const RepairPage = () => {
  const { id } = useParams();
  const { member, can } = useSession();
  const canManage = can("instruments.manage");
  const [repair, setRepair] = useState(null);
  const [team, setTeam] = useState([]);
  const [note, setNote] = useState("");
  const [resolving, setResolving] = useState(false);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    repairsApi
      .get(id)
      .then((d) => setRepair(d.repair))
      .catch((err) => setError(err.message));
    if (canManage) repairsApi.team().then((d) => setTeam(d.team));
  }, [id, canManage]);

  if (error && !repair) return <p className="form-error">{error}</p>;
  if (!repair) return <p className="muted" role="status">Chargement…</p>;

  const r = repair;
  const run = async (action) => {
    setBusy(true);
    setError(null);
    try {
      const { repair: updated } = await action();
      setRepair(updated);
      setResolving(false);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <article className="repair-detail">
      <Link to={can("instruments.read") ? "/reparations" : "/moi"} className="back-link">
        ← {can("instruments.read") ? "Réparations" : "Mon profil"}
      </Link>

      <header className="instrument-head">
        <h1>
          {can("instruments.read") ? <Link to={`/instruments/${r.instrument.id}`}>{r.instrument.code}</Link> : r.instrument.code}
        </h1>
        <RepairStatus status={r.status} />
        <p className="muted">{r.typeLabel}</p>
      </header>

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}

      <div className="card">
        <h2>Signalement</h2>
        <Link to={`/membres/${r.reporter.id}`} className="holder">
          <Avatar member={r.reporter} size={44} />
          <span>
            <strong>{r.reporter.displayName}</strong>
            <span className="muted small">le {formatDay(r.createdAt)} · à contacter pour récupérer l'instrument</span>
          </span>
        </Link>
        {(r.checklist.some((c) => c.answer) || r.description) && (
          <dl className="facts spaced">
            {r.checklist
              .filter((c) => c.answer)
              .map((c) => (
                <div key={c.key} className="fact-row">
                  <dt>{c.label}</dt>
                  <dd>
                    <span className={`answer answer-${c.answer}`}>{ANSWER_LABELS[c.answer]}</span>
                  </dd>
                </div>
              ))}
            {r.description && (
              <>
                <dt>Précisions</dt>
                <dd>{r.description}</dd>
              </>
            )}
          </dl>
        )}
      </div>

      <div className="card">
        <h2>Suivi</h2>
        {r.assignee ? (
          <p className="holder">
            <Avatar member={r.assignee} size={36} />
            <span>
              {r.status === "resolu" ? "Réparé par " : "Pris en charge par "}
              <strong>{r.assignee.id === member.id ? "vous" : r.assignee.displayName}</strong>
            </span>
          </p>
        ) : (
          <p className="muted">Personne ne s'en occupe encore.</p>
        )}
        {r.status === "resolu" && (
          <p>
            Résolu le {formatDay(r.resolvedAt)}
            {r.resolutionNote ? ` : ${r.resolutionNote}` : "."}
          </p>
        )}

        {canManage && r.status !== "resolu" && (
          <>
            <div className="form-actions start">
              {r.assignee?.id !== member.id && (
                <button type="button" className="btn btn-primary" disabled={busy} onClick={() => run(() => repairsApi.assign(r.id))}>
                  Je m'en occupe
                </button>
              )}
              {!resolving && (
                <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => setResolving(true)}>
                  Marquer comme résolu
                </button>
              )}
            </div>
            {team.length > 1 && (
              <div className="assign-to">
                <label htmlFor="assign-to">Confier à</label>
                <select
                  id="assign-to"
                  value=""
                  disabled={busy}
                  onChange={(e) => e.target.value && run(() => repairsApi.assign(r.id, Number(e.target.value)))}
                >
                  <option value="">— choisir un membre de la Com' Instru —</option>
                  {team
                    .filter((t) => t.id !== r.assignee?.id)
                    .map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.id === member.id ? `${t.displayName} (moi)` : t.displayName}
                      </option>
                    ))}
                </select>
              </div>
            )}
            {resolving && (
              <div className="resolve-box">
                <label htmlFor="resolve-note">Ce qui a été fait (facultatif)</label>
                <textarea id="resolve-note" rows="2" maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />
                <div className="form-actions end">
                  <button type="button" className="btn btn-ghost" onClick={() => setResolving(false)} disabled={busy}>
                    Annuler
                  </button>
                  <button type="button" className="btn btn-primary" disabled={busy} onClick={() => run(() => repairsApi.resolve(r.id, note))}>
                    Confirmer la résolution
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </article>
  );
};

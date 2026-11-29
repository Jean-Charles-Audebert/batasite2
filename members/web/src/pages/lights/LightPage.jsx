import { useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import { lightsApi, membersApi } from "../../lib/api";
import { useSession } from "../../lib/session";
import { Avatar } from "../../components/Identity";
import { MemberPicker } from "../../components/MemberPicker";
import { LightStatus } from "./LightsPage";

const TYPE_LABELS = {
  batterie: "Batterie",
  module_commande: "Module de commande",
  cable_batterie_module: "Câble batterie > module",
  cable_module_led: "Câble module > LED",
};
const formatDate = (d) => (d ? new Date(d).toLocaleDateString("fr-FR") : "");

/**
 * Fiche d'un équipement lumière : prêt en cours, historique, prêt / retour, hors service.
 */
export const LightPage = () => {
  const { id } = useParams();
  const { can } = useSession();
  const canManage = can("instruments.manage");
  const [equipment, setEquipment] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [lending, setLending] = useState(false);
  const [borrower, setBorrower] = useState(null); // membre choisi, puis choix de l'instrument
  const [instruments, setInstruments] = useState([]);

  useEffect(() => {
    lightsApi
      .get(id)
      .then((d) => setEquipment(d.equipment))
      .catch((err) => setError(err.message));
  }, [id]);

  if (error && !equipment) return <p className="form-error">{error}</p>;
  if (!equipment) return <p className="muted" role="status">Chargement…</p>;

  const e = equipment;
  const run = async (action, confirmText) => {
    if (confirmText && !window.confirm(confirmText)) return;
    setBusy(true);
    setError(null);
    try {
      const result = await action();
      setEquipment(Array.isArray(result.equipment) ? result.equipment[0] : result.equipment);
      setLending(false);
      setBorrower(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const pick = async (m) => {
    setBorrower(m);
    const { profile } = await membersApi.profile(m.id);
    setInstruments(profile.instruments);
  };

  return (
    <article className="instrument-detail">
      <Link to="/lumieres" className="back-link">
        ← Matériel lumière
      </Link>
      <header className="instrument-head">
        <h1>{e.code}</h1>
        <LightStatus status={e.status} />
        <p className="muted">{TYPE_LABELS[e.type]}</p>
      </header>

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}

      <div className="card">
        <h2>Prêt</h2>
        {e.loan ? (
          <Link to={`/membres/${e.loan.borrower.id}`} className="holder">
            <Avatar member={e.loan.borrower} size={56} />
            <span>
              <strong>{e.loan.borrower.displayName}</strong>
              <span className="muted small">
                depuis le {formatDate(e.loan.startDate)}
                {e.loan.instrument ? ` · sur ${e.loan.instrument.code}` : ""}
              </span>
            </span>
          </Link>
        ) : (
          <p className="muted">{e.outOfService ? "Hors service." : "En stock, dans la caisse."}</p>
        )}

        {canManage && !lending && (
          <div className="form-actions start">
            {!e.loan && !e.outOfService && (
              <button type="button" className="btn btn-primary" onClick={() => setLending(true)} disabled={busy}>
                Prêter
              </button>
            )}
            {e.loan && (
              <button
                type="button"
                className="btn btn-secondary"
                disabled={busy}
                onClick={() => run(() => lightsApi.giveBack(e.id), `${e.code} est rendu par ${e.loan.borrower.displayName} ?`)}
              >
                Récupérer (retour en stock)
              </button>
            )}
            {!e.loan && (
              <button
                type="button"
                className="btn btn-ghost"
                disabled={busy}
                onClick={() =>
                  run(() => lightsApi.update(e.id, { outOfService: !e.outOfService }), e.outOfService ? null : `Mettre ${e.code} hors service ?`)
                }
              >
                {e.outOfService ? "Remettre en service" : "Mettre hors service"}
              </button>
            )}
          </div>
        )}

        {lending && !borrower && (
          <>
            <h3 className="small-title">À qui prêter {e.code} ?</h3>
            <MemberPicker onPick={pick} disabled={busy} />
            <div className="form-actions end">
              <button type="button" className="btn btn-ghost" onClick={() => setLending(false)}>
                Annuler
              </button>
            </div>
          </>
        )}
        {lending && borrower && (
          <>
            <h3 className="small-title">
              Prêter {e.code} à {borrower.displayName} : sur quel instrument ?
            </h3>
            <div className="choice-grid">
              {instruments.map((i) => (
                <button key={i.id} type="button" className="choice" disabled={busy} onClick={() => run(() => lightsApi.lend([e.id], borrower.id, i.id))}>
                  <strong>{i.code}</strong>
                  {i.hasLight ? <span className="small">💡 avec lumière</span> : <span className="muted small">sans lumière</span>}
                </button>
              ))}
              <button type="button" className="choice" disabled={busy} onClick={() => run(() => lightsApi.lend([e.id], borrower.id, null))}>
                <strong>Sans instrument</strong>
                <span className="muted small">prêt simple</span>
              </button>
            </div>
            <div className="form-actions end">
              <button type="button" className="btn btn-ghost" onClick={() => setBorrower(null)}>
                ← Autre membre
              </button>
            </div>
          </>
        )}
      </div>

      <div className="card">
        <h2>Observation</h2>
        <p>{e.observation || <span className="muted">—</span>}</p>
      </div>

      <div className="card">
        <h2>Historique des prêts</h2>
        {e.history?.length ? (
          <ol className="history">
            {e.history.map((h) => (
              <li key={h.id}>
                <Avatar member={h.borrower} size={28} />
                <span>
                  <strong>{h.borrower.displayName}</strong>
                  <span className="muted small">
                    {" "}
                    · {formatDate(h.startDate)} → {h.endDate ? formatDate(h.endDate) : "aujourd'hui"}
                    {h.instrumentCode ? ` · ${h.instrumentCode}` : ""}
                  </span>
                </span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="muted">Jamais prêté.</p>
        )}
      </div>
    </article>
  );
};

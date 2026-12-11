import { useState } from "react";
import { Link } from "react-router";
import { treasuryApi } from "../../lib/api";
import { Attachments } from "./Attachments";
import { EntryForm } from "./EntryForm";
import { SettleForm } from "./SettleForm";
import { euros, shortDay } from "./money";

/**
 * Une écriture : montant signé, catégorie et commission, état du règlement.
 * La Trésorerie la règle, la modifie, annule son règlement ou la supprime.
 */
export const EntryCard = ({ entry, references, canManage, onChanged }) => {
  const [mode, setMode] = useState(null); // null | "edit" | "settle"
  const [error, setError] = useState(null);

  const saved = async () => {
    setMode(null);
    await onChanged();
  };
  const run = async (action) => {
    setError(null);
    try {
      await action();
      await onChanged();
    } catch (err) {
      setError(err.message);
    }
  };
  const remove = () => {
    if (window.confirm(`Supprimer l'écriture « ${entry.label} » ?`)) run(() => treasuryApi.deleteEntry(entry.id));
  };

  if (mode === "edit") return <EntryForm entry={entry} references={references} onCancel={() => setMode(null)} onSaved={saved} />;

  const sign = entry.kind === "recette" ? "+" : "−";
  return (
    <li className={`card entry-card entry-${entry.kind}`}>
      <div className="entry-head">
        <strong>{entry.label}</strong>
        <span className="entry-amount">
          {sign} {euros(entry.amount)}
        </span>
      </div>
      <p className="muted small">
        {[entry.category?.label, entry.commission?.label].filter(Boolean).join(" · ") || "Sans catégorie"}
      </p>
      <p className="small">
        {entry.status === "reglee" ? (
          <>
            <span className="chip chip-free">Réglée</span> le {shortDay(entry.paidOn)} · {entry.account.label} ·{" "}
            {entry.paymentMethod?.label || "mode non précisé"}
            {entry.reference && ` n° ${entry.reference}`}
          </>
        ) : (
          <>
            <span className="chip chip-todo">Prévue</span> pour le {shortDay(entry.dueOn)}
          </>
        )}
      </p>
      {entry.event && (
        <p className="small">
          🥁 <Link to={`/agenda/${entry.event.id}`}>{entry.event.title}</Link>
          <span className="muted"> · {shortDay(entry.event.day)}</span>
        </p>
      )}
      {entry.notes && <p className="small entry-notes">{entry.notes}</p>}
      <Attachments
        files={entry.attachments}
        api={treasuryApi.attachments(entry.id)}
        canManage={canManage}
        onChanged={onChanged}
      />
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {mode === "settle" && <SettleForm entry={entry} references={references} onCancel={() => setMode(null)} onSaved={saved} />}
      {entry.membership && (
        <p className="muted small">
          Recette automatique : elle suit la cotisation sur la{" "}
          <Link to={`/gestion/membres/${entry.membership.userId}`}>fiche du membre</Link>.
        </p>
      )}
      {entry.claimId && (
        <p className="muted small">
          Dépense issue d'une demande de défraiement validée : pour la changer, rouvrez la demande dans l'onglet{" "}
          <Link to="/gestion/tresorerie/prestations">Prestations</Link>.
        </p>
      )}
      {canManage && !mode && entry.membership && (
        <div className="form-actions start">
          <button type="button" className="btn btn-ghost btn-small" onClick={() => setMode("settle")}>
            Préciser le règlement
          </button>
        </div>
      )}
      {entry.invoice && (
        <p className="muted small">
          Paiement de la facture <Link to={`/gestion/tour/factures/${entry.invoice.id}`}>{entry.invoice.number}</Link> : il se
          gère depuis la facture.
        </p>
      )}
      {canManage && !mode && !entry.membership && !entry.invoice && (
        <div className="form-actions start">
          {entry.status === "prevue" ? (
            <button type="button" className="btn btn-secondary btn-small" onClick={() => setMode("settle")}>
              Régler
            </button>
          ) : (
            <button type="button" className="btn btn-ghost btn-small" onClick={() => run(() => treasuryApi.unsettle(entry.id))}>
              Annuler le règlement
            </button>
          )}
          {!entry.claimId && (
            <>
              <button type="button" className="btn btn-ghost btn-small" onClick={() => setMode("edit")}>
                Modifier
              </button>
              <button type="button" className="btn btn-ghost btn-small" onClick={remove}>
                Supprimer
              </button>
            </>
          )}
        </div>
      )}
    </li>
  );
};

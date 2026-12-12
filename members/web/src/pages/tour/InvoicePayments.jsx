import { useState } from "react";
import { Link } from "react-router";
import { tourApi, treasuryApi } from "../../lib/api";
import { useSession } from "../../lib/session";
import { SettleForm } from "../treasury/SettleForm";
import { euros, shortDay } from "../treasury/money";

/**
 * Paiements d'une facture : chacun est une recette de la trésorerie. La commission Trésorerie les enregistre
 * (paiements partiels admis) ; tout le monde voit ce qui reste dû.
 */
export const InvoicePayments = ({ invoice, onChange }) => {
  const { can } = useSession();
  const canCash = can("treasury.manage");
  const [references, setReferences] = useState(null);
  const [error, setError] = useState(null);

  const open = () =>
    treasuryApi
      .references()
      .then(setReferences)
      .catch((err) => setError(err.message));
  const remove = async (payment) => {
    if (!window.confirm(`Supprimer le paiement de ${euros(payment.amount)} ? La recette sera retirée de la trésorerie.`)) return;
    try {
      onChange(await tourApi.removePayment(invoice.id, payment.id));
    } catch (err) {
      setError(err.message);
    }
  };

  if (invoice.status === "annulee" && !invoice.payments.length) return null;
  return (
    <div className="card">
      <div className="card-head">
        <h2>Paiements</h2>
        <span className="small">
          {invoice.remaining > 0 ? (
            <>
              Reste dû : <strong>{euros(invoice.remaining)}</strong>
            </>
          ) : (
            "Facture soldée"
          )}
        </span>
      </div>
      <ul className="reference-list reminder-list">
        {invoice.payments.map((p) => (
          <li key={p.id} className="reference-row">
            <span>
              <strong>{euros(p.amount)}</strong> le {shortDay(p.paidOn)}
              <span className="muted small"> · {[p.method, p.account, p.reference].filter(Boolean).join(" · ")}</span>
            </span>
            {canCash && (
              <span className="row-actions">
                <button
                  type="button"
                  className="btn btn-ghost btn-small"
                  aria-label="Supprimer le paiement"
                  onClick={() => remove(p)}
                >
                  ×
                </button>
              </span>
            )}
          </li>
        ))}
      </ul>
      {!invoice.payments.length && <p className="muted small">Aucun paiement reçu.</p>}
      {canCash && invoice.payments.length > 0 && (
        <p className="muted small">
          Enregistrés dans la{" "}
          <Link
            to={`/gestion/tresorerie?exercice=${invoice.payments[0].fiscalYear}${invoice.event ? `&prestation=${invoice.event.id}` : ""}`}
          >
            trésorerie
          </Link>{" "}
          (catégorie Cachets de prestations).
        </p>
      )}
      {error && <p className="form-error">{error}</p>}
      {canCash &&
        invoice.status === "emise" &&
        invoice.remaining > 0 &&
        (references ? (
          <SettleForm
            entry={{ id: `inv-${invoice.id}` }}
            references={references}
            amount={invoice.remaining}
            save={(data) => tourApi.addPayment(invoice.id, data)}
            onCancel={() => setReferences(null)}
            onSaved={(updated) => {
              setReferences(null);
              onChange(updated);
            }}
          />
        ) : (
          <button type="button" className="btn btn-secondary btn-small" onClick={open}>
            + Enregistrer un paiement
          </button>
        ))}
    </div>
  );
};

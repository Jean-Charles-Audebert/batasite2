import { useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import { tourApi } from "../../lib/api";
import { useSession } from "../../lib/session";
import { AdminNav } from "../admin/AdminNav";
import { shortDay } from "../treasury/money";
import { DocumentLines } from "./DocumentLines";
import { InvoicePayments } from "./InvoicePayments";
import { TourNav } from "./TourNav";
import { invoiceChip } from "./quoteFormat";

/**
 * Fiche d'une facture : PDF à envoyer au client ; une facture erronée s'annule avec un motif (son numéro reste pris).
 */
export const InvoicePage = () => {
  const { id } = useParams();
  const { can } = useSession();
  const [invoice, setInvoice] = useState(null);
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState(null);

  useEffect(() => {
    tourApi
      .invoice(id)
      .then(setInvoice)
      .catch((err) => setError(err.message));
  }, [id]);

  if (!invoice)
    return (
      <p className={error ? "form-error" : "muted"} role="status">
        {error || "Chargement…"}
      </p>
    );
  const chip = invoiceChip(invoice);
  const cancel = async (e) => {
    e.preventDefault();
    setError(null);
    try {
      setInvoice(await tourApi.cancelInvoice(invoice.id, reason));
      setCancelling(false);
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <section className="admin">
      <h1>Gestion</h1>
      <AdminNav />
      <TourNav />
      <p className="small">
        <Link to="/gestion/tour/factures">← Factures</Link>
      </p>
      <div className="card">
        <div className="card-head">
          <h2>{invoice.title}</h2>
          <span className={`chip ${chip.className}`}>{chip.label}</span>
        </div>
        <p className="muted small">
          {invoice.number} · <Link to={`/gestion/tour/clients/${invoice.client.id}`}>{invoice.client.name}</Link>
          {invoice.contact && ` · à l'attention de ${invoice.contact.name}`}
        </p>
        <p className="small">
          Émise le {shortDay(invoice.issuedOn)} · échéance le {shortDay(invoice.dueOn)}
          {invoice.quote && (
            <>
              {" · devis "}
              <Link to={`/gestion/tour/devis/${invoice.quote.id}`}>{invoice.quote.number}</Link>
            </>
          )}
        </p>
        {invoice.event && (
          <p className="small">
            🥁 <Link to={`/agenda/${invoice.event.id}`}>{invoice.event.title}</Link>
            {invoice.eventDay && <span className="muted"> · {shortDay(invoice.eventDay)}</span>}
          </p>
        )}
        {invoice.cancelReason && (
          <p className="small form-error">
            Annulée{invoice.creditNote && ` par l'avoir ${invoice.creditNote.number} du ${shortDay(invoice.creditNote.issuedOn)}`} :{" "}
            {invoice.cancelReason}
          </p>
        )}
        <div className="form-actions start">
          <a className="btn btn-secondary btn-small" href={tourApi.invoicePdfUrl(invoice.id)} target="_blank" rel="noreferrer">
            📄 PDF de la facture
          </a>
          {invoice.creditNote && (
            <a
              className="btn btn-secondary btn-small"
              href={tourApi.creditNotePdfUrl(invoice.id)}
              target="_blank"
              rel="noreferrer"
            >
              📄 PDF de l'avoir
            </a>
          )}
          {can("tour.manage") && invoice.status === "emise" && !invoice.payments.length && !cancelling && (
            <button type="button" className="btn btn-ghost btn-small" onClick={() => setCancelling(true)}>
              Annuler la facture
            </button>
          )}
        </div>
        {cancelling && (
          <form onSubmit={cancel} className="account-form">
            <label htmlFor="inv-reason">Motif de l'annulation</label>
            <input
              id="inv-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              required
              minLength={3}
              maxLength={300}
              placeholder="Montant erroné, prestation annulée…"
            />
            <p className="muted small">
              Un avoir numéroté est émis pour le montant total de la facture, qui garde son numéro ; le devis pourra
              être facturé de nouveau. Ni la facture ni l'avoir ne se suppriment.
            </p>
            <div className="form-actions">
              <button type="button" className="btn btn-ghost btn-small" onClick={() => setCancelling(false)}>
                Retour
              </button>
              <button type="submit" className="btn btn-primary btn-small">
                Annuler la facture
              </button>
            </div>
          </form>
        )}
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
      </div>
      <DocumentLines doc={invoice} />
      <InvoicePayments invoice={invoice} onChange={setInvoice} />
    </section>
  );
};

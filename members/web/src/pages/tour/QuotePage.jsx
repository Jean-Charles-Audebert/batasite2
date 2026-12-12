import { useEffect, useState } from "react";
import { FileLink } from "../../components/FileLink";
import { Link, useNavigate, useParams } from "react-router";
import { tourApi } from "../../lib/api";
import { useSession } from "../../lib/session";
import { AdminNav } from "../admin/AdminNav";
import { shortDay } from "../treasury/money";
import { DocumentLines } from "./DocumentLines";
import { QuoteEditor } from "./QuoteEditor";
import { QuoteReminders } from "./QuoteReminders";
import { TourNav } from "./TourNav";
import { PRESTATION_STATUS, quoteChip } from "./quoteFormat";

// Actions possibles selon le statut : [statut visé, libellé, style]
const ACTIONS = {
  brouillon: [["envoye", "Marquer comme envoyé", "btn-primary"]],
  envoye: [
    ["accepte", "Accepté par le client", "btn-primary"],
    ["refuse", "Refusé", "btn-ghost"],
    ["brouillon", "Repasser en brouillon", "btn-ghost"],
  ],
  accepte: [["envoye", "Annuler l'acceptation", "btn-ghost"]],
  refuse: [["envoye", "Annuler le refus", "btn-ghost"]],
};

/**
 * Fiche d'un devis : le brouillon se modifie ; ensuite on suit son envoi, sa décision et ses relances.
 */
export const QuotePage = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { can } = useSession();
  const canManage = can("tour.manage");
  const [quote, setQuote] = useState(null);
  const [statuses, setStatuses] = useState([]);
  const [clients, setClients] = useState([]);
  const [error, setError] = useState(null);

  useEffect(() => {
    Promise.all([tourApi.quote(id), tourApi.quotes({ statut: "brouillon" }), tourApi.clients()])
      .then(([q, list, c]) => {
        setQuote(q);
        setStatuses(list.statuses);
        setClients(c.clients.filter((x) => !x.archived || x.id === q.client.id));
      })
      .catch((err) => setError(err.message));
  }, [id]);

  if (!quote)
    return (
      <p className={error ? "form-error" : "muted"} role="status">
        {error || "Chargement…"}
      </p>
    );
  const run = async (action) => {
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(err.message);
    }
  };
  const chip = quoteChip(quote, statuses);
  const draft = quote.status === "brouillon";

  return (
    <section className="admin">
      <h1>Gestion</h1>
      <AdminNav />
      <TourNav />
      <p className="small">
        <Link to="/gestion/tour/devis">← Devis</Link>
      </p>
      <div className="card">
        <div className="card-head">
          <h2>{quote.title}</h2>
          <span className={`chip ${chip.className}`}>{chip.label}</span>
        </div>
        <p className="muted small">
          {quote.number} · <Link to={`/gestion/tour/clients/${quote.client.id}`}>{quote.client.name}</Link>
          {quote.contact && ` · à l'attention de ${quote.contact.name}`}
        </p>
        <p className="small">
          {[
            quote.eventDay && `Prestation le ${shortDay(quote.eventDay)}`,
            quote.place,
            quote.issuedOn && `envoyé le ${shortDay(quote.issuedOn)}`,
            quote.validUntil && `valable jusqu'au ${shortDay(quote.validUntil)}`,
            quote.decidedOn && `${quote.status === "accepte" ? "accepté" : "refusé"} le ${shortDay(quote.decidedOn)}`,
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
        {quote.event && (
          <p className="small">
            🥁 <Link to={`/agenda/${quote.event.id}`}>{quote.event.title}</Link>
            <span className="muted">
              {" "}
              · {shortDay(quote.event.day)} · {PRESTATION_STATUS[quote.event.status]}
            </span>
          </p>
        )}
        {quote.invoice && (
          <p className="small">
            🧾 Facturé : <Link to={`/gestion/tour/factures/${quote.invoice.id}`}>{quote.invoice.number}</Link>
          </p>
        )}
        <p>
          <FileLink className="btn btn-secondary btn-small" href={tourApi.quotePdfUrl(quote.id)}>
            📄 {draft ? "Aperçu PDF" : "PDF du devis"}
          </FileLink>
        </p>
        {canManage && (
          <div className="form-actions start">
            {quote.status === "accepte" && !quote.invoice && (
              <button
                type="button"
                className="btn btn-primary btn-small"
                onClick={() => run(async () => navigate(`/gestion/tour/factures/${(await tourApi.createInvoice(quote.id)).id}`))}
              >
                Émettre la facture
              </button>
            )}
            {!quote.invoice &&
              ACTIONS[quote.status].map(([status, label, style]) => (
                <button
                  key={status}
                  type="button"
                  className={`btn btn-small ${style}`}
                  onClick={() => run(async () => setQuote(await tourApi.setQuoteStatus(quote.id, status)))}
                >
                  {label}
                </button>
              ))}
            {draft && (
              <button
                type="button"
                className="btn btn-ghost btn-small"
                onClick={() =>
                  window.confirm(`Supprimer le brouillon ${quote.number} ?`) &&
                  run(async () => {
                    await tourApi.deleteQuote(quote.id);
                    navigate("/gestion/tour/devis");
                  })
                }
              >
                Supprimer
              </button>
            )}
          </div>
        )}
        {canManage && quote.status === "envoye" && (
          <p className="muted small">
            {quote.event
              ? "Accepté : la prestation est confirmée dans l'agenda. Refusé : elle passe « sans suite » si elle était à confirmer."
              : "Accepté : la prestation est ajoutée à l'agenda, confirmée, à la date prévue (14 h, à ajuster)."}
          </p>
        )}
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
      </div>

      {draft && canManage ? (
        <QuoteEditor key={quote.id} quote={quote} clients={clients} onSaved={setQuote} />
      ) : (
        <DocumentLines doc={quote} />
      )}
      <QuoteReminders quote={quote} canManage={canManage} onChange={setQuote} />
    </section>
  );
};

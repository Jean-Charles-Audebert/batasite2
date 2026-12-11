import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { tourApi } from "../../lib/api";
import { AdminNav } from "../admin/AdminNav";
import { euros, shortDay } from "../treasury/money";
import { TourNav } from "./TourNav";
import { invoiceChip } from "./quoteFormat";

/**
 * Factures du Tour : les plus récentes d'abord, échéance en vue ; elles s'émettent depuis un devis accepté.
 */
export const InvoicesPage = () => {
  const [params, setParams] = useSearchParams();
  const status = params.get("statut") || "";
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    tourApi
      .invoices({ statut: status })
      .then(setData)
      .catch((err) => setError(err.message));
  }, [status]);

  if (!data)
    return (
      <p className="muted" role="status">
        {error || "Chargement…"}
      </p>
    );
  return (
    <section className="admin">
      <h1>Gestion</h1>
      <AdminNav />
      <TourNav />
      <div className="filters">
        <select
          value={status}
          onChange={(e) => setParams(e.target.value ? { statut: e.target.value } : {}, { replace: true })}
          aria-label="Statut"
        >
          <option value="">Toutes les factures</option>
          {data.statuses.map((s) => (
            <option key={s.key} value={s.key}>
              {s.label}
            </option>
          ))}
        </select>
      </div>
      <p className="muted small">
        Une facture s'émet depuis un <Link to="/gestion/tour/devis?statut=accepte">devis accepté</Link>.
      </p>
      <ul className="client-list">
        {data.invoices.map((i) => {
          const chip = invoiceChip(i);
          return (
            <li key={i.id} className="card client-card">
              <div className="entry-head">
                <Link to={`/gestion/tour/factures/${i.id}`}>
                  <strong>{i.title}</strong>
                </Link>
                <span className="entry-amount">{euros(i.total)}</span>
              </div>
              <p className="small">
                <span className={`chip ${chip.className}`}>{chip.label}</span>
                <span className="muted">
                  {" "}
                  {i.number} · {i.client.name} ·{" "}
                  {i.creditNote ? `annulée par l'avoir ${i.creditNote.number}` : `échéance le ${shortDay(i.dueOn)}`}
                </span>
              </p>
            </li>
          );
        })}
      </ul>
      {!data.invoices.length && <p className="muted">Aucune facture.</p>}
    </section>
  );
};

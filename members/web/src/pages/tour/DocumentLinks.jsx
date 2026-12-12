import { Link } from "react-router";
import { euros } from "../treasury/money";
import { invoiceChip } from "./quoteFormat";

// Devis et facture d'une prestation, avec leur état ; chacun mène à sa fiche dans le Tour
export const DocumentLinks = ({ quote, invoice }) => {
  if (!quote && !invoice) return <p className="muted small">Ni devis ni facture.</p>;
  const chip = invoice && invoiceChip(invoice);
  return (
    <ul className="document-links small">
      {quote && (
        <li>
          📝 Devis <Link to={`/gestion/tour/devis/${quote.id}`}>{quote.number}</Link>{" "}
          <span className="muted">· {quote.statusLabel}</span>
        </li>
      )}
      {invoice && (
        <li>
          🧾 Facture <Link to={`/gestion/tour/factures/${invoice.id}`}>{invoice.number}</Link>{" "}
          <span className={`chip ${chip.className}`}>{chip.label}</span>
          {invoice.status === "emise" && invoice.remaining > 0 && (
            <span className="muted"> · reste dû {euros(invoice.remaining)}</span>
          )}
        </li>
      )}
    </ul>
  );
};

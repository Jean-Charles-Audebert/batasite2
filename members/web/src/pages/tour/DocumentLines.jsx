import { euros } from "../treasury/money";

// Lignes et total d'un devis figé ou d'une facture, avec les précisions
export const DocumentLines = ({ doc }) => (
  <div className="card">
    <table className="quote-table">
      <thead>
        <tr>
          <th>Désignation</th>
          <th>Qté</th>
          <th>P.U.</th>
          <th>Montant</th>
        </tr>
      </thead>
      <tbody>
        {doc.lines.map((l) => (
          <tr key={l.id}>
            <td>{l.label}</td>
            <td>{String(l.quantity).replace(".", ",")}</td>
            <td>{euros(l.unitPrice)}</td>
            <td>{euros(l.amount)}</td>
          </tr>
        ))}
      </tbody>
      <tfoot>
        <tr>
          <th colSpan={3}>Total</th>
          <th>{euros(doc.total)}</th>
        </tr>
      </tfoot>
    </table>
    {doc.notes && <p className="small entry-notes">{doc.notes}</p>}
  </div>
);

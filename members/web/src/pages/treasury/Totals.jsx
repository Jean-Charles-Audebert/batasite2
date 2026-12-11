import { euros } from "./money";

// Totaux d'un exercice : recettes et dépenses réglées (et prévues), solde réel et prévu
export const Totals = ({ totals }) => (
  <div className="card treasury-totals">
    <div>
      <span className="muted small">Recettes</span>
      <strong>{euros(totals.recettes.reglee)}</strong>
      {totals.recettes.prevue > 0 && <span className="muted small">+ {euros(totals.recettes.prevue)} prévues</span>}
    </div>
    <div>
      <span className="muted small">Dépenses</span>
      <strong>{euros(totals.depenses.reglee)}</strong>
      {totals.depenses.prevue > 0 && <span className="muted small">+ {euros(totals.depenses.prevue)} prévues</span>}
    </div>
    <div>
      <span className="muted small">Solde</span>
      <strong className={totals.solde < 0 ? "negative" : ""}>{euros(totals.solde)}</strong>
      {totals.soldePrevu !== totals.solde && <span className="muted small">{euros(totals.soldePrevu)} prévu</span>}
    </div>
  </div>
);

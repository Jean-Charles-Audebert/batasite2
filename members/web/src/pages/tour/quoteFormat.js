// Statuts des devis : pastille et libellé ; un devis envoyé dont la validité est passée est « expiré »
const CHIPS = { brouillon: "chip-off", envoye: "chip-todo", accepte: "chip-free", refuse: "chip-off" };

export const quoteChip = (quote, statuses) =>
  quote.expired
    ? { className: "chip-late", label: "Expiré" }
    : { className: CHIPS[quote.status], label: statuses.find((s) => s.key === quote.status)?.label };

// Statut d'une prestation de l'agenda
export const PRESTATION_STATUS = {
  a_confirmer: "À confirmer",
  confirme: "Confirmée",
  annule: "Annulée",
  sans_suite: "Sans suite",
};

// Facture : annulée, payée, échue (échéance passée sans paiement complet), en partie payée ou émise
export const invoiceChip = (invoice) => {
  if (invoice.status === "annulee") return { className: "chip-off", label: "Annulée" };
  if (invoice.remaining <= 0) return { className: "chip-free", label: "Payée" };
  if (invoice.overdue) return { className: "chip-late", label: "Échue" };
  return { className: "chip-todo", label: invoice.paid > 0 ? "En partie payée" : "Émise" };
};

export const emptyLine = () => ({ label: "", quantity: "1", unitPrice: "" });

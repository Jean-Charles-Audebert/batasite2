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

export const emptyLine = () => ({ label: "", quantity: "1", unitPrice: "" });

// Statuts des devis : pastille et libellé ; un devis envoyé dont la validité est passée est « expiré »
const CHIPS = { brouillon: "chip-off", envoye: "chip-todo", accepte: "chip-free", refuse: "chip-off" };

export const quoteChip = (quote, statuses) =>
  quote.expired
    ? { className: "chip-late", label: "Expiré" }
    : { className: CHIPS[quote.status], label: statuses.find((s) => s.key === quote.status)?.label };

export const emptyLine = () => ({ label: "", quantity: "1", unitPrice: "" });

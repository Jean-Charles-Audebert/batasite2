// Montants en euros, à la française : « 1 234,50 € »
const EURO = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" });
export const euros = (amount) => EURO.format(amount);

// Jour « AAAA-MM-JJ » -> « 15 mars 2027 », « 1er octobre 2026 »
export const shortDay = (iso) =>
  new Date(`${iso}T12:00:00`)
    .toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" })
    .replace(/^1 /, "1er ");

export const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

export const KIND_LABELS = { recette: "Recette", depense: "Dépense" };
export const STATUS_LABELS = { prevue: "Prévue", reglee: "Réglée" };

// Réglé, et prévu s'il y en a : « 200,00 € (+ 50,00 € prévus) »
export const withPlanned = (amounts) => `${euros(amounts.reglee)}${amounts.prevue ? ` (+ ${euros(amounts.prevue)} prévus)` : ""}`;

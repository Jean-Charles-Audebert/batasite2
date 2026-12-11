/**
 * Exercice comptable, distinct des saisons : il commence le 1er du mois config.fiscalYearStartMonth
 * (octobre par défaut) et dure un an. Libellé « 2026-2027 », ou « 2026 » s'il commence en janvier.
 */
const { config } = require("../config");

const pad = (n) => String(n).padStart(2, "0");

// Date « AAAA-MM-JJ » (ou objet Date) -> libellé de son exercice
const fiscalYearOf = (day) => {
  const iso = typeof day === "string" ? day : day.toISOString().slice(0, 10);
  const [year, month] = iso.split("-").map(Number);
  const start = config.fiscalYearStartMonth;
  if (start === 1) return String(year);
  const first = month >= start ? year : year - 1;
  return `${first}-${first + 1}`;
};

// Libellé -> premier et dernier jour de l'exercice
const boundsOf = (label) => {
  const first = Number(label.slice(0, 4));
  const start = config.fiscalYearStartMonth;
  const end = new Date(Date.UTC(first + 1, start - 1, 0)); // veille du même jour un an plus tard
  return { start: `${first}-${pad(start)}-01`, end: end.toISOString().slice(0, 10) };
};

const isFiscalYear = (label) => /^\d{4}(-\d{4})?$/.test(String(label || ""));

module.exports = { fiscalYearOf, boundsOf, isFiscalYear };

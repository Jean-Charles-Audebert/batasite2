/**
 * Tailles de vêtements : texte libre (« M », « 38 », « 10 ans »), classées dans un ordre naturel :
 * tailles lettres de la plus petite à la plus grande, puis tailles chiffrées, puis le reste.
 */
const LETTERS = ["XXS", "XS", "S", "M", "L", "XL", "XXL", "XXXL", "4XL", "5XL"];

const normalizeSize = (size) => String(size).trim().toUpperCase().replace(/\s+/g, " ");

const rank = (size) => {
  const s = normalizeSize(size);
  const letter = LETTERS.indexOf(s);
  if (letter >= 0) return [0, letter, s];
  const number = Number.parseFloat(s);
  if (Number.isFinite(number)) return [1, number, s];
  return [2, 0, s];
};

const compareSizes = (a, b) => {
  const [ga, va, sa] = rank(a);
  const [gb, vb, sb] = rank(b);
  return ga - gb || va - vb || sa.localeCompare(sb, "fr");
};

module.exports = { normalizeSize, compareSizes };

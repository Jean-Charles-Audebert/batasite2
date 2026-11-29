/**
 * Pupitres : liste fixe, dans l'ordre d'affichage du trombinoscope.
 * Le préfixe correspond aux codes des instruments (B1-01, 2B-03, CC-09…).
 */
const PUPITRES = Object.freeze([
  { key: "basse1", label: "Basse 1", prefix: "B1" },
  { key: "basse2", label: "Basse 2", prefix: "B2" },
  { key: "dobra", label: "Dobra", prefix: "2B" },
  { key: "caixa", label: "Caixa", prefix: "CC" },
  { key: "repinique", label: "Répinique", prefix: "R" },
]);

const PUPITRE_KEYS = PUPITRES.map((p) => p.key);
const pupitreLabel = (key) => PUPITRES.find((p) => p.key === key)?.label || null;

module.exports = { PUPITRES, PUPITRE_KEYS, pupitreLabel };

/**
 * Pupitres de l'organisation (config/organisation.js), dans l'ordre d'affichage du trombinoscope.
 * Le préfixe correspond aux codes des instruments (CX-09, RP-perso01…).
 */
const { organisation } = require("../config/organisation");

const PUPITRES = Object.freeze(organisation.sections.map((s) => Object.freeze({ key: s.key, label: s.label, prefix: s.prefix })));
const PUPITRE_KEYS = PUPITRES.map((p) => p.key);
const pupitreLabel = (key) => PUPITRES.find((p) => p.key === key)?.label || null;

module.exports = { PUPITRES, PUPITRE_KEYS, pupitreLabel };

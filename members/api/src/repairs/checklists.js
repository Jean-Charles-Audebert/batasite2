/**
 * Questionnaires de signalement. Source unique : l'API les valide et le front les affiche.
 * Les types de réparation et les questions « lumières » par pupitre viennent de config/organisation.js.
 */
const { organisation, repairTypes } = require("../config/organisation");

const ANSWERS = Object.freeze({
  oui: "Oui",
  non: "Non",
  non_verifie: "Pas vérifié",
});

const TYPES = Object.freeze(repairTypes.map((t) => Object.freeze({ key: t.key, label: t.label, icon: t.icon || null })));

// Questions à poser pour un type de problème et un pupitre
const questionsFor = (type, pupitre) => (type === "lumieres" ? organisation.lights?.checklists?.[pupitre] || [] : []);

const typeLabel = (key) => TYPES.find((t) => t.key === key)?.label || organisation.repairTypes.find((t) => t.key === key)?.label || key;

module.exports = { ANSWERS, TYPES, questionsFor, typeLabel };

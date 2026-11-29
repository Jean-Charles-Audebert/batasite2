/**
 * Questionnaires de signalement. Source unique : l'API les valide et le front les affiche.
 *
 * Lumières :
 *  - Basse 1 / Basse 2 (un seul module = batterie) : charge de la batterie, état du câble ;
 *  - autres pupitres (batterie + module de commande) : charge, câbles module > LED et batterie > module,
 *    puis la panne persiste-t-elle avec une autre batterie / un autre module / un autre câble batterie > module.
 */
const ANSWERS = Object.freeze({
  oui: "Oui",
  non: "Non",
  non_verifie: "Pas vérifié",
});

const LIGHT_BASSES = [
  { key: "batterie_chargee", label: "La batterie est-elle chargée ?" },
  { key: "cable_ok", label: "Le câble est-il en bon état ?" },
];

const LIGHT_OTHERS = [
  { key: "batterie_chargee", label: "La batterie est-elle chargée ?" },
  { key: "cable_module_led_ok", label: "Le câble module > LED est-il en bon état ?" },
  { key: "cable_batterie_module_ok", label: "Le câble batterie > module est-il en bon état ?" },
  { key: "panne_autre_batterie", label: "La panne est-elle toujours présente avec une autre batterie ?" },
  { key: "panne_autre_module", label: "La panne est-elle toujours présente avec un autre module ?" },
  { key: "panne_autre_cable", label: "La panne est-elle toujours présente avec un autre câble batterie > module ?" },
];

const TYPES = Object.freeze([
  { key: "peau", label: "Changer la peau" },
  { key: "lumieres", label: "Problème de lumières" },
  { key: "autre", label: "Autre problème" },
]);

const isBass = (pupitre) => pupitre === "basse1" || pupitre === "basse2";

// Questions à poser pour un type de problème et un pupitre
const questionsFor = (type, pupitre) => (type === "lumieres" ? (isBass(pupitre) ? LIGHT_BASSES : LIGHT_OTHERS) : []);

const typeLabel = (key) => TYPES.find((t) => t.key === key)?.label || key;

module.exports = { ANSWERS, TYPES, questionsFor, typeLabel, isBass };

/**
 * Organisation servie par cette instance : identité, pupitres, matériel lumière, types de réparation
 * et paramètres du jeu de démonstration. Tout ce qui est propre à un ensemble vit ici, pas dans le code.
 *
 * Choix de l'organisation (obligatoire) :
 *  - ORG_CONFIG_FILE : fichier JSON complet, de même forme que les préréglages ci-dessous
 *    (un logo relatif est cherché à côté de ce fichier) ;
 *  - sinon ORG_PRESET : nom d'un préréglage de ce fichier.
 */
const fs = require("fs");
const path = require("path");

// Questionnaires lumière réutilisables
const LIGHT_CHECK_SIMPLE = [
  { key: "batterie_chargee", label: "La batterie est-elle chargée ?" },
  { key: "cable_ok", label: "Le câble est-il en bon état ?" },
];
const LIGHT_CHECK_FULL = [
  { key: "batterie_chargee", label: "La batterie est-elle chargée ?" },
  { key: "cable_module_led_ok", label: "Le câble module > LED est-il en bon état ?" },
  { key: "cable_batterie_module_ok", label: "Le câble batterie > module est-il en bon état ?" },
  { key: "panne_autre_batterie", label: "La panne est-elle toujours présente avec une autre batterie ?" },
  { key: "panne_autre_module", label: "La panne est-elle toujours présente avec un autre module ?" },
  { key: "panne_autre_cable", label: "La panne est-elle toujours présente avec un autre câble batterie > module ?" },
];
// Kit simple : la batterie alimente directement les LED ; kit complet : avec un module de commande
const KIT_SIMPLE = ["batterie", "cable_batterie_module"];
const KIT_FULL = ["batterie", "module_commande", "cable_batterie_module", "cable_module_led"];

const LIGHT_TYPES = [
  { key: "batterie", label: "Batterie", prefix: "BAT" },
  { key: "module_commande", label: "Module de commande", prefix: "MOD" },
  { key: "cable_batterie_module", label: "Câble batterie > module", prefix: "CBM" },
  { key: "cable_module_led", label: "Câble module > LED", prefix: "CML" },
];

const REPAIR_TYPES = [
  { key: "peau", label: "Changer la peau", icon: "🥁" },
  { key: "lumieres", label: "Problème de lumières", icon: "💡", lightsOnly: true },
  { key: "autre", label: "Autre problème", icon: "🛠️" },
];

const PRESETS = {
  // Batala La Rochelle
  batala: {
    name: "Batala La Rochelle",
    shortName: "Batala",
    appName: "Batala LR",
    description: "L'application des membres de Batala La Rochelle",
    logo: path.join(__dirname, "brands/batala/logo.png"),
    theme: { primary: "#c8282d", primaryDark: "#9e1c21", background: "#f4f1ee", line: "#e3ded8" },
    sectionLabel: { singular: "Pupitre", plural: "Pupitres" },
    instrumentCodeExample: "CC-09, R-perso01…",
    outfitExample: "T-shirt rouge Batala",
    sections: [
      { key: "basse1", label: "Basse 1", prefix: "B1" },
      { key: "basse2", label: "Basse 2", prefix: "B2" },
      { key: "dobra", label: "Dobra", prefix: "2B" },
      { key: "caixa", label: "Caixa", prefix: "CC" },
      { key: "repinique", label: "Répinique", prefix: "R" },
    ],
    repairTypes: REPAIR_TYPES,
    lights: {
      enabled: true,
      types: LIGHT_TYPES,
      kits: { basse1: KIT_SIMPLE, basse2: KIT_SIMPLE, dobra: KIT_FULL, caixa: KIT_FULL, repinique: KIT_FULL },
      checklists: {
        basse1: LIGHT_CHECK_SIMPLE,
        basse2: LIGHT_CHECK_SIMPLE,
        dobra: LIGHT_CHECK_FULL,
        caixa: LIGHT_CHECK_FULL,
        repinique: LIGHT_CHECK_FULL,
      },
    },
    demo: {
      place: {
        city: "La Rochelle",
        postalCode: "17000",
        emailDomain: "demo.batala-lr.invalid",
        quoteName: "Batala Démo",
        quoteEmail: "contact@batala-exemple.fr",
        venues: [
          ["Salle municipale de Laleu", "Rue du Jura, La Rochelle", 46.1735, -1.1866],
          ["Salle municipale de Villeneuve", "Avenue Billaud-Varenne, La Rochelle", 46.1492, -1.1225],
          ["Plage de la Concurrence", "Avenue Michel Crépeau, La Rochelle", 46.1546, -1.1597],
        ],
      },
      parc: [
        { section: "basse1", count: 9, weight: 9.5, light: 1 },
        { section: "basse2", count: 9, weight: 8.5, light: 1 },
        { section: "dobra", count: 15, weight: 5.5, light: 0.8 },
        { section: "caixa", count: 17, weight: 3.2, light: 0.6 },
        { section: "repinique", count: 14, weight: 2.4, light: 0.5 },
      ],
      personal: [
        ["CC-perso01", "caixa"],
        ["R-perso01", "repinique"],
        ["R-perso02", "repinique"],
      ],
      distribution: ["basse1", "basse1", "basse2", "basse2", "dobra", "dobra", "dobra", "caixa", "caixa", "caixa", "repinique", "repinique"],
      personaSections: {
        membre: "caixa",
        meneur: "repinique",
        elu_instru: "basse1",
        suppleant_instru: "dobra",
        elu_tresorerie: "basse2",
        elu_costume: "caixa",
        elu_tour: "repinique",
        bureau: "caixa",
        admin_site: "dobra",
      },
      secondSections: ["caixa", "repinique"],
      // Parc réel exporté de l'ancienne appli (DATA_DIR/instruments.json), s'il est présent
      realParc: true,
    },
  },

  // Démo publique : batucada fictive
  "batucada-exemplo": {
    name: "Batucada Exemplo",
    shortName: "Exemplo",
    appName: "Exemplo",
    description: "L'espace des membres de la Batucada Exemplo",
    theme: { primary: "#0f766e", primaryDark: "#115e59", background: "#f1f5f4", line: "#d7e2df" },
    sectionLabel: { singular: "Pupitre", plural: "Pupitres" },
    instrumentCodeExample: "CX-09, RP-perso01…",
    outfitExample: "T-shirt de l'ensemble",
    sections: [
      { key: "surdo1", label: "Surdo 1", prefix: "S1" },
      { key: "surdo2", label: "Surdo 2", prefix: "S2" },
      { key: "surdo3", label: "Surdo 3", prefix: "S3" },
      { key: "caixa", label: "Caixa", prefix: "CX" },
      { key: "repique", label: "Repique", prefix: "RP" },
      { key: "tamborim", label: "Tamborim", prefix: "TB" },
      { key: "agogo", label: "Agogô", prefix: "AG" },
    ],
    repairTypes: REPAIR_TYPES,
    lights: {
      enabled: true,
      types: LIGHT_TYPES,
      // Kit prêté selon le pupitre ; un pupitre absent n'a pas de lumières
      kits: { surdo1: KIT_SIMPLE, surdo2: KIT_SIMPLE, surdo3: KIT_SIMPLE, caixa: KIT_FULL, repique: KIT_FULL },
      checklists: {
        surdo1: LIGHT_CHECK_SIMPLE,
        surdo2: LIGHT_CHECK_SIMPLE,
        surdo3: LIGHT_CHECK_SIMPLE,
        caixa: LIGHT_CHECK_FULL,
        repique: LIGHT_CHECK_FULL,
      },
    },
    demo: {
      place: {
        city: "Ville-Exemple",
        postalCode: "99000",
        emailDomain: "demo.exemple.invalid",
        quoteEmail: "contact@exemple.org",
        venues: [
          ["Salle des fêtes du Centre", "Rue de la Mairie, Ville-Exemple", 46.1735, -1.1866],
          ["Gymnase des Tilleuls", "Avenue des Tilleuls, Ville-Exemple", 46.1492, -1.1225],
          ["Plage du Phare", "Promenade du Phare, Ville-Exemple", 46.1546, -1.1597],
        ],
      },
      // Parc fictif : nombre d'instruments, poids moyen (kg), part avec lumière
      parc: [
        { section: "surdo1", count: 8, weight: 9.5, light: 1 },
        { section: "surdo2", count: 8, weight: 8.5, light: 1 },
        { section: "surdo3", count: 6, weight: 7.5, light: 1 },
        { section: "caixa", count: 20, weight: 3.2, light: 0.6 },
        { section: "repique", count: 13, weight: 2.4, light: 0.5 },
        { section: "tamborim", count: 12, weight: 0.4, light: 0 },
        { section: "agogo", count: 7, weight: 0.8, light: 0 },
      ],
      personal: [
        ["CX-perso01", "caixa"],
        ["RP-perso01", "repique"],
        ["TB-perso01", "tamborim"],
      ],
      // Répartition des membres actifs par pupitre (les derniers restent sans instrument)
      distribution: ["surdo1", "surdo2", "surdo3", "caixa", "caixa", "caixa", "repique", "repique", "tamborim", "tamborim", "agogo"],
      // Pupitre de l'instrument principal des profils de démonstration
      personaSections: {
        membre: "caixa",
        meneur: "repique",
        elu_instru: "surdo1",
        suppleant_instru: "surdo2",
        elu_tresorerie: "tamborim",
        elu_costume: "caixa",
        elu_tour: "repique",
        bureau: "caixa",
        admin_site: "agogo",
      },
      // Second instrument joué par quelques membres
      secondSections: ["caixa", "tamborim"],
    },
  },
};

const validate = (org) => {
  const keys = new Set();
  const prefixes = new Set();
  if (!org.name || !org.shortName) throw new Error("Organisation : name et shortName obligatoires");
  if (!Array.isArray(org.sections) || !org.sections.length) throw new Error("Organisation : au moins un pupitre");
  for (const s of org.sections) {
    if (!/^[a-z0-9_]{1,30}$/.test(s.key)) throw new Error(`Organisation : clé de pupitre invalide « ${s.key} »`);
    if (keys.has(s.key) || prefixes.has(s.prefix)) throw new Error(`Organisation : pupitre en double « ${s.key} »`);
    keys.add(s.key);
    prefixes.add(s.prefix);
  }
  if (!Array.isArray(org.repairTypes) || !org.repairTypes.length) throw new Error("Organisation : au moins un type de réparation");
  for (const k of Object.keys(org.lights?.kits || {})) {
    if (!keys.has(k)) throw new Error(`Organisation : kit lumière pour un pupitre inconnu « ${k} »`);
  }
  if (org.logo && !fs.existsSync(org.logo)) throw new Error(`Organisation : logo introuvable (${org.logo})`);
  return org;
};

const loadOrganisation = () => {
  if (process.env.ORG_CONFIG_FILE) {
    const file = path.resolve(process.env.ORG_CONFIG_FILE);
    const org = JSON.parse(fs.readFileSync(file, "utf8"));
    if (org.logo) org.logo = path.resolve(path.dirname(file), org.logo);
    return validate(org);
  }
  const name = process.env.ORG_PRESET;
  if (!name) throw new Error("ORG_PRESET ou ORG_CONFIG_FILE obligatoire (organisation servie)");
  if (!PRESETS[name]) throw new Error(`Préréglage d'organisation inconnu : ${name} (${Object.keys(PRESETS).join(", ")})`);
  return validate(PRESETS[name]);
};

const organisation = Object.freeze(loadOrganisation());
const lightsEnabled = Boolean(organisation.lights?.enabled);

// Types de réparation disponibles (le type « lumières » disparaît sans module lumière)
const repairTypes = organisation.repairTypes.filter((t) => lightsEnabled || !t.lightsOnly);

// Configuration publique, servie au navigateur (aucun secret, ni chemin de fichier)
const publicOrganisation = () => ({
  name: organisation.name,
  shortName: organisation.shortName,
  appName: organisation.appName || organisation.shortName,
  description: organisation.description,
  theme: organisation.theme,
  sectionLabel: organisation.sectionLabel,
  sections: organisation.sections,
  instrumentCodeExample: organisation.instrumentCodeExample,
  outfitExample: organisation.outfitExample,
  repairTypes,
  lights: { enabled: lightsEnabled, sections: Object.keys(organisation.lights?.kits || {}) },
});

module.exports = { organisation, lightsEnabled, repairTypes, publicOrganisation, PRESETS };

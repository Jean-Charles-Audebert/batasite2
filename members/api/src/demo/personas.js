/**
 * Profils de démonstration proposés sur l'écran « Essayer en tant que… ».
 * Chaque profil correspond à un membre fictif créé par le jeu de données de démo.
 */
const PERSONAS = [
  {
    key: "membre",
    label: "Membre",
    description: "Un membre sans responsabilité : trombinoscope, profils, son profil, signalements.",
  },
  {
    key: "meneur",
    label: "Meneur",
    description: "Consulte tout, y compris les coordonnées masquées et les cotisations, sans rien modifier.",
  },
  {
    key: "elu_instru",
    label: "Élu Com' Instru (Bureau)",
    description: "Référent officiel des instruments : attributions, réparations, matériel lumière.",
  },
  {
    key: "suppleant_instru",
    label: "Suppléant Com' Instru",
    description: "Au bureau, avec les mêmes droits que l'élu sur les instruments.",
  },
  {
    key: "elu_tresorerie",
    label: "Élu Com' Trésorerie (Bureau)",
    description: "Tient la trésorerie : écritures, justificatifs, cotisations et cautions.",
  },
  {
    key: "elu_costume",
    label: "Élu Com' Costume (Bureau)",
    description: "Gère les collections de costumes et leur stock.",
  },
  {
    key: "elu_tour",
    label: "Élu Com' Tour (Bureau)",
    description: "Gère les clients des prestations et leurs organisateurs, puis les devis et les factures.",
  },
  {
    key: "bureau",
    label: "Élu Com' Communication (Bureau)",
    description: "Comme tout le bureau : gère les membres, les saisons, les rôles et les commissions. Consulte les instruments.",
  },
  {
    key: "admin_site",
    label: "Admin du site",
    description: "Gestion complète, dont la suppression définitive des données.",
  },
];

module.exports = { PERSONAS };

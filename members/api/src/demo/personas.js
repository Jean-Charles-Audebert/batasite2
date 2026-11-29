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
    description: "Mêmes droits que l'élu sur les instruments, sans être au bureau.",
  },
  {
    key: "elu_tresorerie",
    label: "Élu Com' Trésorerie (Bureau)",
    description: "Gère les cotisations et les cautions.",
  },
  {
    key: "bureau",
    label: "Bureau",
    description: "Gère les membres, les saisons, les rôles et les commissions. Consulte les instruments.",
  },
  {
    key: "admin_site",
    label: "Admin du site",
    description: "Gestion complète, dont la suppression définitive des données.",
  },
  {
    key: "super_admin",
    label: "Super admin",
    description: "Accès à tout, y compris aux fonctionnalités futures. Statut invisible pour les autres membres.",
  },
];

module.exports = { PERSONAS };

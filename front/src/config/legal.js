/**
 * Informations des mentions légales (loi LCEN, art. 6) et de la politique de confidentialité.
 * Les champs à null doivent être complétés par l'association avant la mise en ligne.
 */
export const LEGAL = {
  // Éditeur du site
  associationName: null, // ex. « Association Batala La Rochelle »
  associationStatus: "Association loi 1901",
  address: null, // adresse du siège social
  rna: null, // numéro RNA (W…), optionnel
  publicationDirector: null, // en général le ou la président·e
  contactEmail: null, // adresse de contact affichée

  // Hébergement
  host: {
    name: "OVH SAS",
    address: "2 rue Kellermann, 59100 Roubaix, France",
    website: "https://www.ovhcloud.com",
  },
  cdn: {
    name: "Cloudflare, Inc.",
    address: "101 Townsend St, San Francisco, CA 94107, États-Unis",
    website: "https://www.cloudflare.com",
  },

  // Conservation des messages du formulaire de contact
  contactRetention: "le temps nécessaire au traitement de la demande, et au plus 3 ans",
};

export const LEGAL_COMPLETE = ["associationName", "address", "publicationDirector", "contactEmail"].every(
  (key) => Boolean(LEGAL[key])
);

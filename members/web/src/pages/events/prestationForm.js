// Champs pratiques d'une prestation : clé du formulaire, libellé, type de saisie, longueur max
export const FIELDS = [
  ["meetingTime", "Rendez-vous sur place", "time"],
  ["departureTime", "Départ (covoiturage)", "time"],
  ["feeAmount", "Cachet (€)", "number"],
  ["feeNote", "Ou cachet en clair", "text", 120, "Au chapeau, défraiement…"],
  ["costumeTop", "Costume : haut", "text", 120, "T-shirt rouge Batala"],
  ["costumeBottom", "Costume : bas", "text", 120, "Pantalon noir"],
  ["meal", "Repas", "text", 200],
  ["drinks", "Boissons", "text", 200],
];

export const PRESTATION_KEYS = [...FIELDS.map(([key]) => key), "practicalInfo", "bureauNotes"];

// Valeurs du formulaire (texte) à partir d'un événement
export const prestationForm = (event) => Object.fromEntries(PRESTATION_KEYS.map((k) => [k, event?.[k] ?? ""]));

// Valeurs envoyées à l'API : vide = effacé ; le cachet est un nombre
export const prestationPayload = (form) =>
  Object.fromEntries(
    PRESTATION_KEYS.map((k) => [k, form[k] === "" ? null : k === "feeAmount" ? Number(form[k]) : form[k]])
  );

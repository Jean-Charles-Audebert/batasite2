// Champs texte d'une prestation : clé du formulaire, libellé, type de saisie, longueur max, exemple
export const FIELDS = [
  ["respondBy", "Réponse avant le", "date"],
  ["meetingTime", "Rendez-vous sur place", "time"],
  ["departureTime", "Départ (covoiturage)", "time"],
  ["carpoolPoint", "Point de covoiturage", "text", 200, "Parking du stade"],
  ["parking", "Parking sur place", "text", 200],
  ["feeAmount", "Cachet (€)", "number"],
  ["feeNote", "Ou cachet en clair", "text", 120, "Au chapeau, défraiement…"],
  ["costumeTop", "Costume : haut", "text", 120, "T-shirt rouge Batala"],
  ["costumeBottom", "Costume : bas", "text", 120, "Pantalon noir"],
  ["meal", "Repas", "text", 200],
  ["drinks", "Boissons", "text", 200],
];

const TEXT_KEYS = [...FIELDS.map(([key]) => key), "practicalInfo", "bureauNotes"];

// Valeurs du formulaire à partir d'un événement
export const prestationForm = (event) => ({
  ...Object.fromEntries(TEXT_KEYS.map((k) => [k, event?.[k] ?? ""])),
  truck: event?.truck ?? false,
  truckDriverId: event?.truckDriver ? String(event.truckDriver.id) : "",
});

// Valeurs envoyées à l'API : vide = effacé ; le cachet est un nombre ; sans camion, pas de chauffeur
export const prestationPayload = (form) => ({
  ...Object.fromEntries(TEXT_KEYS.map((k) => [k, form[k] === "" ? null : k === "feeAmount" ? Number(form[k]) : form[k]])),
  truck: form.truck,
  truckDriverId: form.truck && form.truckDriverId ? Number(form.truckDriverId) : null,
});

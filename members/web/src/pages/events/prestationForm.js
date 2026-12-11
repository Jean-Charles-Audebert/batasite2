// Champs texte d'une prestation : clé du formulaire, libellé, type de saisie, longueur max, exemple
export const FIELDS = [
  ["respondBy", "Réponse avant le", "date"],
  ["meetingTime", "Rendez-vous sur place", "time"],
  ["departureTime", "Départ (covoiturage)", "time"],
  ["carpoolPoint", "Point de covoiturage", "text", 200, "Parking du stade"],
  ["tripKm", "Km aller-retour (défraiements)", "number"],
  ["parking", "Parking sur place", "text", 200],
  ["feeAmount", "Cachet (€)", "number"],
  ["feeNote", "Ou cachet en clair", "text", 120, "Au chapeau, défraiement…"],
  ["meal", "Repas", "text", 200],
  ["drinks", "Boissons", "text", 200],
];

// Costume : haut et bas choisis dans les collections, ou décrits en clair
export const COSTUME_PARTS = [
  ["Top", "haut", "T-shirt rouge Batala"],
  ["Bottom", "bas", "Pantalon noir"],
];
const COLLECTION_KEYS = COSTUME_PARTS.map(([part]) => `costume${part}CollectionId`);
const TEXT_KEYS = [
  ...FIELDS.map(([key]) => key),
  ...COSTUME_PARTS.map(([part]) => `costume${part}`),
  "practicalInfo",
  "bureauNotes",
];

// Valeurs du formulaire à partir d'un événement
export const prestationForm = (event) => ({
  ...Object.fromEntries(TEXT_KEYS.map((k) => [k, event?.[k] ?? ""])),
  ...Object.fromEntries(
    COSTUME_PARTS.map(([part]) => [`costume${part}CollectionId`, String(event?.[`costume${part}Collection`]?.id ?? "")]),
  ),
  truck: event?.truck ?? false,
  truckDriverId: event?.truckDriver ? String(event.truckDriver.id) : "",
  clientId: event?.client ? String(event.client.id) : "",
  clientContactId: event?.organizer ? String(event.organizer.id) : "",
});

// Valeurs envoyées à l'API : vide = effacé ; cachet et km sont des nombres ; sans camion, pas de chauffeur
const NUMBER_KEYS = ["feeAmount", "tripKm"];
export const prestationPayload = (form) => ({
  ...Object.fromEntries(TEXT_KEYS.map((k) => [k, form[k] === "" ? null : NUMBER_KEYS.includes(k) ? Number(form[k]) : form[k]])),
  ...Object.fromEntries(COLLECTION_KEYS.map((k) => [k, form[k] ? Number(form[k]) : null])),
  truck: form.truck,
  truckDriverId: form.truck && form.truckDriverId ? Number(form.truckDriverId) : null,
  clientId: form.clientId ? Number(form.clientId) : null,
  clientContactId: form.clientId && form.clientContactId ? Number(form.clientContactId) : null,
});

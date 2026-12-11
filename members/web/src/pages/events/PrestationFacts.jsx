import { PrestationCostume } from "./PrestationCostume";

const hour = (time) => time?.replace(":", "h");
const day = (iso) =>
  iso && new Date(`${iso}T12:00`).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });
const euros = (amount) => amount.toLocaleString("fr-FR", { style: "currency", currency: "EUR", maximumFractionDigits: 2 });

// Organisateur : nom, rôle, et téléphone cliquable pour le bureau et les meneurs
const organizerLabel = ({ name, role, phone }) => (
  <>
    {name}
    {role && <span className="muted"> ({role})</span>}
    {phone && (
      <>
        {" · "}
        <a href={`tel:${phone.replace(/\s/g, "")}`}>{phone}</a>
      </>
    )}
  </>
);

// Cachet : montant et/ou mention (« au chapeau »)
const feeLabel = (e) => [e.feeAmount !== null ? euros(e.feeAmount) : null, e.feeNote].filter(Boolean).join(" · ") || null;

/**
 * Détails pratiques d'une prestation, en lignes de la liste « facts » de la fiche.
 * Seules les lignes renseignées s'affichent.
 */
export const PrestationFacts = ({ event: e }) => {
  const hasCostume = [e.costumeTop, e.costumeBottom, e.costumeTopCollection, e.costumeBottomCollection].some(Boolean);
  const rows = [
    ["Client", e.client?.name],
    ["Organisateur", e.organizer && organizerLabel(e.organizer)],
    ["Réponse avant le", day(e.respondBy)],
    ["Rendez-vous", hour(e.meetingTime)],
    [
      "Départ",
      [hour(e.departureTime), e.carpoolPoint, e.tripKm && `${String(e.tripKm).replace(".", ",")} km aller-retour`]
        .filter(Boolean)
        .join(" · "),
    ],
    ["Parking", e.parking],
    ["Camion", e.truck && (e.truckDriver ? `Oui, conduit par ${e.truckDriver.displayName}` : "Oui, chauffeur à trouver")],
    ["Cachet", feeLabel(e)],
    ["Costume", hasCostume && <PrestationCostume event={e} />],
    ["Repas", e.meal],
    ["Boissons", e.drinks],
  ];
  return rows
    .filter(([, value]) => value)
    .map(([label, value]) => (
      <div key={label} className="fact-row">
        <dt>{label}</dt>
        <dd>{value}</dd>
      </div>
    ));
};

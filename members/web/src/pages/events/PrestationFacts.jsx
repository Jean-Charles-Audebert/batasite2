const hour = (time) => time?.replace(":", "h");
const day = (iso) => iso && new Date(`${iso}T12:00`).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });
const euros = (amount) => amount.toLocaleString("fr-FR", { style: "currency", currency: "EUR", maximumFractionDigits: 2 });

// Cachet : montant et/ou mention (« au chapeau »)
const feeLabel = (e) => [e.feeAmount !== null ? euros(e.feeAmount) : null, e.feeNote].filter(Boolean).join(" · ") || null;

/**
 * Détails pratiques d'une prestation, en lignes de la liste « facts » de la fiche.
 * Seules les lignes renseignées s'affichent.
 */
export const PrestationFacts = ({ event: e }) => {
  const costume = [e.costumeTop, e.costumeBottom].filter(Boolean).join(" · ");
  const rows = [
    ["Réponse avant le", day(e.respondBy)],
    ["Rendez-vous", hour(e.meetingTime)],
    ["Départ", [hour(e.departureTime), e.carpoolPoint].filter(Boolean).join(" · ")],
    ["Parking", e.parking],
    ["Camion", e.truck && (e.truckDriver ? `Oui, conduit par ${e.truckDriver.displayName}` : "Oui, chauffeur à trouver")],
    ["Cachet", feeLabel(e)],
    ["Costume", costume],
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

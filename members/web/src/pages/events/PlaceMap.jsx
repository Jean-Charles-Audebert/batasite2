import { embedUrl, fullMapUrl, navigationLinks } from "./maps";

// Boutons d'itinéraire vers les applications de navigation (adresse ou coordonnées)
export const NavigationLinks = ({ target }) => (
  <div className="nav-links">
    {navigationLinks(target).map(([label, href]) => (
      <a key={label} className="btn btn-secondary btn-small" href={href} target="_blank" rel="noreferrer">
        {label}
      </a>
    ))}
  </div>
);

/**
 * Accès au lieu de l'événement : carte (si la position est connue), itinéraires,
 * et itinéraire vers le point de covoiturage s'il y en a un.
 */
export const PlaceMap = ({ event }) => {
  const target = event.venue
    ? { address: [event.venue.name, event.venue.address].filter(Boolean).join(", "), position: event.venue.position }
    : { address: event.place, position: event.position };
  if (!target.address) return null;

  return (
    <div className="card">
      <h2>Accès</h2>
      {target.position && (
        <>
          <iframe className="place-map" title={`Carte : ${target.address}`} src={embedUrl(target.position)} loading="lazy" />
          <p className="muted small">
            <a href={fullMapUrl(target.position)} target="_blank" rel="noreferrer">
              Agrandir la carte
            </a>
          </p>
        </>
      )}
      <p className="small">Y aller avec :</p>
      <NavigationLinks target={target} />
      {event.carpoolPoint && (
        <>
          <p className="small">Point de covoiturage, {event.carpoolPoint} :</p>
          <NavigationLinks target={{ address: event.carpoolPoint }} />
        </>
      )}
    </div>
  );
};

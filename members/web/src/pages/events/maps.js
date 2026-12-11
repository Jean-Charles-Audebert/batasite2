/**
 * Cartes et itinéraires : position { lat, lon } saisie à la main ou collée depuis un lien de carte,
 * carte OpenStreetMap intégrée, liens vers les applications de navigation.
 */
const num = (s) => Number(s.replace(",", "."));
const valid = (lat, lon) => Math.abs(lat) <= 90 && Math.abs(lon) <= 180;

// Lien Google Maps (…/@46.15,-1.15,17z ou ?q=46.15,-1.15), OpenStreetMap (mlat=…&mlon=… ou #map=17/46.15/-1.15),
// ou simples coordonnées : « 46.1594, -1.1514 », « 46,1594 ; -1,1514 »
const PATTERNS = [
  /@(-?\d+\.\d+),(-?\d+\.\d+)/,
  /[?&](?:q|query|ll|destination|daddr)=(-?\d+\.\d+),\s*(-?\d+\.\d+)/,
  /mlat=(-?\d+\.\d+)&mlon=(-?\d+\.\d+)/,
  /#map=\d+\/(-?\d+\.\d+)\/(-?\d+\.\d+)/,
  /^\s*(-?\d{1,3}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)\s*$/,
  /^\s*(-?\d{1,3}(?:[.,]\d+)?)\s*;?\s+(-?\d{1,3}(?:[.,]\d+)?)\s*$/,
];

// Texte saisi -> position ; null si vide ; undefined si non reconnu
export const parsePosition = (text) => {
  if (!text.trim()) return null;
  for (const pattern of PATTERNS) {
    const m = text.match(pattern);
    if (m && valid(num(m[1]), num(m[2]))) return { lat: num(m[1]), lon: num(m[2]) };
  }
  return undefined;
};

export const positionText = (position) => (position ? `${position.lat}, ${position.lon}` : "");

// Valeur à envoyer à l'API ; une saisie non reconnue arrête l'enregistrement
export const positionPayload = (text) => {
  const position = parsePosition(text);
  if (position === undefined) throw new Error("Position sur la carte non reconnue : collez des coordonnées ou un lien de carte");
  return position;
};

// Destination : coordonnées si connues, sinon adresse
const destination = ({ address, position }) => (position ? `${position.lat},${position.lon}` : encodeURIComponent(address));

export const navigationLinks = (target) => {
  const to = destination(target);
  return [
    ["Google Maps", `https://www.google.com/maps/dir/?api=1&destination=${to}`],
    ["Waze", target.position ? `https://waze.com/ul?ll=${to}&navigate=yes` : `https://waze.com/ul?q=${to}&navigate=yes`],
    ["Plans (Apple)", `https://maps.apple.com/?daddr=${to}`],
  ];
};

export const embedUrl = ({ lat, lon }) => {
  const box = [lon - 0.006, lat - 0.004, lon + 0.006, lat + 0.004].map((n) => n.toFixed(5)).join(",");
  return `https://www.openstreetmap.org/export/embed.html?bbox=${box}&layer=mapnik&marker=${lat},${lon}`;
};

export const fullMapUrl = ({ lat, lon }) => `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=17/${lat}/${lon}`;

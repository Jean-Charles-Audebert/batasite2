/**
 * Recherche d'un lieu sur la carte (« piscine de La Rochelle ») : Photon, moteur de recherche d'OpenStreetMap,
 * gratuit et sans clé. Seul le texte cherché est envoyé, depuis le serveur. Viennent d'abord les lieux publics
 * (équipements, salles, places), puis les rues, enfin commerces et logements ; à rang égal, les plus proches de
 * l'association. Le mobilier urbain (arrêts de bus, vélos en libre-service…) est écarté. Par courtoisie
 * envers ce service gratuit : une requête à la fois, espacées d'une seconde, résultats gardés une journée.
 */
const { HttpError } = require("../../../../shared/http");
const { config } = require("../config");

const LIMIT = 5;
const FETCHED = 12; // avant tri du bruit
const CACHE_MS = 24 * 3600 * 1000;
const CACHE_MAX = 500;
const GAP_MS = 1100;
const TIMEOUT_MS = 6000;
const cache = new Map();
let queue = Promise.resolve();

// Une requête à la fois, espacées d'au moins GAP_MS
const inTurn = (task) => {
  const run = queue.then(task);
  queue = run.catch(() => {}).then(() => new Promise((resolve) => setTimeout(resolve, GAP_MS)));
  return run;
};

// Objets OpenStreetMap sans intérêt comme lieu de rendez-vous
const NOISE = new Set([
  "bus_stop",
  "platform",
  "stop_position",
  "bicycle_rental",
  "car_sharing",
  "recycling",
  "waste_basket",
  "vending_machine",
  "charging_station",
  "parking_entrance",
  "bench",
  "post_box",
  "atm",
]);

// Rang d'un objet OpenStreetMap : 0 lieu public, 1 rue ou bâtiment, 2 commerce, artisan, logement
const HOMES = new Set(["apartments", "apartment", "house", "residential", "detached", "guest_house"]);
const rank = ({ osm_key: key, osm_value: value }) => {
  if (["shop", "craft", "office"].includes(key) || (key !== "highway" && HOMES.has(value))) return 2;
  if (["highway", "building"].includes(key)) return 1;
  return 0;
};

// Petits mots qui brouillent la recherche (« piscine de La Rochelle » -> « piscine La Rochelle »)
const tidy = (text) =>
  text
    .replace(/(^|\s)(de|du|des|d['’])(?=\s|$)/gi, " ")
    .replace(/\s+/g, " ")
    .trim();

// « Piscine Municipale Lucien Maylin, Rue Léonce Mailho, 17000 La Rochelle »
const toPlace = ({ properties: p, geometry }) => {
  const street = [p.housenumber, p.street].filter(Boolean).join(" ");
  const city = [p.postcode, p.city].filter(Boolean).join(" ");
  const label = [p.name, street !== p.name && street, city].filter(Boolean).join(", ");
  const [lon, lat] = geometry.coordinates;
  return {
    label,
    detail: [label, p.county, p.state].filter(Boolean).join(", "),
    position: { lat: Number(lat.toFixed(6)), lon: Number(lon.toFixed(6)) },
  };
};

const search = async (text) => {
  if (!config.geocodeUrl) throw new HttpError(503, "Recherche de lieu non disponible");
  const key = text.toLowerCase();
  const hit = cache.get(key);
  if (hit && hit.at > Date.now() - CACHE_MS) return hit.places;
  const params = new URLSearchParams({
    q: tidy(text),
    lang: "fr",
    limit: String(FETCHED),
    lat: String(config.orgPosition.lat),
    lon: String(config.orgPosition.lon),
  });
  const res = await inTurn(() =>
    fetch(`${config.geocodeUrl}?${params}`, {
      headers: { "User-Agent": "members-pwa/1.0 (association, self-hosted)" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    }),
  ).catch(() => null);
  if (!res?.ok) throw new HttpError(502, "La recherche de lieu ne répond pas, réessayez dans un instant");
  const countries = config.geocodeCountries.toUpperCase().split(",");
  const seen = new Set();
  const places = (await res.json()).features
    .filter((f) => !NOISE.has(f.properties.osm_value) && countries.includes(f.properties.countrycode))
    .sort((a, b) => rank(a.properties) - rank(b.properties))
    .map(toPlace)
    .filter((place) => !seen.has(place.label) && seen.add(place.label))
    .slice(0, LIMIT);
  if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value);
  cache.set(key, { at: Date.now(), places });
  return places;
};

module.exports = { search };

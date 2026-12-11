/**
 * Météo des événements : prévisions Open-Meteo (gratuit, sans clé) pour le lieu et les heures de l'événement.
 * Seulement si la position du lieu est connue et l'événement dans les 16 jours (portée des prévisions).
 * Les réponses sont gardées en mémoire 3 h par lieu et par jour ; une panne du service n'empêche rien
 * (pas de météo affichée).
 */
const { config } = require("../config");

const HORIZON_DAYS = 16;
const CACHE_MS = 3 * 3600 * 1000;
const TIMEOUT_MS = 4000;
const cache = new Map();

const localDay = (date) => date.toLocaleDateString("sv-SE", { timeZone: config.timeZone });
const localHour = (date) => Number(date.toLocaleString("en-GB", { timeZone: config.timeZone, hour: "2-digit", hourCycle: "h23" }));

const fetchDay = async ({ lat, lon }, day) => {
  const key = `${lat},${lon},${day}`;
  const hit = cache.get(key);
  if (hit && hit.at > Date.now() - CACHE_MS) return hit.hourly;
  const params = new URLSearchParams({
    latitude: lat,
    longitude: lon,
    hourly: "temperature_2m,precipitation_probability,weather_code,wind_speed_10m",
    timezone: config.timeZone,
    start_date: day,
    end_date: day,
  });
  const res = await fetch(`${config.weatherUrl}?${params}`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new Error(`Open-Meteo : ${res.status}`);
  const { hourly } = await res.json();
  cache.set(key, { at: Date.now(), hourly });
  return hourly;
};

// Résumé sur les heures de l'événement : temps au début, températures, risque de pluie et vent maximaux
const summarize = (hourly, fromHour, toHour) => {
  const hours = hourly.time.map((_, i) => i).filter((i) => i >= fromHour && i <= toHour);
  const values = (name) => hours.map((i) => hourly[name][i]).filter((v) => v != null);
  const temps = values("temperature_2m");
  if (!temps.length) return null;
  return {
    code: hourly.weather_code[hours[0]],
    tempMin: Math.round(Math.min(...temps)),
    tempMax: Math.round(Math.max(...temps)),
    rainChance: Math.max(0, ...values("precipitation_probability")),
    windMax: Math.round(Math.max(0, ...values("wind_speed_10m"))),
  };
};

const weatherFor = async (event) => {
  const position = event.venue?.position || event.position;
  const start = new Date(event.startsAt);
  const end = event.endsAt ? new Date(event.endsAt) : start;
  if (!config.weatherUrl || !position || event.status === "annule" || event.status === "sans_suite") return null;
  if (end < new Date() || start > new Date(Date.now() + HORIZON_DAYS * 86400000)) return null;
  try {
    const hourly = await fetchDay(position, localDay(start));
    const lastHour = localDay(end) === localDay(start) ? localHour(end) - (end.getMinutes() ? 0 : 1) : 23;
    return summarize(hourly, localHour(start), Math.max(localHour(start), lastHour));
  } catch (err) {
    console.error("Météo :", err.message);
    return null;
  }
};

module.exports = { weatherFor };

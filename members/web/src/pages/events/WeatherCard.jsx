import { useEffect, useState } from "react";
import { eventsApi } from "../../lib/api";

// Codes météo de l'OMM (WMO) utilisés par Open-Meteo : [premier code de la plage, icône, libellé]
const CODES = [
  [0, "☀️", "Ciel dégagé"],
  [1, "🌤️", "Peu nuageux"],
  [2, "⛅", "Éclaircies"],
  [3, "☁️", "Couvert"],
  [45, "🌫️", "Brouillard"],
  [51, "🌦️", "Bruine"],
  [61, "🌧️", "Pluie"],
  [71, "🌨️", "Neige"],
  [80, "🌦️", "Averses"],
  [85, "🌨️", "Averses de neige"],
  [95, "⛈️", "Orage"],
];
const describe = (code) => CODES.findLast(([from]) => code >= from) || CODES[0];

/**
 * Météo prévue sur les heures de l'événement (lieu avec position, dans les 16 jours) ; rien sinon.
 */
export const WeatherCard = ({ eventId }) => {
  const [weather, setWeather] = useState(null);

  useEffect(() => {
    eventsApi
      .weather(eventId)
      .then((d) => setWeather(d.weather))
      .catch(() => setWeather(null));
  }, [eventId]);

  if (!weather) return null;
  const [, icon, label] = describe(weather.code);
  const temps = weather.tempMin === weather.tempMax ? `${weather.tempMin} °C` : `${weather.tempMin} à ${weather.tempMax} °C`;
  return (
    <div className="card weather">
      <span className="weather-icon" aria-hidden="true">
        {icon}
      </span>
      <div>
        <h2>Météo prévue</h2>
        <p>
          {label}, {temps}
        </p>
        <p className="muted small">
          Risque de pluie {weather.rainChance} % · vent jusqu'à {weather.windMax} km/h · prévisions Open-Meteo
        </p>
      </div>
    </div>
  );
};

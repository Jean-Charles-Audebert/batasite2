/**
 * Heure du coucher du soleil en un lieu et un jour (algorithme simplifié de la NOAA, précis à quelques minutes près aux
 * latitudes habitées). Renvoie un Date, ou null quand le soleil ne se couche pas ou ne se lève pas ce jour-là.
 */
const RAD = Math.PI / 180;
const DAY_MS = 24 * 3600 * 1000;

const sunset = (date, { lat, lon }) => {
  const day = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
  const n = (day - Date.UTC(2000, 0, 1, 12)) / DAY_MS + 0.5 - lon / 360;
  const anomaly = (357.5291 + 0.98560028 * n) % 360;
  const center = 1.9148 * Math.sin(anomaly * RAD) + 0.02 * Math.sin(2 * anomaly * RAD) + 0.0003 * Math.sin(3 * anomaly * RAD);
  const longitude = (anomaly + center + 180 + 102.9372) % 360;
  const transit = 2451545 + n + 0.0053 * Math.sin(anomaly * RAD) - 0.0069 * Math.sin(2 * longitude * RAD);
  const declination = Math.asin(Math.sin(longitude * RAD) * Math.sin(23.44 * RAD));
  const cosHour =
    (Math.sin(-0.833 * RAD) - Math.sin(lat * RAD) * Math.sin(declination)) / (Math.cos(lat * RAD) * Math.cos(declination));
  if (cosHour < -1 || cosHour > 1) return null;
  const julian = transit + Math.acos(cosHour) / RAD / 360;
  return new Date((julian - 2440587.5) * DAY_MS);
};

module.exports = { sunset };

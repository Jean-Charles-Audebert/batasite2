/**
 * Export iCalendar (RFC 5545) : fichier d'un événement (« Ajouter à mon agenda ») et flux d'abonnement.
 * Les heures sont en UTC ; chaque application d'agenda les affiche dans le fuseau de l'appareil.
 * Les notes du bureau ne sont jamais exportées.
 */
const { config } = require("../config");

const KIND_LABELS = { repetition: "Répétition", prestation: "Prestation", autre: "Événement", membre: "Proposé par un membre" };
const STATUS = { a_confirmer: "TENTATIVE", confirme: "CONFIRMED", annule: "CANCELLED", sans_suite: "CANCELLED" };
const DEFAULT_HOURS = 2;

const stamp = (date) => new Date(date).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
const escape = (text) => String(text).replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");

// Lignes de 75 octets au plus, la suite commençant par une espace
const fold = (line) => {
  const parts = [];
  let current = "";
  let bytes = 0;
  for (const ch of line) {
    const size = Buffer.byteLength(ch);
    if (bytes + size > 75) {
      parts.push(current);
      current = " ";
      bytes = 1;
    }
    current += ch;
    bytes += size;
  }
  parts.push(current);
  return parts.join("\r\n");
};

const where = (e) => (e.venue ? [e.venue.name, e.venue.address].filter(Boolean).join(", ") : e.place);
const hhmm = (time) => time.slice(0, 5).replace(":", "h");

const description = (e, url) =>
  [
    KIND_LABELS[e.kind] + (e.theme ? ` : ${e.theme}` : ""),
    e.status === "a_confirmer" && "À confirmer",
    e.meetingTime && `Rendez-vous ${hhmm(e.meetingTime)}`,
    e.departureTime && `Départ ${hhmm(e.departureTime)}${e.carpoolPoint ? `, ${e.carpoolPoint}` : ""}`,
    e.leaders?.length && `Meneur${e.leaders.length > 1 ? "s" : ""} : ${e.leaders.map((l) => l.displayName).join(", ")}`,
    e.description,
    url,
  ]
    .filter(Boolean)
    .join("\n");

const vevent = (e, now) => {
  const host = new URL(config.frontendUrl).host;
  const url = `${config.frontendUrl}/agenda/${e.id}`;
  const end = e.endsAt || new Date(new Date(e.startsAt).getTime() + DEFAULT_HOURS * 3600 * 1000);
  const position = e.venue?.position || e.position;
  return [
    "BEGIN:VEVENT",
    `UID:evenement-${e.id}@${host}`,
    `DTSTAMP:${stamp(now)}`,
    `DTSTART:${stamp(e.startsAt)}`,
    `DTEND:${stamp(end)}`,
    `SUMMARY:${escape(e.status === "a_confirmer" ? `${e.title} (à confirmer)` : e.title)}`,
    where(e) && `LOCATION:${escape(where(e))}`,
    position && `GEO:${position.lat};${position.lon}`,
    `DESCRIPTION:${escape(description(e, url))}`,
    `URL:${url}`,
    `STATUS:${STATUS[e.status]}`,
    "END:VEVENT",
  ].filter(Boolean);
};

const toICalendar = (events, name) => {
  const now = new Date();
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Application des membres//Agenda//FR",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${escape(name)}`,
    `X-WR-TIMEZONE:${config.timeZone}`,
    "REFRESH-INTERVAL;VALUE=DURATION:PT6H",
    "X-PUBLISHED-TTL:PT6H",
    ...events.flatMap((e) => vevent(e, now)),
    "END:VCALENDAR",
  ];
  return lines.map(fold).join("\r\n") + "\r\n";
};

module.exports = { toICalendar };

/**
 * Affichage des événements : dates et heures (fuseau de l'association), lieu, pictogrammes.
 */
const TZ = "Europe/Paris";

export const WEEKDAYS = ["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"];

// Statuts autres que « confirmé » : libellé et style de pastille ; annulé et sans suite sont clos
export const STATUS_CHIPS = {
  a_confirmer: ["À confirmer", "chip-todo"],
  annule: ["Annulé", "chip-taken"],
  sans_suite: ["Sans suite", "chip-off"],
};
export const isClosed = (e) => e.status === "annule" || e.status === "sans_suite";

export const KIND_ICONS = { repetition: "🥁", prestation: "🎉", autre: "📌", membre: "🎈" };

const fmt = (iso, options) => new Date(iso).toLocaleString("fr-FR", { timeZone: TZ, ...options });

export const dayLabel = (iso) => fmt(iso, { weekday: "long", day: "numeric", month: "long" });
export const monthLabel = (iso) => fmt(iso, { month: "long", year: "numeric" });
export const dayNumber = (iso) => fmt(iso, { day: "numeric" });
export const weekdayShort = (iso) => fmt(iso, { weekday: "short" });
const timeLabel = (iso) => fmt(iso, { hour: "2-digit", minute: "2-digit" }).replace(":", "h");

export const hoursLabel = (e) => (e.endsAt ? `${timeLabel(e.startsAt)} – ${timeLabel(e.endsAt)}` : timeLabel(e.startsAt));
export const placeLabel = (e) => e.venue?.name || e.place || null;

// Champs date et heure d'un formulaire, dans l'heure locale du navigateur
const pad = (n) => String(n).padStart(2, "0");
export const toInputs = (iso) => {
  const d = new Date(iso);
  return {
    date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
    time: `${pad(d.getHours())}:${pad(d.getMinutes())}`,
  };
};
export const fromInputs = (date, time) => new Date(`${date}T${time}`).toISOString();

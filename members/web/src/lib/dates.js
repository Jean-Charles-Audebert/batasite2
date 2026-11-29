const MONTHS = [
  "janvier", "février", "mars", "avril", "mai", "juin",
  "juillet", "août", "septembre", "octobre", "novembre", "décembre",
];

// « 4 avril » ou « 4 avril 1987 »
export const formatBirthday = ({ day, month, year }) =>
  `${day === 1 ? "1er" : day} ${MONTHS[month - 1]}${year ? ` ${year}` : ""}`;

/**
 * Nombre de jours avant le prochain anniversaire (0 = aujourd'hui).
 */
export const daysUntilBirthday = ({ day, month }, now = new Date()) => {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  let next = new Date(today.getFullYear(), month - 1, day);
  if (next < today) next = new Date(today.getFullYear() + 1, month - 1, day);
  return Math.round((next - today) / 86400000);
};

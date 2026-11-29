export const STATUS_LABELS = { ouvert: "À prendre", pris_en_charge: "Pris en charge", resolu: "Résolu" };

export const formatDay = (d) => new Date(d).toLocaleDateString("fr-FR", { day: "numeric", month: "short" });

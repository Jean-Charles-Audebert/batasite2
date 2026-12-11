/**
 * Bilan d'un exercice : totaux réglés et prévus, répartition des montants réglés par catégorie et par commission
 * (en % du total de leur type), mois par mois ; export CSV des écritures pour le tableur ou l'expert-comptable.
 */
const { listEntries } = require("./entries");

const round = (n) => Math.round(n * 100) / 100;
const percent = (part, total) => (total ? Math.round((part / total) * 1000) / 10 : 0);

// Répartition des écritures réglées d'un type selon une clé (catégorie, commission), les plus grosses d'abord
const breakdown = (entries, keyOf, labelOf) => {
  const groups = new Map();
  for (const e of entries) {
    const key = keyOf(e);
    const group = groups.get(key) || { id: key, label: labelOf(e), amount: 0, count: 0 };
    group.amount += e.amount;
    group.count += 1;
    groups.set(key, group);
  }
  const total = entries.reduce((sum, e) => sum + e.amount, 0);
  return [...groups.values()]
    .map((g) => ({ ...g, amount: round(g.amount), percent: percent(g.amount, total) }))
    .sort((a, b) => b.amount - a.amount);
};

// Recettes et dépenses réglées par mois de l'exercice (« 2026-10 »…)
const byMonth = (entries, start) => {
  const first = new Date(`${start}T12:00:00Z`);
  const months = Array.from({ length: 12 }, (_, i) => {
    const d = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + i, 1));
    return { month: d.toISOString().slice(0, 7), recettes: 0, depenses: 0 };
  });
  for (const e of entries) {
    const month = months.find((m) => m.month === e.paidOn.slice(0, 7));
    if (month) month[e.kind === "recette" ? "recettes" : "depenses"] += e.amount;
  }
  return months.map((m) => ({ ...m, recettes: round(m.recettes), depenses: round(m.depenses) }));
};

const getSummary = async (fiscalYear, filters) => {
  const { start, end, entries, totals } = await listEntries(fiscalYear, filters);
  const settled = entries.filter((e) => e.status === "reglee");
  const side = (kind) => {
    const list = settled.filter((e) => e.kind === kind);
    return {
      byCategory: breakdown(
        list,
        (e) => e.category?.id ?? null,
        (e) => e.category?.label || "Sans catégorie",
      ),
      byCommission: breakdown(
        list,
        (e) => e.commission?.id ?? null,
        (e) => e.commission?.label || "Association",
      ),
    };
  };
  return {
    fiscalYear,
    start,
    end,
    totals,
    count: entries.length,
    recettes: side("recette"),
    depenses: side("depense"),
    months: byMonth(settled, start),
  };
};

// ---------------------------------------------------------------- CSV (séparateur « ; », virgule décimale, BOM pour Excel)
const COLUMNS = [
  ["Date", (e) => e.paidOn || e.dueOn],
  ["Statut", (e) => (e.status === "reglee" ? "Réglée" : "Prévue")],
  ["Type", (e) => (e.kind === "recette" ? "Recette" : "Dépense")],
  ["Libellé", (e) => e.label],
  ["Commission", (e) => e.commission?.label || ""],
  ["Catégorie", (e) => e.category?.label || ""],
  ["Montant", (e) => (e.kind === "recette" ? e.amount : -e.amount).toFixed(2).replace(".", ",")],
  ["Compte", (e) => e.account?.label || ""],
  ["Prestation", (e) => e.event?.title || ""],
  ["Mode de paiement", (e) => e.paymentMethod?.label || ""],
  ["Référence", (e) => e.reference || ""],
  ["Justificatifs", (e) => String(e.attachments.length)],
  ["Notes", (e) => e.notes || ""],
];

// Échappe une cellule ; neutralise les formules (=, +, -, @) d'un texte saisi, sauf les montants
const cell = (value, numeric) => {
  let text = String(value).replace(/\r?\n/g, " ");
  if (!numeric && /^[=+\-@\t]/.test(text)) text = `'${text}`;
  return /[";]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

const entriesCsv = async (fiscalYear, filters) => {
  const { entries } = await listEntries(fiscalYear, filters);
  const rows = [...entries].reverse().map((e) => COLUMNS.map(([name, get]) => cell(get(e), name === "Montant")).join(";"));
  return `﻿${[COLUMNS.map(([name]) => name).join(";"), ...rows].join("\r\n")}\r\n`;
};

module.exports = { getSummary, entriesCsv };

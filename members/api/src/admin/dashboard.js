/**
 * Tableau de bord de la gestion : ce qui attend chacun selon ses droits (défraiements à décider, devis en attente,
 * factures échues, réparations, cotisations, costumes, prestations à confirmer) et quelques chiffres de la saison.
 * Chaque ligne indique l'écran où la traiter.
 */
const { pool } = require("../db/pool");
const { config } = require("../config");
const { hasPermission } = require("../auth/permissions");
const { membersWithout } = require("../costumes/assignments");
const { seasonStats } = require("../events/stats");
const { boundsOf, fiscalYearOf } = require("../treasury/fiscalYear");

const round = (n) => Math.round(Number(n) * 100) / 100;
const count = async (sql, params = []) => (await pool.query(sql, params)).rows[0].n;
const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: config.timeZone });

// À traiter, selon ce que le membre peut faire (droit de gestion) : [permission, clé, libellé (singulier, pluriel), écran,
// requête du nombre (ou { count, to } pour un écran plus précis)]
const TODO = [
  [
    "treasury.manage",
    "claims",
    ["défraiement à décider", "défraiements à décider"],
    "/gestion/tresorerie/defraiements",
    () => count("SELECT count(*)::int AS n FROM expense_claims WHERE status = 'demandee'"),
  ],
  [
    "tour.manage",
    "quotes",
    ["devis envoyé en attente de réponse", "devis envoyés en attente de réponse"],
    "/gestion/tour/devis?statut=envoye",
    () => count("SELECT count(*)::int AS n FROM quotes WHERE status = 'envoye'"),
  ],
  [
    "tour.manage",
    "invoices",
    ["facture échue", "factures échues"],
    "/gestion/tour/factures",
    () =>
      count(
        `SELECT count(*)::int AS n FROM invoices i
          WHERE i.status = 'emise' AND i.due_on < CURRENT_DATE
            AND (SELECT coalesce(sum(quantity * unit_price), 0) FROM invoice_lines WHERE invoice_id = i.id)
              > (SELECT coalesce(sum(amount), 0) FROM treasury_entries WHERE invoice_id = i.id AND status = 'reglee')`,
      ),
  ],
  [
    "instruments.manage",
    "repairs",
    ["réparation en cours", "réparations en cours"],
    "/reparations",
    () => count("SELECT count(*)::int AS n FROM repair_requests WHERE status <> 'resolu'"),
  ],
  [
    "dues.manage",
    "dues",
    ["cotisation à régler", "cotisations à régler"],
    "/gestion/membres",
    () =>
      count(
        `SELECT count(*)::int AS n FROM users u
           LEFT JOIN memberships m ON m.user_id = u.id AND m.season_id = (SELECT id FROM seasons WHERE is_current)
          WHERE u.status = 'actif' AND coalesce(m.dues_status, 'non_payee') <> 'payee'`,
      ),
  ],
  [
    "costumes.manage",
    "costumes",
    ["membre sans costume cette saison", "membres sans costume cette saison"],
    "/costumes/suivi",
    async () => (await membersWithout()).length,
  ],
  [
    "events.manage",
    "prestations",
    ["prestation à confirmer", "prestations à confirmer"],
    "/agenda",
    () =>
      count("SELECT count(*)::int AS n FROM events WHERE kind = 'prestation' AND status = 'a_confirmer' AND starts_at > now()"),
  ],
  [
    "events.manage",
    "details",
    ["prestation créée depuis un devis, à compléter", "prestations créées depuis un devis, à compléter"],
    "/agenda",
    // Une seule : le lien ouvre directement sa fiche
    async () => {
      const { rows } = await pool.query(
        `SELECT id FROM events WHERE kind = 'prestation' AND details_pending AND status <> 'annule' AND starts_at > now()
          ORDER BY starts_at`,
      );
      return { count: rows.length, to: rows.length === 1 ? `/agenda/${rows[0].id}` : null };
    },
  ],
];

// Chiffres de l'exercice comptable en cours
const money = async (fiscalYear) => {
  const { start, end } = boundsOf(fiscalYear);
  const { rows } = await pool.query(
    `SELECT coalesce(sum(amount) FILTER (WHERE kind = 'recette'), 0) - coalesce(sum(amount) FILTER (WHERE kind = 'depense'), 0) AS balance
       FROM treasury_entries WHERE status = 'reglee' AND paid_on BETWEEN $1 AND $2`,
    [start, end],
  );
  const { rows: invoiced } = await pool.query(
    `SELECT coalesce(sum(l.quantity * l.unit_price), 0) AS total FROM invoices i JOIN invoice_lines l ON l.invoice_id = i.id
      WHERE i.status = 'emise' AND i.issued_on BETWEEN $1 AND $2`,
    [start, end],
  );
  return { balance: round(rows[0].balance), invoiced: round(invoiced[0].total) };
};

const dashboard = async (member) => {
  const can = (permission) => hasPermission(member, permission);
  const todo = [];
  for (const [permission, key, [one, many], to, query] of TODO.filter(([permission]) => can(permission))) {
    const result = await query();
    const n = typeof result === "number" ? result : result.count;
    if (n > 0) todo.push({ key, count: n, label: n > 1 ? many : one, to: result.to || to });
  }

  const stats = await seasonStats();
  // Présents en moyenne, toutes séries de répétitions confondues (pondéré par le nombre d'événements tenus)
  const average = (keep) => {
    const held = stats.categories.filter((c) => keep(c.key) && c.held);
    const total = held.reduce((sum, c) => sum + c.held, 0);
    return total ? Math.round((held.reduce((sum, c) => sum + c.averagePresent * c.held, 0) / total) * 10) / 10 : null;
  };
  const figures = [
    {
      key: "repetitions",
      label: "Présents en moyenne en répétition",
      value: average((key) => key === "repetition" || key.startsWith("serie-")),
      unit: "people",
      to: "/agenda/statistiques",
    },
    {
      key: "prestations",
      label: "Présents en moyenne en prestation",
      value: average((key) => key === "prestation"),
      unit: "people",
      to: "/agenda/statistiques",
    },
  ];
  const fiscalYear = fiscalYearOf(today());
  if (can("treasury.read") || can("tour.read")) {
    const { balance, invoiced } = await money(fiscalYear);
    if (can("treasury.read")) {
      figures.push({
        key: "balance",
        label: `Solde de l'exercice ${fiscalYear}`,
        value: balance,
        unit: "euros",
        to: `/gestion/tresorerie/bilan?exercice=${fiscalYear}`,
      });
    }
    if (can("tour.read")) {
      figures.push({
        key: "invoiced",
        label: `Facturé par le Tour (${fiscalYear})`,
        value: invoiced,
        unit: "euros",
        to: "/gestion/tour/factures",
      });
    }
  }
  return { season: stats.season, todo, figures: figures.filter((f) => f.value !== null) };
};

module.exports = { dashboard };

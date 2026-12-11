/**
 * Jeu de démo de la trésorerie : modes de paiement d'origine, catégories par commission et écritures
 * de l'exercice précédent et de l'exercice en cours (fictives mais réalistes, datées par rapport à aujourd'hui).
 */
const { config } = require("../config");
const { fiscalYearOf } = require("../treasury/fiscalYear");
const { receiptImage } = require("./receiptImage");
const { syncDuesEntry } = require("../treasury/dues");

// [commission, libellé, type]
const CATEGORIES = [
  ["tresorerie", "Cotisations", "recette"],
  ["tresorerie", "Subventions", "recette"],
  ["tresorerie", "Frais bancaires", "depense"],
  ["tresorerie", "Assurance", "depense"],
  ["tour", "Cachets de prestations", "recette"],
  ["tour", "Déplacements", "depense"],
  ["tour", "Défraiements", "depense"],
  ["instru", "Réparations", "depense"],
  ["instru", "Achat de matériel", "depense"],
  ["costume", "Tissus et confection", "depense"],
  ["evenement", "Buvette", "recette"],
  ["evenement", "Repas et boissons", "depense"],
  ["communication", "Impression et affiches", "depense"],
  ["secretariat", "Fournitures", "depense"],
];

// Modes de paiement remis à leur état d'origine (les mêmes que la migration 027)
const PAYMENT_METHODS = ["Virement", "Chèque", "Espèces", "Carte bancaire", "Paiement en ligne", "Prélèvement"];

// Comptes fictifs, ouverts au début de l'exercice précédent : [libellé, solde d'ouverture, par défaut]
const ACCOUNTS = [
  ["Compte courant", 2850, true],
  ["Livret d'épargne", 9400, false],
  ["Caisse", 85, false],
];

// [mois depuis le début de l'exercice, jour, libellé, montant, catégorie, mode de paiement]
const ENTRIES = [
  [0, 5, "Assurance responsabilité civile", 412, "Assurance", "Prélèvement"],
  [0, 18, "Peaux de caisses claires (lot de 6)", 186.4, "Achat de matériel", "Carte bancaire"],
  [1, 3, "Frais de tenue de compte", 9.5, "Frais bancaires", "Prélèvement"],
  [1, 22, "Cachet : fête de quartier de Ville-Exemple", 450, "Cachets de prestations", "Chèque"],
  [2, 8, "Flyers du stage de percussions", 74.9, "Impression et affiches", "Carte bancaire"],
  [2, 14, "Buvette du stage de percussions", 312.5, "Buvette", "Espèces"],
  [2, 14, "Courses de la buvette", 128.3, "Repas et boissons", "Carte bancaire"],
  [3, 10, "Subvention de fonctionnement (mairie)", 1500, "Subventions", "Virement"],
  [4, 2, "Tissu rouge et noir (12 m)", 143.6, "Tissus et confection", "Carte bancaire"],
  [4, 20, "Réparation d'une surdo fendue", 95, "Réparations", "Chèque"],
  [5, 7, "Cachet : carnaval d'Exempleville", 1200, "Cachets de prestations", "Virement"],
  [5, 7, "Location d'un minibus pour le carnaval", 236, "Déplacements", "Carte bancaire"],
  [6, 15, "Ramettes et enveloppes", 32.8, "Fournitures", "Carte bancaire"],
  [7, 21, "Cachet : inauguration de la médiathèque", 600, "Cachets de prestations", "Chèque"],
  [8, 6, "Affiches du festival d'été", 118, "Impression et affiches", "Virement"],
  [8, 27, "Buvette de la soirée de fin d'année", 540, "Buvette", "Espèces"],
  [9, 12, "Cachet : festival de rue de Port-Exemple", 900, "Cachets de prestations", "Virement"],
  [10, 4, "Baguettes et mailloches", 88.2, "Achat de matériel", "Carte bancaire"],
  [11, 16, "Frais de tenue de compte", 9.5, "Frais bancaires", "Prélèvement"],
];

const pad = (n) => String(n).padStart(2, "0");

// Date d'une écriture : l'exercice commençant l'année « first », décalé de « months » mois
const dateOf = (first, months, day) => {
  const index = config.fiscalYearStartMonth - 1 + months;
  return `${first + Math.floor(index / 12)}-${pad((index % 12) + 1)}-${pad(day)}`;
};

// Les écritures passées sont réglées ; celles à venir restent prévues
const seedEntries = async (db) => {
  const today = new Date().toISOString().slice(0, 10);
  const current = Number(fiscalYearOf(today).slice(0, 4));
  const { rows: categories } = await db.query("SELECT id, label, commission_id FROM treasury_categories");
  const { rows: methods } = await db.query("SELECT id, label FROM payment_methods");
  const byLabel = (list, label) => list.find((x) => x.label === label);
  let count = 0;
  for (const first of [current - 1, current]) {
    for (const [months, day, label, amount, categoryLabel, methodLabel] of ENTRIES) {
      const category = byLabel(categories, categoryLabel);
      const kind = CATEGORIES.find(([, l]) => l === categoryLabel)[2];
      const date = dateOf(first, months, day);
      const paid = date <= today;
      await db.query(
        `INSERT INTO treasury_entries (kind, label, amount, commission_id, category_id, due_on, status, paid_on, payment_method_id,
                                       account_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, (SELECT id FROM treasury_accounts WHERE label = $10))`,
        [
          kind,
          label,
          amount,
          category.commission_id,
          category.id,
          date,
          paid ? "reglee" : "prevue",
          paid ? date : null,
          paid ? byLabel(methods, methodLabel).id : null,
          paid ? (methodLabel === "Espèces" ? "Caisse" : "Compte courant") : null,
        ],
      );
      count += 1;
    }
  }
  return count;
};

// Commerçants fictifs des tickets de caisse, par catégorie
const SHOPS = {
  "Achat de matériel": "PERCU-EXEMPLE",
  "Tissus et confection": "TISSUS DU PORT",
  "Repas et boissons": "SUPER EXEMPLE",
  "Impression et affiches": "IMPRIM'EXPRESS",
  Fournitures: "PAPETERIE CENTRALE",
  Déplacements: "LOC'MINIBUS",
};

// Un ticket fictif sur chaque dépense réglée qui passe par un commerçant
const seedReceipts = async (db) => {
  const { rows } = await db.query(
    `SELECT e.id, e.label, e.amount, to_char(e.paid_on, 'YYYY-MM-DD') AS day, k.label AS category
       FROM treasury_entries e JOIN treasury_categories k ON k.id = e.category_id
      WHERE e.status = 'reglee' AND k.label = ANY($1)`,
    [Object.keys(SHOPS)],
  );
  for (const r of rows) {
    const content = await receiptImage({ shop: SHOPS[r.category], label: r.label, amount: Number(r.amount), day: r.day });
    await db.query(
      "INSERT INTO treasury_attachments (entry_id, name, mime, size, content) VALUES ($1, $2, 'image/webp', $3, $4)",
      [r.id, `ticket-${r.day}.webp`, content.length, content],
    );
  }
  return rows.length;
};

// Cotisations : 85 € puis 90 €, 45 € versés pour les cotisations partielles ; une recette par adhésion payée,
// encaissée entre le 1er octobre et le 30 novembre du début de saison (jamais après aujourd'hui)
const DUES_AMOUNTS = { "2025-2026": 85, "2026-2027": 90 };
const DUES_METHODS = ["Chèque", "Virement", "Chèque", "Espèces", "Paiement en ligne"];

const seedDues = async (db) => {
  await db.query("UPDATE treasury_categories SET system_key = 'cotisations' WHERE label = 'Cotisations' AND kind = 'recette'");
  for (const [label, amount] of Object.entries(DUES_AMOUNTS)) {
    await db.query("UPDATE seasons SET dues_amount = $1 WHERE label = $2", [amount, label]);
  }
  await db.query("UPDATE memberships SET dues_amount_paid = 45 WHERE dues_status = 'partielle'");
  const { rows: methods } = await db.query("SELECT id, label FROM payment_methods");
  const { rows } = await db.query(
    `SELECT m.user_id, m.season_id, s.label FROM memberships m JOIN seasons s ON s.id = m.season_id
      WHERE m.dues_status <> 'non_payee' ORDER BY m.season_id, m.user_id`,
  );
  const today = new Date().toISOString().slice(0, 10);
  for (const m of rows) {
    const first = Number(m.label.slice(0, 4));
    const offset = (m.user_id * 7) % 61; // du 1er octobre au 30 novembre
    const day = new Date(Date.UTC(first, 9, 1 + offset)).toISOString().slice(0, 10);
    const method = methods.find((x) => x.label === DUES_METHODS[m.user_id % DUES_METHODS.length]);
    await syncDuesEntry(db, m.user_id, m.season_id, { paidOn: day < today ? day : today, paymentMethodId: method.id });
  }
  // Les cotisations payées en espèces vont dans la caisse
  await db.query(
    `UPDATE treasury_entries SET account_id = (SELECT id FROM treasury_accounts WHERE label = 'Caisse')
      WHERE membership_user_id IS NOT NULL AND payment_method_id = (SELECT id FROM payment_methods WHERE label = 'Espèces')`,
  );
  return rows.length;
};

// Virements internes de chaque exercice : [mois depuis le début, jour, de, vers, montant, libellé]
const TRANSFERS = [
  [0, 2, "Compte courant", "Livret d'épargne", 300, "Épargne trimestrielle"],
  [1, 20, "Caisse", "Compte courant", 800, "Dépôt des espèces à la banque"],
  [3, 2, "Compte courant", "Livret d'épargne", 300, "Épargne trimestrielle"],
  [6, 2, "Compte courant", "Livret d'épargne", 300, "Épargne trimestrielle"],
  [7, 15, "Caisse", "Compte courant", 800, "Dépôt des espèces à la banque"],
  [9, 2, "Compte courant", "Livret d'épargne", 300, "Épargne trimestrielle"],
];

// Virements passés de l'exercice précédent et de l'exercice en cours
const seedTransfers = async (db) => {
  const today = new Date().toISOString().slice(0, 10);
  const current = Number(fiscalYearOf(today).slice(0, 4));
  let count = 0;
  for (const first of [current - 1, current]) {
    for (const [months, day, from, to, amount, label] of TRANSFERS) {
      const date = dateOf(first, months, day);
      if (date > today) continue;
      await db.query(
        `INSERT INTO treasury_transfers (from_account_id, to_account_id, amount, day, label)
         SELECT f.id, t.id, $3, $4, $5 FROM treasury_accounts f, treasury_accounts t WHERE f.label = $1 AND t.label = $2`,
        [from, to, amount, date, label],
      );
      count += 1;
    }
  }
  return count;
};

const seedTreasury = async (db) => {
  await db.query("TRUNCATE payment_methods, treasury_accounts RESTART IDENTITY CASCADE");
  const openingOn = `${Number(fiscalYearOf(new Date().toISOString().slice(0, 10)).slice(0, 4)) - 1}-${String(config.fiscalYearStartMonth).padStart(2, "0")}-01`;
  for (const [label, balance, isDefault] of ACCOUNTS) {
    await db.query("INSERT INTO treasury_accounts (label, opening_balance, opening_on, is_default) VALUES ($1, $2, $3, $4)", [
      label,
      balance,
      openingOn,
      isDefault,
    ]);
  }
  for (const label of PAYMENT_METHODS) await db.query("INSERT INTO payment_methods (label) VALUES ($1)", [label]);
  for (const [commission, label, kind] of CATEGORIES) {
    await db.query(
      "INSERT INTO treasury_categories (commission_id, label, kind) SELECT id, $2, $3 FROM commissions WHERE key = $1",
      [commission, label, kind],
    );
  }
  const entries = await seedEntries(db);
  const dues = await seedDues(db);
  const transfers = await seedTransfers(db);
  return { categories: CATEGORIES.length, entries, receipts: await seedReceipts(db), dues, transfers };
};

module.exports = { seedTreasury };

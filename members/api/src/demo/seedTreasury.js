/**
 * Jeu de démo de la trésorerie : modes de paiement d'origine et catégories par commission (fictives mais réalistes).
 */
// [commission, libellé, type]
const CATEGORIES = [
  ["tresorerie", "Cotisations", "recette"],
  ["tresorerie", "Subventions", "recette"],
  ["tresorerie", "Frais bancaires", "depense"],
  ["tresorerie", "Assurance", "depense"],
  ["tour", "Cachets de prestations", "recette"],
  ["tour", "Déplacements", "depense"],
  ["instru", "Réparations", "depense"],
  ["instru", "Achat de matériel", "depense"],
  ["costume", "Tissus et confection", "depense"],
  ["evenement", "Buvette", "recette"],
  ["evenement", "Repas et boissons", "depense"],
  ["communication", "Impression et affiches", "depense"],
  ["secretariat", "Fournitures", "depense"],
];

// Modes de paiement remis à leur état d'origine (les mêmes que la migration 027)
const PAYMENT_METHODS = ["Virement", "Chèque", "Espèces", "Carte bancaire", "Paiement en ligne"];

const seedTreasury = async (db) => {
  await db.query("TRUNCATE payment_methods RESTART IDENTITY CASCADE");
  for (const label of PAYMENT_METHODS) await db.query("INSERT INTO payment_methods (label) VALUES ($1)", [label]);
  for (const [commission, label, kind] of CATEGORIES) {
    await db.query(
      "INSERT INTO treasury_categories (commission_id, label, kind) SELECT id, $2, $3 FROM commissions WHERE key = $1",
      [commission, label, kind]
    );
  }
  return { categories: CATEGORIES.length };
};

module.exports = { seedTreasury };

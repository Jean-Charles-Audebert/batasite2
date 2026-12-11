/**
 * Cotisations -> recettes de la trésorerie. Chaque adhésion payée (ou partiellement payée) a sa recette
 * « Cotisation 2026-2027 : Prénom N. », réglée sur le compte par défaut, dans la catégorie système « cotisations ».
 * Montant : celui saisi sur l'adhésion, sinon (cotisation payée) celui de la saison.
 * La recette suit l'adhésion : créée, mise à jour, supprimée quand la cotisation redevient non payée.
 * Les cautions restent hors de la trésorerie.
 */
const { displayName } = require("../auth/permissions");

// Montant encaissé pour une adhésion, ou null s'il n'y a rien à inscrire
const paidAmount = (m) => {
  if (m.dues_status === "non_payee") return null;
  const amount = Number(m.dues_amount_paid) || (m.dues_status === "payee" ? Number(m.season_amount) : 0);
  return amount > 0 ? amount : null;
};

/**
 * Met la recette d'une adhésion en accord avec la cotisation (dans la transaction de l'appelant).
 * options.paidOn et options.paymentMethodId ne servent qu'à la création (jeu de démo, saisie a posteriori).
 */
const syncDuesEntry = async (db, userId, seasonId, options = {}) => {
  const { rows } = await db.query(
    `SELECT m.dues_status, m.dues_amount_paid, s.dues_amount AS season_amount, s.label AS season,
            u.first_name, u.last_name, u.nickname, e.id AS entry_id
       FROM memberships m
       JOIN seasons s ON s.id = m.season_id
       JOIN users u ON u.id = m.user_id
       LEFT JOIN treasury_entries e ON e.membership_user_id = m.user_id AND e.membership_season_id = m.season_id
      WHERE m.user_id = $1 AND m.season_id = $2`,
    [userId, seasonId],
  );
  const m = rows[0];
  if (!m) return;
  const amount = paidAmount(m);
  if (amount === null) {
    if (m.entry_id) await db.query("DELETE FROM treasury_entries WHERE id = $1", [m.entry_id]);
    return;
  }
  const label = `Cotisation ${m.season} : ${displayName(m)}`;
  if (m.entry_id) {
    await db.query("UPDATE treasury_entries SET amount = $1, label = $2, updated_at = now() WHERE id = $3", [
      amount,
      label,
      m.entry_id,
    ]);
    return;
  }
  const paidOn = options.paidOn || new Date().toISOString().slice(0, 10);
  await db.query(
    `INSERT INTO treasury_entries (kind, label, amount, commission_id, category_id, due_on, status, paid_on, payment_method_id,
                                   membership_user_id, membership_season_id, account_id)
     SELECT 'recette', $1, $2, k.commission_id, k.id, $3, 'reglee', $3, $4, $5, $6, a.id
       FROM treasury_categories k, treasury_accounts a WHERE k.system_key = 'cotisations' AND a.is_default`,
    [label, amount, paidOn, options.paymentMethodId || null, userId, seasonId],
  );
};

// Toutes les adhésions d'une saison (après un changement du montant de la cotisation)
const syncSeasonDues = async (db, seasonId) => {
  const { rows } = await db.query("SELECT user_id FROM memberships WHERE season_id = $1 AND dues_status <> 'non_payee'", [
    seasonId,
  ]);
  for (const r of rows) await syncDuesEntry(db, r.user_id, seasonId);
  return rows.length;
};

module.exports = { syncDuesEntry, syncSeasonDues };

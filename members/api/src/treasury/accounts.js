/**
 * Comptes de l'association et leurs soldes sur un exercice. Un compte part d'un solde d'ouverture à une date
 * (saisi une fois, d'après le relevé) ; les mouvements antérieurs à cette date sont réputés y être inclus.
 * Les comptes ne se suppriment pas : on les archive.
 */
const { HttpError } = require("../../../../shared/http");
const { pool, withTransaction } = require("../db/pool");
const { audit } = require("../lib/audit");
const { boundsOf } = require("./fiscalYear");

const round = (n) => Math.round(Number(n) * 100) / 100;

// Mouvements de chaque compte : écritures réglées (recette +, dépense −) et virements internes (reçu +, émis −)
const MOVES = `
  SELECT account_id, paid_on AS day, CASE WHEN kind = 'recette' THEN amount ELSE -amount END AS amount, kind
    FROM treasury_entries WHERE status = 'reglee'
  UNION ALL SELECT to_account_id, day, amount, 'virement' FROM treasury_transfers
  UNION ALL SELECT from_account_id, day, -amount, 'virement' FROM treasury_transfers`;

/**
 * Comptes avec, sur l'exercice : solde de départ (au début de l'exercice, ou à l'ouverture du compte si elle est
 * postérieure), recettes et dépenses réglées, virements internes (solde net), solde de fin (à la fin de l'exercice,
 * ou aujourd'hui pour l'exercice en cours), et la liste des virements de l'exercice.
 */
const listAccounts = async (fiscalYear) => {
  const { start, end } = boundsOf(fiscalYear);
  const { rows } = await pool.query(
    `SELECT a.id, a.label, a.opening_balance, to_char(a.opening_on, 'YYYY-MM-DD') AS opening_day, a.is_default, a.archived,
            to_char(greatest(a.opening_on, $1::date), 'YYYY-MM-DD') AS from_day,
            a.opening_balance + coalesce(sum(m.amount) FILTER (WHERE m.day < $1), 0) AS start_balance,
            coalesce(sum(m.amount) FILTER (WHERE m.day BETWEEN $1 AND $2 AND m.kind = 'recette'), 0) AS recettes,
            coalesce(-sum(m.amount) FILTER (WHERE m.day BETWEEN $1 AND $2 AND m.kind = 'depense'), 0) AS depenses,
            coalesce(sum(m.amount) FILTER (WHERE m.day BETWEEN $1 AND $2 AND m.kind = 'virement'), 0) AS transfers
       FROM treasury_accounts a
       LEFT JOIN (${MOVES}) m ON m.account_id = a.id AND m.day >= a.opening_on
      GROUP BY a.id
      ORDER BY a.archived, a.is_default DESC, a.id`,
    [start, end],
  );
  const accounts = rows.map((a) => {
    const startBalance = round(a.start_balance);
    const recettes = round(a.recettes);
    const depenses = round(a.depenses);
    const transfers = round(a.transfers);
    return {
      id: a.id,
      label: a.label,
      openingBalance: round(a.opening_balance),
      openingOn: a.opening_day,
      isDefault: a.is_default,
      archived: a.archived,
      // Compte ouvert après la fin de l'exercice : rien à montrer sur cet exercice
      inYear: a.opening_day <= end,
      from: a.from_day,
      startBalance,
      recettes,
      depenses,
      transfers,
      endBalance: round(startBalance + recettes - depenses + transfers),
    };
  });
  const active = accounts.filter((a) => a.inYear);
  const sum = (key) => round(active.reduce((t, a) => t + a[key], 0));
  const { rows: transfers } = await pool.query(
    `SELECT t.id, to_char(t.day, 'YYYY-MM-DD') AS day, t.amount, t.label, f.label AS from_label, d.label AS to_label
       FROM treasury_transfers t
       JOIN treasury_accounts f ON f.id = t.from_account_id
       JOIN treasury_accounts d ON d.id = t.to_account_id
      WHERE t.day BETWEEN $1 AND $2 ORDER BY t.day DESC, t.id DESC`,
    [start, end],
  );
  return {
    fiscalYear,
    start,
    end,
    accounts,
    transfers: transfers.map((t) => ({
      id: t.id,
      day: t.day,
      amount: round(t.amount),
      label: t.label,
      from: t.from_label,
      to: t.to_label,
    })),
    totals: {
      startBalance: sum("startBalance"),
      recettes: sum("recettes"),
      depenses: sum("depenses"),
      endBalance: sum("endBalance"),
    },
  };
};

const COLUMNS = { label: "label", openingBalance: "opening_balance", openingOn: "opening_on", archived: "archived" };

// Ajout (id null) ou modification ; « isDefault » fait de ce compte le compte par défaut
const saveAccount = (id, data, actor) =>
  withTransaction(async (db) => {
    const { isDefault, ...fields } = data;
    if (id && fields.archived) {
      const { rows } = await db.query("SELECT is_default FROM treasury_accounts WHERE id = $1", [id]);
      if (rows[0]?.is_default) throw new HttpError(409, "Choisissez d'abord un autre compte par défaut");
    }
    const keys = Object.keys(fields);
    let accountId = id;
    if (id && keys.length) {
      const { rowCount } = await db
        .query(
          `UPDATE treasury_accounts SET ${keys.map((k, i) => `${COLUMNS[k]} = $${i + 1}`).join(", ")} WHERE id = $${keys.length + 1}`,
          [...keys.map((k) => fields[k]), id],
        )
        .catch(duplicate(fields.label));
      if (!rowCount) throw new HttpError(404, "Compte introuvable");
    } else if (!id) {
      const { rows } = await db
        .query(
          `INSERT INTO treasury_accounts (${keys.map((k) => COLUMNS[k]).join(", ")}) VALUES (${keys.map((_, i) => `$${i + 1}`).join(", ")}) RETURNING id`,
          keys.map((k) => fields[k]),
        )
        .catch(duplicate(fields.label));
      accountId = rows[0].id;
    }
    if (isDefault) {
      const { rows } = await db.query("SELECT archived FROM treasury_accounts WHERE id = $1", [accountId]);
      if (!rows.length) throw new HttpError(404, "Compte introuvable");
      if (rows[0].archived) throw new HttpError(409, "Un compte archivé ne peut pas être le compte par défaut");
      await db.query("UPDATE treasury_accounts SET is_default = false WHERE is_default AND id <> $1", [accountId]);
      await db.query("UPDATE treasury_accounts SET is_default = true WHERE id = $1", [accountId]);
    }
    await audit(db, {
      actorId: actor.id,
      action: id ? "treasury.account.update" : "treasury.account.create",
      targetType: "treasury_account",
      targetId: accountId,
      details: data,
    });
  });

const duplicate = (label) => (err) => {
  if (err.code === "23505") throw new HttpError(409, `Le compte « ${label} » existe déjà`);
  throw err;
};

// Compte d'un règlement : celui demandé (actif), sinon le compte par défaut
const accountForPayment = async (db, accountId) => {
  const { rows } = accountId
    ? await db.query("SELECT id, archived FROM treasury_accounts WHERE id = $1", [accountId])
    : await db.query("SELECT id, archived FROM treasury_accounts WHERE is_default");
  if (!rows.length || rows[0].archived) throw new HttpError(400, "Compte inconnu ou archivé");
  return rows[0].id;
};

module.exports = { listAccounts, saveAccount, accountForPayment };

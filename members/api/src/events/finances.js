/**
 * Suivi financier d'une prestation, qui relie Agenda, Tour et Trésorerie : son devis, sa facture et son solde en
 * trésorerie sur l'exercice de sa date.
 */
const { HttpError } = require("../../../../shared/http");
const { pool } = require("../db/pool");
const { config } = require("../config");
const { documentsOf } = require("../tour/eventDocuments");
const { fiscalYearOf } = require("../treasury/fiscalYear");
const { listPrestations } = require("../treasury/prestations");

// Suivi d'une prestation : devis, facture et solde en trésorerie (recettes, dépenses, défraiements à traiter)
const financesOf = async (eventId) => {
  const { rows } = await pool.query(
    `SELECT kind, to_char((starts_at AT TIME ZONE '${config.timeZone}')::date, 'YYYY-MM-DD') AS day FROM events WHERE id = $1`,
    [eventId],
  );
  if (!rows.length) throw new HttpError(404, "Événement introuvable");
  if (rows[0].kind !== "prestation") throw new HttpError(400, "Seules les prestations ont un suivi financier");
  const fiscalYear = fiscalYearOf(rows[0].day);
  const [documents, { prestations }] = await Promise.all([documentsOf([eventId]), listPrestations(fiscalYear, eventId)]);
  const zero = { reglee: 0, prevue: 0 };
  const balance = prestations[0] || {
    recettes: zero,
    depenses: zero,
    solde: 0,
    soldePrevu: 0,
    pendingClaims: { count: 0, amount: 0 },
  };
  return {
    fiscalYear,
    ...documents.get(eventId),
    recettes: balance.recettes,
    depenses: balance.depenses,
    solde: balance.solde,
    soldePrevu: balance.soldePrevu,
    pendingClaims: balance.pendingClaims,
  };
};

module.exports = { financesOf };

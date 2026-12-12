/**
 * Solde par prestation sur un exercice : recettes (cachet…) et dépenses (défraiements, location…) rattachées à la
 * prestation, réglées ou prévues, et défraiements encore à traiter. Le cachet annoncé sur la fiche est rappelé, avec
 * le devis et la facture de la prestation.
 */
const { pool } = require("../db/pool");
const { config } = require("../config");
const { boundsOf } = require("./fiscalYear");
const { documentsOf } = require("../tour/eventDocuments");

const round = (n) => Math.round(Number(n) * 100) / 100;
const LOCAL_DAY = `(e.starts_at AT TIME ZONE '${config.timeZone}')::date`;

// Toutes les prestations de l'exercice, ou une seule (eventId)
const listPrestations = async (fiscalYear, eventId = null) => {
  const { start, end } = boundsOf(fiscalYear);
  const { rows } = await pool.query(
    `SELECT e.id, e.title, e.status, e.fee_amount, to_char(${LOCAL_DAY}, 'YYYY-MM-DD') AS day,
            coalesce(sum(t.amount) FILTER (WHERE t.kind = 'recette' AND t.status = 'reglee'), 0) AS recettes_reglees,
            coalesce(sum(t.amount) FILTER (WHERE t.kind = 'recette' AND t.status = 'prevue'), 0) AS recettes_prevues,
            coalesce(sum(t.amount) FILTER (WHERE t.kind = 'depense' AND t.status = 'reglee'), 0) AS depenses_reglees,
            coalesce(sum(t.amount) FILTER (WHERE t.kind = 'depense' AND t.status = 'prevue'), 0) AS depenses_prevues,
            (SELECT count(*)::int FROM expense_claims c WHERE c.event_id = e.id AND c.status = 'demandee') AS pending_count,
            (SELECT coalesce(sum(c.amount), 0) FROM expense_claims c WHERE c.event_id = e.id AND c.status = 'demandee') AS pending_amount,
            count(t.id) AS entries
       FROM events e
       LEFT JOIN treasury_entries t ON t.event_id = e.id
      WHERE e.kind = 'prestation' AND ${LOCAL_DAY} BETWEEN $1 AND $2 AND ($3::int IS NULL OR e.id = $3)
      GROUP BY e.id
      ORDER BY e.starts_at DESC`,
    [start, end, eventId],
  );
  const prestations = rows
    // Une prestation annulée ou sans suite n'apparaît que si de l'argent y est rattaché
    .filter((p) => ["confirme", "a_confirmer"].includes(p.status) || Number(p.entries) > 0 || p.pending_count > 0)
    .map((p) => {
      const recettes = { reglee: round(p.recettes_reglees), prevue: round(p.recettes_prevues) };
      const depenses = { reglee: round(p.depenses_reglees), prevue: round(p.depenses_prevues) };
      const solde = round(recettes.reglee - depenses.reglee);
      return {
        id: p.id,
        title: p.title,
        day: p.day,
        status: p.status,
        fee: p.fee_amount === null ? null : round(p.fee_amount),
        recettes,
        depenses,
        solde,
        soldePrevu: round(solde + recettes.prevue - depenses.prevue),
        pendingClaims: { count: p.pending_count, amount: round(p.pending_amount) },
      };
    });
  const documents = await documentsOf(prestations.map((p) => p.id));
  return { fiscalYear, start, end, prestations: prestations.map((p) => ({ ...p, ...documents.get(p.id) })) };
};

module.exports = { listPrestations };

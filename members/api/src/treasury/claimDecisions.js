/**
 * Décisions de la trésorerie sur les demandes de défraiement. Valider crée la dépense « prévue » dans le tableau
 * (catégorie Défraiements, rattachée à la prestation), avec les justificatifs de la demande ; la trésorerie la règle
 * ensuite comme toute écriture. Refuser demande un motif. Rouvrir annule la décision (et la dépense, si elle n'est
 * pas encore réglée). Le membre est prévenu de chaque décision.
 */
const { HttpError } = require("../../../../shared/http");
const { withTransaction } = require("../db/pool");
const { audit } = require("../lib/audit");
const { notify, flushOutboxLater } = require("../notifications/service");
const { getClaim } = require("./claims");

const euros = (amount) => `${amount.toFixed(2).replace(".", ",")} €`;

const lockClaim = async (db, id) => {
  const { rows } = await db.query("SELECT * FROM expense_claims WHERE id = $1 FOR UPDATE", [id]);
  if (!rows.length) throw new HttpError(404, "Demande introuvable");
  return rows[0];
};

const MY_CLAIMS = "/moi/defraiements";

const tell = (db, claim, title, body) =>
  notify(db, [{ id: claim.member.id }], {
    type: "expense_claim.decision",
    title,
    body,
    link: MY_CLAIMS,
  });

const validateClaim = (id, { dueOn }, actor) =>
  withTransaction(async (db) => {
    const row = await lockClaim(db, id);
    if (row.status !== "demandee") throw new HttpError(409, "Cette demande a déjà été traitée");
    const claim = await getClaim(id, db);
    if (claim.amount === null) throw new HttpError(409, "Fixez d'abord les km du trajet");
    const { rows: category } = await db.query(
      "SELECT id, commission_id FROM treasury_categories WHERE system_key = 'defraiements'",
    );
    const { rows: entry } = await db.query(
      `INSERT INTO treasury_entries (kind, label, amount, commission_id, category_id, due_on, status, event_id, notes, created_by)
       VALUES ('depense', $1, $2, $3, $4, coalesce($5::date, CURRENT_DATE), 'prevue', $6, $7, $8) RETURNING id`,
      [
        `Défraiement ${claim.member.name} : ${claim.label}`,
        claim.amount,
        category[0]?.commission_id ?? null,
        category[0]?.id ?? null,
        dueOn || null,
        claim.event?.id ?? null,
        claim.notes,
        actor.id,
      ],
    );
    await db.query("UPDATE treasury_attachments SET entry_id = $1 WHERE claim_id = $2", [entry[0].id, id]);
    await db.query(
      `UPDATE expense_claims SET status = 'validee', decided_by = $1, decided_at = now(), decision_note = NULL, entry_id = $2
        WHERE id = $3`,
      [actor.id, entry[0].id, id],
    );
    await audit(db, {
      actorId: actor.id,
      action: "expense_claim.validate",
      targetType: "expense_claim",
      targetId: id,
      details: { entryId: entry[0].id },
    });
    await tell(
      db,
      claim,
      `Défraiement validé : ${euros(claim.amount)}`,
      `${claim.label}${claim.event ? ` (${claim.event.title})` : ""} sera remboursé par la trésorerie.`,
    );
    flushOutboxLater();
    return getClaim(id, db);
  });

const refuseClaim = (id, { note }, actor) =>
  withTransaction(async (db) => {
    const row = await lockClaim(db, id);
    if (row.status !== "demandee") throw new HttpError(409, "Cette demande a déjà été traitée");
    await db.query(
      "UPDATE expense_claims SET status = 'refusee', decided_by = $1, decided_at = now(), decision_note = $2 WHERE id = $3",
      [actor.id, note, id],
    );
    const claim = await getClaim(id, db);
    await audit(db, {
      actorId: actor.id,
      action: "expense_claim.refuse",
      targetType: "expense_claim",
      targetId: id,
      details: { note },
    });
    await tell(db, claim, `Défraiement refusé : ${claim.label}`, note);
    flushOutboxLater();
    return claim;
  });

// Annule la décision ; la dépense d'une demande validée disparaît, sauf si elle est déjà réglée
const reopenClaim = (id, actor) =>
  withTransaction(async (db) => {
    const row = await lockClaim(db, id);
    if (row.status === "demandee") throw new HttpError(409, "Cette demande n'a pas encore été traitée");
    if (row.entry_id) {
      const { rows } = await db.query("SELECT status FROM treasury_entries WHERE id = $1", [row.entry_id]);
      if (rows[0]?.status === "reglee") throw new HttpError(409, "La dépense est déjà réglée : annulez d'abord son règlement");
      await db.query("UPDATE treasury_attachments SET entry_id = NULL WHERE entry_id = $1 AND claim_id = $2", [row.entry_id, id]);
      await db.query("UPDATE expense_claims SET entry_id = NULL WHERE id = $1", [id]);
      await db.query("DELETE FROM treasury_entries WHERE id = $1", [row.entry_id]);
    }
    await db.query(
      "UPDATE expense_claims SET status = 'demandee', decided_by = NULL, decided_at = NULL, decision_note = NULL WHERE id = $1",
      [id],
    );
    await audit(db, { actorId: actor.id, action: "expense_claim.reopen", targetType: "expense_claim", targetId: id });
    return getClaim(id, db);
  });

module.exports = { validateClaim, refuseClaim, reopenClaim };

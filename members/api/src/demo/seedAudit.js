/**
 * Démo du journal des modifications : un mois d'activité fictive des profils de démonstration, tirée des données
 * de démo (membres accueillis, prestations, devis, factures, défraiements, costumes, instruments). Les lignes sont
 * inscrites dans l'ordre du temps, comme le journal les reçoit.
 */
const DAY = 24 * 3600 * 1000;

const seedAudit = async (db) => {
  const persona = async (key) => (await db.query("SELECT id FROM users WHERE demo_persona = $1", [key])).rows[0]?.id;
  const [admin, meneur, tour, tresorerie, costume, instru] = await Promise.all(
    ["admin_site", "meneur", "elu_tour", "elu_tresorerie", "elu_costume", "elu_instru"].map(persona),
  );
  const rows = async (sql) => (await db.query(sql)).rows;
  const entries = [];
  // daysAgo : il y a combien de jours (décimal, pour étaler dans la journée)
  const add = (daysAgo, actorId, action, targetType, targetId, details) =>
    entries.push({ daysAgo, actorId, action, targetType, targetId, details });

  (await rows("SELECT id FROM users WHERE demo_persona IS NULL AND status = 'actif' ORDER BY id DESC LIMIT 4")).forEach((u, i) =>
    add(28 - i * 0.1, admin, "member.create", "member", u.id),
  );
  add(26.5, admin, "role.grant", "member", meneur, { role: "meneur" });
  (await rows("SELECT id FROM events WHERE kind = 'prestation' ORDER BY id")).forEach((e, i) =>
    add(25 - i * 3, meneur, "event.create", "event", e.id),
  );
  (await rows("SELECT id, number, status FROM quotes ORDER BY id")).forEach((q, i) => {
    add(22 - i * 2, tour, "quote.create", "quote", q.id, { number: q.number });
    if (q.status !== "brouillon") add(21.5 - i * 2, tour, "quote.status", "quote", q.id, { status: q.status });
  });
  (
    await rows(
      "SELECT i.id, i.number, i.status, cn.number AS credit FROM invoices i LEFT JOIN credit_notes cn ON cn.invoice_id = i.id ORDER BY i.id",
    )
  ).forEach((inv, i) => {
    add(10 - i * 1.5, tour, "invoice.create", "invoice", inv.id, { number: inv.number });
    if (inv.credit) add(9.5, tour, "invoice.cancel", "invoice", inv.id, { creditNote: inv.credit });
  });
  (await rows("SELECT id, status FROM expense_claims ORDER BY id")).forEach((c, i) => {
    if (c.status === "validee") add(7 - i * 0.2, tresorerie, "expense_claim.validate", "expense_claim", c.id);
  });
  (await rows("SELECT id FROM treasury_entries ORDER BY id DESC LIMIT 3")).forEach((t, i) =>
    add(5 - i, tresorerie, "treasury.entry.create", "treasury_entry", t.id),
  );
  (await rows("SELECT piece_id, user_id FROM costume_assignments ORDER BY id DESC LIMIT 3")).forEach((a, i) =>
    add(4 - i * 0.3, costume, "costume.assign", "member", a.user_id, { pieceId: a.piece_id }),
  );
  (await rows("SELECT instrument_id, user_id FROM instrument_assignments ORDER BY id DESC LIMIT 2")).forEach((a, i) =>
    add(2 - i * 0.5, instru, "instrument.assign", "instrument", a.instrument_id, { userId: a.user_id }),
  );

  entries.sort((a, b) => b.daysAgo - a.daysAgo);
  for (const e of entries) {
    await db.query(
      `INSERT INTO audit_log (actor_id, action, target_type, target_id, details, created_at)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        e.actorId,
        e.action,
        e.targetType,
        e.targetId,
        e.details ? JSON.stringify(e.details) : null,
        new Date(Date.now() - e.daysAgo * DAY),
      ],
    );
  }
  return entries.length;
};

module.exports = { seedAudit };

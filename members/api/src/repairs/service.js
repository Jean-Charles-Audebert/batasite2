/**
 * Réparations : signalement par un membre, prise en charge et résolution par la Com' Instru.
 *
 *  - un membre signale un problème sur un instrument qu'il a en ce moment (la Com' Instru, sur n'importe lequel) ;
 *  - l'instrument devient « à réparer » tant qu'un signalement n'est pas résolu ;
 *  - la Com' Instru (élu et suppléants) est notifiée, l'élu en premier ;
 *  - un membre de la Com' Instru s'affecte la réparation ou l'affecte à un autre, puis l'acquitte ;
 *  - l'auteur du signalement n'est pas notifié de la résolution (échange de vive voix).
 */
const { HttpError } = require("../../../../shared/http");
const { pool, withTransaction } = require("../db/pool");
const { displayName, hasPermission, loadMemberContext } = require("../auth/permissions");
const { avatarUrl } = require("../lib/avatars");
const { audit } = require("../lib/audit");
const { notify, flushOutboxLater } = require("../notifications/service");
const { ANSWERS, questionsFor, typeLabel } = require("./checklists");
const { organisation } = require("../config/organisation");
const { pupitreLabel } = require("../lib/pupitres");

const person = (prefix, row) =>
  row[`${prefix}_id`]
    ? {
        id: row[`${prefix}_id`],
        displayName: displayName({
          nickname: row[`${prefix}_nickname`],
          first_name: row[`${prefix}_first`],
          last_name: row[`${prefix}_last`],
        }),
        firstName: row[`${prefix}_first`],
        lastName: row[`${prefix}_last`],
        nickname: row[`${prefix}_nickname`],
        avatarPath: avatarUrl(row[`${prefix}_avatar`]),
      }
    : null;

const SELECT = `
  SELECT r.*, i.code AS instrument_code, i.pupitre AS instrument_pupitre,
         rep.id AS reporter_id, rep.first_name AS reporter_first, rep.last_name AS reporter_last,
         rep.nickname AS reporter_nickname, rep.avatar_path AS reporter_avatar,
         asg.id AS assignee_id, asg.first_name AS assignee_first, asg.last_name AS assignee_last,
         asg.nickname AS assignee_nickname, asg.avatar_path AS assignee_avatar,
         res.id AS resolver_id, res.first_name AS resolver_first, res.last_name AS resolver_last,
         res.nickname AS resolver_nickname, res.avatar_path AS resolver_avatar
    FROM repair_requests r
    JOIN instruments i ON i.id = r.instrument_id
    JOIN users rep ON rep.id = r.reported_by
    LEFT JOIN users asg ON asg.id = r.assignee_id
    LEFT JOIN users res ON res.id = r.resolved_by`;

const toRepair = (row) => {
  const questions = questionsFor(row.type, row.instrument_pupitre);
  return {
    id: row.id,
    type: row.type,
    typeLabel: typeLabel(row.type),
    status: row.status,
    instrument: { id: row.instrument_id, code: row.instrument_code, pupitre: row.instrument_pupitre },
    reporter: person("reporter", row),
    assignee: person("assignee", row),
    resolvedBy: person("resolver", row),
    checklist: questions.map((q) => ({ key: q.key, label: q.label, answer: row.checklist[q.key] || null })),
    description: row.description,
    resolutionNote: row.resolution_note,
    createdAt: row.created_at,
    resolvedAt: row.resolved_at,
  };
};

const getRepair = async (id, db = pool) => {
  const { rows } = await db.query(`${SELECT} WHERE r.id = $1`, [id]);
  if (!rows.length) throw new HttpError(404, "Réparation introuvable");
  return toRepair(rows[0]);
};

/**
 * Liste : `view` = a_prendre (ouvertes, sans responsable) | miennes (affectées à moi, non résolues)
 *                | en_cours (toutes les non résolues) | resolues | instrument (avec instrumentId)
 */
const listRepairs = async ({ view, viewer, instrumentId }) => {
  const where = {
    a_prendre: "r.status = 'ouvert'",
    miennes: `r.status <> 'resolu' AND r.assignee_id = ${Number(viewer.id)}`,
    en_cours: "r.status <> 'resolu'",
    resolues: "r.status = 'resolu'",
    instrument: "r.instrument_id = $1",
  }[view];
  if (!where) throw new HttpError(400, "Vue inconnue");
  const order = view === "resolues" ? "r.resolved_at DESC" : "r.status = 'resolu', r.created_at";
  const { rows } = await pool.query(
    `${SELECT} WHERE ${where} ORDER BY ${order} LIMIT 200`,
    view === "instrument" ? [instrumentId] : []
  );
  return rows.map(toRepair);
};

// Nombre de réparations à traiter (pour les compteurs)
const countOpen = async (viewer) => {
  const { rows } = await pool.query(
    `SELECT COUNT(*) FILTER (WHERE status = 'ouvert')::int AS a_prendre,
            COUNT(*) FILTER (WHERE status <> 'resolu' AND assignee_id = $1)::int AS miennes,
            COUNT(*) FILTER (WHERE status <> 'resolu')::int AS en_cours
       FROM repair_requests`,
    [viewer.id]
  );
  return rows[0];
};

/**
 * Destinataires des signalements : membres actifs ayant explicitement la permission repairs.notify
 * (Com' Instru de la saison en cours, élu en premier, ou rôle la donnant). Un rôle « toutes permissions »
 * ne reçoit pas ces notifications : il ne fait pas partie de la Com' Instru.
 */
const notificationRecipients = async (db) => {
  const { rows } = await db.query(
    `SELECT u.id, u.email, MIN(CASE WHEN uc.level = 'elu' THEN 0 ELSE 1 END) AS rank
       FROM users u
       LEFT JOIN user_commissions uc ON uc.user_id = u.id
       LEFT JOIN commissions c ON c.id = uc.commission_id
       LEFT JOIN seasons s ON s.id = uc.season_id AND s.is_current
       LEFT JOIN user_roles ur ON ur.user_id = u.id
       LEFT JOIN roles r ON r.id = ur.role_id
      WHERE u.status = 'actif'
        AND ((s.id IS NOT NULL AND 'repairs.notify' = ANY(c.permissions))
             OR 'repairs.notify' = ANY(r.permissions))
      GROUP BY u.id, u.email
      ORDER BY rank, u.id`
  );
  return rows;
};

// Valide les réponses : uniquement les questions prévues pour ce pupitre, réponses connues
const cleanChecklist = (type, pupitre, checklist) => {
  const questions = questionsFor(type, pupitre);
  const clean = {};
  for (const q of questions) {
    const answer = checklist?.[q.key];
    if (answer === undefined || answer === null) continue;
    if (!Object.hasOwn(ANSWERS, answer)) throw new HttpError(400, `Réponse invalide pour « ${q.label} »`);
    clean[q.key] = answer;
  }
  return clean;
};

const reportProblem = async (instrumentId, { type, checklist, description }, reporter) => {
  const result = await withTransaction(async (db) => {
    const { rows } = await db.query(
      `SELECT i.id, i.code, i.pupitre, i.out_of_service, a.user_id AS holder_id
         FROM instruments i
         LEFT JOIN instrument_assignments a ON a.instrument_id = i.id AND a.end_date IS NULL
        WHERE i.id = $1`,
      [instrumentId]
    );
    const instrument = rows[0];
    if (!instrument) throw new HttpError(404, "Instrument introuvable");
    const isHolder = instrument.holder_id === reporter.id;
    if (!isHolder && !hasPermission(reporter, "instruments.manage")) {
      throw new HttpError(403, "Vous ne pouvez signaler un problème que sur vos instruments");
    }
    if (type === "autre" && !description) throw new HttpError(400, "Précisez le problème");
    if (type === "lumieres" && !questionsFor("lumieres", instrument.pupitre).length) {
      throw new HttpError(400, "Ce pupitre n'a pas de lumières");
    }

    const clean = cleanChecklist(type, instrument.pupitre, checklist);
    const { rows: created } = await db.query(
      `INSERT INTO repair_requests (instrument_id, reported_by, type, checklist, description)
       VALUES ($1, $2, $3, $4, $5) RETURNING id`,
      [instrument.id, reporter.id, type, JSON.stringify(clean), description || null]
    );
    const repairId = created[0].id;
    await audit(db, { actorId: reporter.id, action: "repair.report", targetType: "repair", targetId: repairId, details: { instrumentId, type } });

    // Notification de la Com' Instru (sauf l'auteur lui-même)
    const recipients = (await notificationRecipients(db)).filter((r) => r.id !== reporter.id);
    const label = typeLabel(type);
    const lines = questionsFor(type, instrument.pupitre)
      .filter((q) => clean[q.key])
      .map((q) => `- ${q.label} ${ANSWERS[clean[q.key]]}`);
    await notify(db, recipients, {
      type: "repair.new",
      title: `${instrument.code} : ${label.toLowerCase()}`,
      body: `Signalé par ${reporter.displayName}${description ? ` — ${description.slice(0, 120)}` : ""}`,
      link: `/reparations/${repairId}`,
      emailSubject: `[${organisation.shortName}] ${instrument.code} (${pupitreLabel(instrument.pupitre)}) : ${label.toLowerCase()}`,
      emailText: [
        `${reporter.displayName} signale un problème sur ${instrument.code} (${pupitreLabel(instrument.pupitre)}).`,
        `Type : ${label}`,
        ...(lines.length ? ["", "Vérifications :", ...lines] : []),
        ...(description ? ["", `Précisions : ${description}`] : []),
        "",
        "Prenez-la en charge dans l'application :",
      ].join("\n"),
    });
    return getRepair(repairId, db);
  });
  flushOutboxLater();
  return result;
};

// Affecte une réparation (à soi-même ou à un autre membre de la Com' Instru)
const assignRepair = async (id, assigneeId, actor) => {
  const assignee = await loadMemberContext(assigneeId);
  if (!assignee || !assignee.permissions.includes("instruments.manage")) {
    throw new HttpError(400, "La réparation doit être confiée à un membre de la Com' Instru");
  }
  const result = await withTransaction(async (db) => {
    const { rows } = await db.query("SELECT status, assignee_id FROM repair_requests WHERE id = $1 FOR UPDATE", [id]);
    if (!rows.length) throw new HttpError(404, "Réparation introuvable");
    if (rows[0].status === "resolu") throw new HttpError(409, "Cette réparation est déjà résolue");
    await db.query(
      "UPDATE repair_requests SET assignee_id = $1, status = 'pris_en_charge', updated_at = now() WHERE id = $2",
      [assigneeId, id]
    );
    await audit(db, { actorId: actor.id, action: "repair.assign", targetType: "repair", targetId: id, details: { assigneeId } });
    const repair = await getRepair(id, db);
    if (assigneeId !== actor.id) {
      const { rows: u } = await db.query("SELECT id, email FROM users WHERE id = $1", [assigneeId]);
      await notify(db, u, {
        type: "repair.assigned",
        title: `${repair.instrument.code} : réparation qui vous est confiée`,
        body: `${actor.displayName} vous a confié « ${repair.typeLabel.toLowerCase()} »`,
        link: `/reparations/${id}`,
        emailSubject: `[${organisation.shortName}] ${repair.instrument.code} : réparation qui vous est confiée`,
        emailText: `${actor.displayName} vous a confié la réparation « ${repair.typeLabel} » de ${repair.instrument.code}.\nContactez ${repair.reporter.displayName} pour récupérer l'instrument.`,
      });
    }
    return repair;
  });
  flushOutboxLater();
  return result;
};

// Acquitte une réparation : elle sort de la liste des tâches (l'auteur n'est pas notifié)
const resolveRepair = (id, note, actor) =>
  withTransaction(async (db) => {
    const { rows } = await db.query("SELECT status FROM repair_requests WHERE id = $1 FOR UPDATE", [id]);
    if (!rows.length) throw new HttpError(404, "Réparation introuvable");
    if (rows[0].status === "resolu") throw new HttpError(409, "Cette réparation est déjà résolue");
    await db.query(
      `UPDATE repair_requests
          SET status = 'resolu', resolution_note = $1, resolved_by = $2, resolved_at = now(),
              assignee_id = COALESCE(assignee_id, $2), updated_at = now()
        WHERE id = $3`,
      [note || null, actor.id, id]
    );
    await audit(db, { actorId: actor.id, action: "repair.resolve", targetType: "repair", targetId: id, details: { note } });
    return getRepair(id, db);
  });

// Membres de la Com' Instru (pour « Affecter à… »)
const listTeam = async () => {
  const { rows } = await pool.query(
    `SELECT DISTINCT u.id, u.first_name, u.last_name, u.nickname, u.avatar_path
       FROM users u
       JOIN user_commissions uc ON uc.user_id = u.id
       JOIN commissions c ON c.id = uc.commission_id
       JOIN seasons s ON s.id = uc.season_id AND s.is_current
      WHERE u.status = 'actif' AND 'instruments.manage' = ANY(c.permissions)
      ORDER BY u.first_name`
  );
  return rows.map((u) => ({ id: u.id, displayName: displayName(u), avatarPath: avatarUrl(u.avatar_path), nickname: u.nickname, firstName: u.first_name, lastName: u.last_name }));
};

module.exports = { getRepair, listRepairs, countOpen, reportProblem, assignRepair, resolveRepair, listTeam };

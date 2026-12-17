/**
 * Administration des membres (bureau) : fiches complètes, création, invitation, archivage, suppression.
 *
 *  - archiver (members.manage) : le membre devient « ancien », perd l'accès, ses instruments sont libérés
 *    et son matériel lumière récupéré ; toutes ses données sont conservées ;
 *  - supprimer (members.delete, admin du site) : anonymisation partielle et irréversible ;
 *    prénom, nom et historiques sont conservés.
 */
const { HttpError } = require("../../../../shared/http");
const { createToken } = require("../../../../shared/tokens");
const { pool, withTransaction } = require("../db/pool");
const { displayName } = require("../auth/permissions");
const { avatarUrl, removeAvatar } = require("../lib/avatars");
const { audit } = require("../lib/audit");
const { syncDuesEntry } = require("../treasury/dues");
const { notify, flushOutboxLater } = require("../notifications/service");

const INVITATION_DAYS = 7;

// En démo seulement : le lien d'activation est renvoyé à la personne qui invite, pour pouvoir le tester
const demoLink = (token) => {
  const { config } = require("../config");
  return config.demo.enabled && token ? { demoActivationLink: `/activer?jeton=${token}` } : {};
};

// État du compte de connexion
const accountState = (u) =>
  u.password_hash ? "actif" : u.token_purpose === "invitation" ? "invite" : u.email ? "a_inviter" : "sans_email";

const badgesFor = async (ids) => {
  const { rows } = await pool.query(
    `SELECT ur.user_id, 'role' AS kind, r.key, r.label, r.badge_color AS color, NULL AS level, 0 AS pos
       FROM user_roles ur JOIN roles r ON r.id = ur.role_id
      WHERE ur.user_id = ANY($1) AND NOT r.is_secret
     UNION ALL
     SELECT uc.user_id, 'commission', c.key, c.label, c.badge_color, uc.level, c.position
       FROM user_commissions uc
       JOIN commissions c ON c.id = uc.commission_id
       JOIN seasons s ON s.id = uc.season_id AND s.is_current
      WHERE uc.user_id = ANY($1)
     ORDER BY 1, 2 DESC, 7, 4`,
    [ids]
  );
  const map = new Map();
  for (const r of rows) {
    if (!map.has(r.user_id)) map.set(r.user_id, { roles: [], commissions: [] });
    const entry = { key: r.key, label: r.label, badge: { color: r.color } };
    if (r.kind === "role") map.get(r.user_id).roles.push(entry);
    else map.get(r.user_id).commissions.push({ ...entry, level: r.level });
  }
  return map;
};

const toAdminMember = (u, badges) => ({
  id: u.id,
  displayName: displayName(u),
  firstName: u.first_name,
  lastName: u.last_name,
  nickname: u.nickname,
  avatarPath: avatarUrl(u.avatar_path),
  status: u.status,
  email: u.email,
  account: accountState(u),
  phone: u.phone,
  contactEmail: u.contact_email,
  address: u.address,
  costumeTopSize: u.costume_top_size,
  costumeBottomSize: u.costume_bottom_size,
  costumeCut: u.costume_cut,
  birthDate: u.birth_day, // texte AAAA-MM-JJ : pas de décalage de fuseau horaire
  joinedYear: u.joined_year,
  archivedAt: u.archived_at,
  instrumentCode: u.instrument_code,
  pupitre: u.instrument_pupitre || u.pupitre,
  homePupitre: u.pupitre,
  membership: u.season_label
    ? { season: u.season_label, duesStatus: u.dues_status || "non_payee", duesAmountPaid: u.dues_amount_paid === null ? null : Number(u.dues_amount_paid), depositGiven: Boolean(u.deposit_given) }
    : null,
  ...(badges.get(u.id) || { roles: [], commissions: [] }),
});

const SELECT = `
  SELECT u.*, to_char(u.birth_date, 'YYYY-MM-DD') AS birth_day, i.code AS instrument_code, i.pupitre AS instrument_pupitre, s.label AS season_label,
         m.dues_status, m.dues_amount_paid, m.deposit_given
    FROM users u
    LEFT JOIN instrument_assignments a ON a.user_id = u.id AND a.end_date IS NULL AND a.is_primary
    LEFT JOIN instruments i ON i.id = a.instrument_id
    LEFT JOIN seasons s ON s.is_current
    LEFT JOIN memberships m ON m.user_id = u.id AND m.season_id = s.id`;

const listMembers = async (status) => {
  const where = status === "tous" ? "u.status <> 'supprime'" : "u.status = $1";
  const { rows } = await pool.query(
    `${SELECT} WHERE ${where} ORDER BY lower(u.last_name), lower(u.first_name)`,
    status === "tous" ? [] : [status]
  );
  const badges = await badgesFor(rows.map((r) => r.id));
  return rows.map((u) => toAdminMember(u, badges));
};

const getMember = async (id, db = pool) => {
  const { rows } = await db.query(`${SELECT} WHERE u.id = $1 AND u.status <> 'supprime'`, [id]);
  if (!rows.length) throw new HttpError(404, "Membre introuvable");
  const badges = await badgesFor([id]);
  return toAdminMember(rows[0], badges);
};

const COLUMNS = {
  firstName: "first_name",
  lastName: "last_name",
  nickname: "nickname",
  email: "email",
  phone: "phone",
  contactEmail: "contact_email",
  address: "address",
  costumeTopSize: "costume_top_size",
  costumeBottomSize: "costume_bottom_size",
  costumeCut: "costume_cut",
  birthDate: "birth_date",
  joinedYear: "joined_year",
  homePupitre: "pupitre",
};

const normalizeValues = (data) =>
  Object.fromEntries(
    Object.entries(data).map(([k, v]) => {
      if (v === "") return [k, null];
      if (k === "lastName" && v) return [k, v.toUpperCase()];
      if (k === "email" && v) return [k, v.toLowerCase()];
      if (v instanceof Date) return [k, v.toISOString().slice(0, 10)];
      return [k, v];
    })
  );

const uniqueEmailError = (err) => {
  if (err.code === "23505") throw new HttpError(409, "Cette adresse e-mail est déjà utilisée par un autre membre");
  throw err;
};

// Prépare et envoie (ou dépose en démo) l'e-mail d'invitation ou de réinitialisation
const sendAccountLink = async (db, user, purpose, actor) => {
  const { token, tokenHash } = createToken();
  const days = purpose === "invitation" ? INVITATION_DAYS : 1;
  await db.query(
    `UPDATE users SET password_reset_token = $1, token_purpose = $2,
            password_reset_expires = now() + make_interval(days => $3), updated_at = now()
      WHERE id = $4`,
    [tokenHash, purpose, days, user.id]
  );
  const invitation = purpose === "invitation";
  // Le lien doit arriver même si le membre a choisi « jamais d'e-mail » : e-mail direct, sans notification
  const { config } = require("../config");
  const link = `${config.frontendUrl}/activer?jeton=${token}`;
  const { organisation } = require("../config/organisation");
  const tag = `[${organisation.shortName}]`;
  const subject = invitation ? `${tag} Votre accès à l'application des membres` : `${tag} Nouveau mot de passe`;
  const text = invitation
    ? `Bonjour ${user.first_name},\n\n${actor ? `${actor.displayName} vous invite` : "Vous êtes invité"} à rejoindre l'application des membres de ${organisation.name}.\nChoisissez votre mot de passe avec ce lien, valable ${INVITATION_DAYS} jours :\n\n${link}`
    : `Bonjour ${user.first_name},\n\nPour choisir un nouveau mot de passe, utilisez ce lien, valable 24 heures :\n\n${link}\n\nSi vous n'êtes pas à l'origine de cette demande, ignorez cet e-mail.`;
  await db.query(
    "INSERT INTO outbox_emails (user_id, to_email, subject, body_text, status) VALUES ($1, $2, $3, $4, $5)",
    [user.id, user.email, subject, text, config.demo.enabled || !config.smtp.host ? "demo" : "en_attente"]
  );
  return token;
};

/** Crée la fiche d'un membre et son adhésion à la saison en cours ; retourne son id. */
const insertMember = async (db, data, actor) => {
  const values = normalizeValues(data);
  const cols = Object.keys(values).map((k) => COLUMNS[k]);
  let id;
  try {
    const { rows } = await db.query(
      `INSERT INTO users (${cols.join(", ")}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(", ")}) RETURNING id`,
      Object.values(values)
    );
    id = rows[0].id;
  } catch (err) {
    uniqueEmailError(err);
  }
  await db.query(
    `INSERT INTO memberships (user_id, season_id) SELECT $1, id FROM seasons WHERE is_current ON CONFLICT DO NOTHING`,
    [id]
  );
  await audit(db, { actorId: actor.id, action: "member.create", targetType: "member", targetId: id, details: { firstName: values.firstName, lastName: values.lastName } });
  return id;
};

const createMember = async (data, { invite }, actor) => {
  const result = await withTransaction(async (db) => {
    const id = await insertMember(db, data, actor);
    const values = normalizeValues(data);
    let token = null;
    if (invite) {
      if (!values.email) throw new HttpError(400, "Une adresse e-mail est nécessaire pour inviter le membre");
      const { rows } = await db.query("SELECT id, first_name, email FROM users WHERE id = $1", [id]);
      token = await sendAccountLink(db, rows[0], "invitation", actor);
      await audit(db, { actorId: actor.id, action: "member.invite", targetType: "member", targetId: id });
    }
    return { member: await getMember(id, db), ...demoLink(token) };
  });
  flushOutboxLater();
  return result;
};

const updateMember = (id, changes, actor) =>
  withTransaction(async (db) => {
    await getMember(id, db);
    const values = normalizeValues(changes);
    const sets = Object.keys(values).map((k, i) => `${COLUMNS[k]} = $${i + 1}`);
    try {
      await db.query(`UPDATE users SET ${sets.join(", ")}, updated_at = now() WHERE id = $${sets.length + 1}`, [
        ...Object.values(values),
        id,
      ]);
    } catch (err) {
      uniqueEmailError(err);
    }
    await audit(db, { actorId: actor.id, action: "member.update", targetType: "member", targetId: id, details: Object.keys(values) });
    return getMember(id, db);
  });

const inviteMember = async (id, actor) => {
  const result = await withTransaction(async (db) => {
    const { rows } = await db.query("SELECT id, first_name, email, status, password_hash FROM users WHERE id = $1", [id]);
    const u = rows[0];
    if (!u || u.status !== "actif") throw new HttpError(404, "Membre introuvable ou inactif");
    if (!u.email) throw new HttpError(400, "Renseignez d'abord l'adresse e-mail de connexion");
    const token = await sendAccountLink(db, u, u.password_hash ? "reinitialisation" : "invitation", actor);
    await audit(db, { actorId: actor.id, action: "member.invite", targetType: "member", targetId: id });
    return { member: await getMember(id, db), ...demoLink(token) };
  });
  flushOutboxLater();
  return result;
};

// Invitation groupée : membres actifs avec une adresse, sans mot de passe, jamais invités
// ou dont l'invitation a expiré. Les e-mails partent par la file d'envoi (50 par passage).
const inviteAllPending = async (actor) => {
  const count = await withTransaction(async (db) => {
    const { rows } = await db.query(
      `SELECT id, first_name, email FROM users
        WHERE status = 'actif' AND email IS NOT NULL AND password_hash IS NULL
          AND (token_purpose IS NULL OR password_reset_expires < now())
        ORDER BY id`
    );
    for (const u of rows) {
      await sendAccountLink(db, u, "invitation", actor);
      await audit(db, { actorId: actor.id, action: "member.invite", targetType: "member", targetId: u.id });
    }
    return rows.length;
  });
  flushOutboxLater();
  return { invited: count };
};

// Archiver : accès coupé, instruments libérés, matériel lumière récupéré, données conservées
const archiveMember = (id, actor) =>
  withTransaction(async (db) => {
    if (id === actor.id) throw new HttpError(400, "Vous ne pouvez pas vous archiver vous-même");
    const { rows } = await db.query("SELECT status FROM users WHERE id = $1 FOR UPDATE", [id]);
    if (!rows.length || rows[0].status !== "actif") throw new HttpError(404, "Membre introuvable ou déjà archivé");
    const { rowCount: instruments } = await db.query(
      "UPDATE instrument_assignments SET end_date = CURRENT_DATE WHERE user_id = $1 AND end_date IS NULL",
      [id]
    );
    const { rowCount: lights } = await db.query(
      "UPDATE light_loans SET end_date = CURRENT_DATE WHERE user_id = $1 AND end_date IS NULL",
      [id]
    );
    await db.query(
      `UPDATE users SET status = 'ancien', archived_at = now(), token_version = token_version + 1,
              password_reset_token = NULL, token_purpose = NULL, updated_at = now()
        WHERE id = $1`,
      [id]
    );
    await audit(db, { actorId: actor.id, action: "member.archive", targetType: "member", targetId: id, details: { instruments, lights } });
    return { member: await getMember(id, db), released: { instruments, lights } };
  });

const reactivateMember = (id, actor) =>
  withTransaction(async (db) => {
    const { rowCount } = await db.query(
      "UPDATE users SET status = 'actif', archived_at = NULL, updated_at = now() WHERE id = $1 AND status = 'ancien'",
      [id]
    );
    if (!rowCount) throw new HttpError(404, "Membre introuvable ou déjà actif");
    await db.query(`INSERT INTO memberships (user_id, season_id) SELECT $1, id FROM seasons WHERE is_current ON CONFLICT DO NOTHING`, [id]);
    await audit(db, { actorId: actor.id, action: "member.reactivate", targetType: "member", targetId: id });
    return getMember(id, db);
  });

// Supprimer : anonymisation partielle irréversible (prénom, nom et historiques conservés)
const deleteMember = (id, actor) =>
  withTransaction(async (db) => {
    if (id === actor.id) throw new HttpError(400, "Vous ne pouvez pas supprimer votre propre compte");
    const { rows } = await db.query(
      `SELECT u.status, u.avatar_path,
              EXISTS (SELECT 1 FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = u.id AND r.is_secret) AS protected
         FROM users u WHERE u.id = $1 FOR UPDATE`,
      [id]
    );
    if (!rows.length || rows[0].status === "supprime") throw new HttpError(404, "Membre introuvable");
    if (rows[0].protected) throw new HttpError(403, "Ce compte ne peut pas être supprimé");
    await db.query("UPDATE instrument_assignments SET end_date = CURRENT_DATE WHERE user_id = $1 AND end_date IS NULL", [id]);
    await db.query("UPDATE light_loans SET end_date = CURRENT_DATE WHERE user_id = $1 AND end_date IS NULL", [id]);
    await db.query("DELETE FROM user_roles WHERE user_id = $1", [id]);
    await db.query("DELETE FROM user_commissions WHERE user_id = $1", [id]);
    await db.query("DELETE FROM notifications WHERE user_id = $1", [id]);
    await db.query("DELETE FROM outbox_emails WHERE user_id = $1", [id]);
    await db.query(
      `UPDATE users SET status = 'supprime', deleted_at = now(), token_version = token_version + 1,
              email = NULL, password_hash = NULL, password_reset_token = NULL, token_purpose = NULL,
              nickname = NULL, avatar_path = NULL, address = NULL, phone = NULL, contact_email = NULL,
              costume_top_size = NULL, costume_bottom_size = NULL, costume_cut = NULL, birth_date = NULL, demo_persona = NULL,
              updated_at = now()
        WHERE id = $1`,
      [id]
    );
    await audit(db, { actorId: actor.id, action: "member.delete", targetType: "member", targetId: id });
    return rows[0].avatar_path;
  }).then((avatar) => removeAvatar(avatar));

// Cotisation et caution de la saison en cours
const updateMembership = (id, changes, actor) =>
  withTransaction(async (db) => {
    await getMember(id, db);
    const { rows: season } = await db.query("SELECT id FROM seasons WHERE is_current");
    if (!season.length) throw new HttpError(409, "Aucune saison en cours");
    await db.query(
      `INSERT INTO memberships (user_id, season_id, dues_status, dues_amount_paid, deposit_given)
       VALUES ($1, $2, COALESCE($3, 'non_payee'), $4, COALESCE($5, false))
       ON CONFLICT (user_id, season_id) DO UPDATE SET
         dues_status = COALESCE($3, memberships.dues_status),
         dues_amount_paid = CASE WHEN $6 THEN $4 ELSE memberships.dues_amount_paid END,
         deposit_given = COALESCE($5, memberships.deposit_given)`,
      [
        id,
        season[0].id,
        changes.duesStatus ?? null,
        changes.duesAmountPaid ?? null,
        changes.depositGiven ?? null,
        Object.hasOwn(changes, "duesAmountPaid"),
      ]
    );
    await syncDuesEntry(db, id, season[0].id);
    await audit(db, { actorId: actor.id, action: "member.membership", targetType: "member", targetId: id, details: changes });
    return getMember(id, db);
  });

module.exports = {
  insertMember,
  listMembers,
  getMember,
  createMember,
  updateMember,
  inviteMember,
  inviteAllPending,
  archiveMember,
  reactivateMember,
  deleteMember,
  updateMembership,
  sendAccountLink,
  notify,
};

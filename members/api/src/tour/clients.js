/**
 * Clients des prestations (collectivités, associations, entreprises, particuliers) et leurs contacts.
 * Un client ne se supprime pas : on l'archive, ses prestations passées le gardent.
 */
const { HttpError } = require("../../../../shared/http");
const { pool, withTransaction } = require("../db/pool");
const { audit } = require("../lib/audit");
const { config } = require("../config");

const KINDS = Object.freeze([
  { key: "collectivite", label: "Collectivité" },
  { key: "association", label: "Association" },
  { key: "entreprise", label: "Entreprise" },
  { key: "particulier", label: "Particulier" },
  { key: "autre", label: "Autre" },
]);
const KIND_KEYS = KINDS.map((k) => k.key);

const COLUMNS = {
  kind: "kind",
  name: "name",
  address: "address",
  postalCode: "postal_code",
  city: "city",
  siret: "siret",
  email: "email",
  phone: "phone",
  notes: "notes",
  archived: "archived",
};
const CONTACT_COLUMNS = { name: "name", role: "role", email: "email", phone: "phone", isPrimary: "is_primary" };

const toContact = (c) => ({ id: c.id, name: c.name, role: c.role, email: c.email, phone: c.phone, isPrimary: c.is_primary });

const toClient = (r) => ({
  id: r.id,
  kind: r.kind,
  name: r.name,
  address: r.address,
  postalCode: r.postal_code,
  city: r.city,
  siret: r.siret,
  email: r.email,
  phone: r.phone,
  notes: r.notes,
  archived: r.archived,
});

/** Clients (les actifs d'abord), avec leur contact principal et le nombre de prestations ; recherche sur le nom et la ville. */
const listClients = async ({ search } = {}) => {
  const { rows } = await pool.query(
    `SELECT c.*, (SELECT count(*)::int FROM events e WHERE e.client_id = c.id) AS prestations,
            p.id AS contact_id, p.name AS contact_name, p.role AS contact_role, p.email AS contact_email,
            p.phone AS contact_phone, p.is_primary AS contact_primary
       FROM clients c
       LEFT JOIN LATERAL (SELECT * FROM client_contacts WHERE client_id = c.id ORDER BY is_primary DESC, id LIMIT 1) p ON true
      WHERE $1::text IS NULL OR c.name ILIKE '%' || $1 || '%' OR c.city ILIKE '%' || $1 || '%'
      ORDER BY c.archived, lower(c.name)`,
    [search || null],
  );
  return rows.map((r) => ({
    ...toClient(r),
    prestations: r.prestations,
    contact: r.contact_id
      ? toContact({
          id: r.contact_id,
          name: r.contact_name,
          role: r.contact_role,
          email: r.contact_email,
          phone: r.contact_phone,
          is_primary: r.contact_primary,
        })
      : null,
  }));
};

/** Fiche d'un client : coordonnées, contacts, prestations (les plus récentes d'abord). */
const getClient = async (id, db = pool) => {
  const { rows } = await db.query("SELECT * FROM clients WHERE id = $1", [id]);
  if (!rows.length) throw new HttpError(404, "Client introuvable");
  const [{ rows: contacts }, { rows: events }] = await Promise.all([
    db.query("SELECT * FROM client_contacts WHERE client_id = $1 ORDER BY is_primary DESC, id", [id]),
    db.query(
      `SELECT id, title, status, fee_amount, to_char(starts_at AT TIME ZONE '${config.timeZone}', 'YYYY-MM-DD') AS day
         FROM events WHERE client_id = $1 ORDER BY starts_at DESC`,
      [id],
    ),
  ]);
  return {
    ...toClient(rows[0]),
    contacts: contacts.map(toContact),
    prestations: events.map((e) => ({
      id: e.id,
      title: e.title,
      day: e.day,
      status: e.status,
      fee: e.fee_amount === null ? null : Number(e.fee_amount),
    })),
  };
};

const duplicate = (name) => (err) => {
  if (err.code === "23505") throw new HttpError(409, `Le client « ${name} » existe déjà`);
  throw err;
};

const assignments = (columns, data, offset = 0) => {
  const keys = Object.keys(data).filter((k) => k in columns);
  return { keys, sql: keys.map((k, i) => `${columns[k]} = $${i + 1 + offset}`).join(", "), values: keys.map((k) => data[k]) };
};

// Ajout (id null) ou modification d'un client ; retourne sa fiche
const saveClient = (id, data, actor) =>
  withTransaction(async (db) => {
    const { keys, sql, values } = assignments(COLUMNS, data);
    let clientId = id;
    if (id) {
      const { rowCount } = await db
        .query(`UPDATE clients SET ${sql}, updated_at = now() WHERE id = $${keys.length + 1}`, [...values, id])
        .catch(duplicate(data.name));
      if (!rowCount) throw new HttpError(404, "Client introuvable");
    } else {
      const { rows } = await db
        .query(
          `INSERT INTO clients (${keys.map((k) => COLUMNS[k]).join(", ")}) VALUES (${keys.map((_, i) => `$${i + 1}`).join(", ")}) RETURNING id`,
          values,
        )
        .catch(duplicate(data.name));
      clientId = rows[0].id;
    }
    await audit(db, {
      actorId: actor.id,
      action: id ? "client.update" : "client.create",
      targetType: "client",
      targetId: clientId,
      details: { name: data.name, archived: data.archived },
    });
    return getClient(clientId, db);
  });

// Un seul contact principal par client
const markPrimary = async (db, clientId, contactId) => {
  await db.query("UPDATE client_contacts SET is_primary = (id = $2) WHERE client_id = $1", [clientId, contactId]);
};

// Ajout (contactId null) ou modification d'un contact
const saveContact = (clientId, contactId, data, actor) =>
  withTransaction(async (db) => {
    const { rows: client } = await db.query("SELECT id FROM clients WHERE id = $1 FOR UPDATE", [clientId]);
    if (!client.length) throw new HttpError(404, "Client introuvable");
    const { isPrimary, ...fields } = data;
    const { keys, sql, values } = assignments(CONTACT_COLUMNS, fields);
    let id = contactId;
    if (contactId) {
      if (keys.length) {
        const { rowCount } = await db.query(
          `UPDATE client_contacts SET ${sql} WHERE id = $${keys.length + 1} AND client_id = $${keys.length + 2}`,
          [...values, contactId, clientId],
        );
        if (!rowCount) throw new HttpError(404, "Contact introuvable");
      }
    } else {
      const { rows } = await db.query(
        `INSERT INTO client_contacts (client_id, ${keys.map((k) => CONTACT_COLUMNS[k]).join(", ")})
         VALUES ($1, ${keys.map((_, i) => `$${i + 2}`).join(", ")}) RETURNING id`,
        [clientId, ...values],
      );
      id = rows[0].id;
    }
    // Le premier contact est le contact principal ; on peut ensuite en désigner un autre
    const { rows: count } = await db.query("SELECT count(*)::int AS n FROM client_contacts WHERE client_id = $1", [clientId]);
    if (isPrimary || count[0].n === 1) await markPrimary(db, clientId, id);
    await audit(db, {
      actorId: actor.id,
      action: contactId ? "client.contact.update" : "client.contact.create",
      targetType: "client",
      targetId: clientId,
      details: { contactId: id, name: data.name },
    });
    return getClient(clientId, db);
  });

const deleteContact = (clientId, contactId, actor) =>
  withTransaction(async (db) => {
    const { rows } = await db.query("DELETE FROM client_contacts WHERE id = $1 AND client_id = $2 RETURNING name, is_primary", [
      contactId,
      clientId,
    ]);
    if (!rows.length) throw new HttpError(404, "Contact introuvable");
    if (rows[0].is_primary) {
      const { rows: next } = await db.query("SELECT id FROM client_contacts WHERE client_id = $1 ORDER BY id LIMIT 1", [
        clientId,
      ]);
      if (next.length) await markPrimary(db, clientId, next[0].id);
    }
    await audit(db, {
      actorId: actor.id,
      action: "client.contact.delete",
      targetType: "client",
      targetId: clientId,
      details: { contactId, name: rows[0].name },
    });
    return getClient(clientId, db);
  });

/** Vérifie le client d'une prestation et que l'organisateur choisi est bien l'un de ses contacts. */
const checkEventClient = async (db, clientId, contactId) => {
  if (clientId) {
    const { rows } = await db.query("SELECT 1 FROM clients WHERE id = $1", [clientId]);
    if (!rows.length) throw new HttpError(400, "Client inconnu");
  }
  if (contactId) {
    const { rows } = await db.query("SELECT client_id FROM client_contacts WHERE id = $1", [contactId]);
    if (!rows.length || rows[0].client_id !== clientId) throw new HttpError(400, "Ce contact n'est pas celui du client choisi");
  }
};

module.exports = { KINDS, KIND_KEYS, listClients, getClient, saveClient, saveContact, deleteContact, checkEventClient };

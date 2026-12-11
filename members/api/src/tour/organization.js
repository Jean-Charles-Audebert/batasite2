/**
 * Identité de l'association (une seule ligne) : en-tête et pied de page des devis et des factures.
 */
const { pool, withTransaction } = require("../db/pool");
const { audit } = require("../lib/audit");

const COLUMNS = {
  name: "name",
  address: "address",
  postalCode: "postal_code",
  city: "city",
  email: "email",
  phone: "phone",
  website: "website",
  siret: "siret",
  rna: "rna",
  legalNotes: "legal_notes",
  quoteTerms: "quote_terms",
  invoiceTerms: "invoice_terms",
  paymentDays: "payment_days",
};

const toOrganization = (row) => Object.fromEntries(Object.entries(COLUMNS).map(([key, column]) => [key, row[column]]));

const getOrganization = async (db = pool) => toOrganization((await db.query("SELECT * FROM organization")).rows[0]);

const saveOrganization = (data, actor) =>
  withTransaction(async (db) => {
    const keys = Object.keys(COLUMNS).filter((k) => k in data);
    if (keys.length) {
      await db.query(
        `UPDATE organization SET ${keys.map((k, i) => `${COLUMNS[k]} = $${i + 1}`).join(", ")}, updated_at = now()`,
        keys.map((k) => data[k]),
      );
    }
    await audit(db, {
      actorId: actor.id,
      action: "organization.update",
      targetType: "organization",
      targetId: null,
      details: { fields: keys },
    });
    return getOrganization(db);
  });

module.exports = { getOrganization, saveOrganization };

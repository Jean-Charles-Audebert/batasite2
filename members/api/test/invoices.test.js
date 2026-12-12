/**
 * Tests des factures du Tour : émission depuis un devis accepté, numérotation, annulation, PDF, droits.
 */
process.env.NODE_ENV = "test";
process.env.DEMO_MODE = "true";
process.env.DEMO_CODE = process.env.DEMO_CODE || "code-de-test";
process.env.JWT_ACCESS_SECRET = process.env.JWT_ACCESS_SECRET || "test-acces-secret";
process.env.JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || "test-refresh-secret";
if (process.env.TEST_DB_NAME) process.env.DB_NAME = process.env.TEST_DB_NAME;

const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");
const { config } = require("../src/config");
const { pool } = require("../src/db/pool");
const { seedDemo } = require("../src/demo/seed");
const { createApp } = require("../src/app");

let app;

before(async () => {
  await seedDemo({ log: () => {} });
  app = createApp();
});

after(async () => {
  await pool.end();
});

const loginAs = async (persona) => {
  const agent = request.agent(app);
  const res = await agent.post("/api/demo/login").send({ code: config.demo.code, persona });
  assert.equal(res.status, 200, `connexion ${persona}`);
  return agent;
};

const pdfOf = (agent, url) =>
  agent
    .get(url)
    .buffer(true)
    .parse((r, done) => {
      const chunks = [];
      r.on("data", (c) => chunks.push(c));
      r.on("end", () => done(null, Buffer.concat(chunks)));
    });

test("facture d'un devis accepté : lignes copiées, échéance, une seule en cours ; annulée, elle garde son numéro", async () => {
  const tour = await loginAs("elu_tour");
  const demo = (await tour.get("/api/tour/factures")).body;
  assert.equal(demo.invoices.length, 2, "factures de démo : une annulée par un avoir, puis la bonne");
  const [current, cancelled] = demo.invoices;
  assert.match(cancelled.number, /^F-\d{4}-0001$/);
  assert.match(cancelled.creditNote.number, /^A-\d{4}-0001$/);
  assert.deepEqual([current.status, current.creditNote], ["emise", null]);

  const accepted = (await tour.get("/api/tour/devis?statut=accepte")).body.quotes.find((q) => !q.title.includes("Noël"));
  const sent = (await tour.get("/api/tour/devis?statut=envoye")).body.quotes[0];
  assert.equal((await tour.post("/api/tour/factures").send({ quoteId: sent.id })).status, 409, "devis non accepté");

  let res = await tour.post("/api/tour/factures").send({ quoteId: accepted.id });
  assert.equal(res.status, 201);
  const invoice = res.body;
  const quote = (await tour.get(`/api/tour/devis/${accepted.id}`)).body;
  assert.deepEqual(
    [invoice.total, invoice.lines.length, invoice.client.id, invoice.quote.number, invoice.status],
    [quote.total, quote.lines.length, quote.client.id, quote.number, "emise"],
  );
  const due = new Date(`${invoice.issuedOn}T00:00:00Z`);
  due.setUTCDate(due.getUTCDate() + 30);
  assert.equal(invoice.dueOn, due.toISOString().slice(0, 10), "échéance à 30 jours");
  assert.deepEqual(quote.invoice, { id: invoice.id, number: invoice.number });
  assert.equal((await tour.post("/api/tour/factures").send({ quoteId: accepted.id })).status, 409, "déjà facturé");
  assert.equal(
    (await tour.put(`/api/tour/devis/${accepted.id}/statut`).send({ status: "envoye" })).status,
    409,
    "devis facturé figé",
  );

  const bureau = await loginAs("bureau");
  assert.equal((await bureau.get(`/api/tour/factures/${invoice.id}`)).status, 200);
  assert.equal((await bureau.post(`/api/tour/factures/${invoice.id}/annulation`).send({ reason: "Erreur" })).status, 403);
  assert.equal((await (await loginAs("membre")).get("/api/tour/factures")).status, 403);

  const pdf = await pdfOf(tour, `/api/tour/factures/${invoice.id}/pdf`);
  assert.equal(pdf.status, 200);
  assert.equal(pdf.body.subarray(0, 5).toString(), "%PDF-");

  assert.equal((await tour.post(`/api/tour/factures/${invoice.id}/annulation`).send({})).status, 400, "motif obligatoire");
  res = await tour.post(`/api/tour/factures/${invoice.id}/annulation`).send({ reason: "Montant erroné" });
  assert.deepEqual([res.body.status, res.body.cancelReason, res.body.number], ["annulee", "Montant erroné", invoice.number]);
  assert.match(res.body.creditNote.number, /^A-\d{4}-0002$/, "avoir numéroté à la suite");
  const credit = await pdfOf(tour, `/api/tour/factures/${invoice.id}/avoir/pdf`);
  assert.equal(credit.body.subarray(0, 5).toString(), "%PDF-");
  assert.equal((await pdfOf(tour, `/api/tour/factures/${res.body.id}/pdf`)).status, 200);
  assert.equal((await tour.get(`/api/tour/factures/${current.id}/avoir/pdf`)).status, 404, "pas d'avoir sans annulation");
  await assert.rejects(pool.query("DELETE FROM credit_notes"), /définitive/);
  res = await tour.post("/api/tour/factures").send({ quoteId: accepted.id, dueOn: "2099-01-31" });
  assert.equal(res.status, 201, "refacturable après annulation");
  assert.notEqual(res.body.number, invoice.number);
  assert.equal(res.body.dueOn, "2099-01-31");
  assert.equal((await tour.get("/api/tour/factures?statut=annulee")).body.invoices.length, 2);
});

test("paiements : recettes de la trésorerie, partiels admis, plafonnés au reste dû ; réservés à la trésorerie", async () => {
  const tour = await loginAs("elu_tour");
  const treasurer = await loginAs("elu_tresorerie");
  // Démo : le cachet du Marché de Noël encaissé paie sa facture
  const [demo] = (await tour.get("/api/tour/factures?statut=emise")).body.invoices.filter((i) => i.title.includes("Noël"));
  assert.deepEqual([demo.paid, demo.remaining, demo.overdue], [200, 0, false]);

  const carnaval = (await tour.get("/api/tour/devis?statut=accepte")).body.quotes.find((q) => q.title.startsWith("Carnaval"));
  const current = (await tour.get(`/api/tour/devis/${carnaval.id}`)).body.invoice;
  const invoice = current
    ? (await tour.get(`/api/tour/factures/${current.id}`)).body
    : (await tour.post("/api/tour/factures").send({ quoteId: carnaval.id })).body;
  const refs = (await treasurer.get("/api/tresorerie/referentiel")).body;
  const payment = { amount: 100, paidOn: "2026-12-01", paymentMethodId: refs.paymentMethods[0].id, reference: "Chèque 12" };

  assert.equal((await tour.post(`/api/tour/factures/${invoice.id}/paiements`).send(payment)).status, 403, "Com' Tour");
  let res = await treasurer.post(`/api/tour/factures/${invoice.id}/paiements`).send(payment);
  assert.equal(res.status, 201);
  assert.deepEqual([res.body.paid, res.body.remaining, res.body.payments.length], [100, invoice.total - 100, 1]);
  const entryId = res.body.payments[0].id;
  assert.equal(res.body.payments[0].fiscalYear, "2026-2027", "exercice du paiement, pour le lien vers la trésorerie");
  assert.equal(
    (await treasurer.post(`/api/tour/factures/${invoice.id}/paiements`).send({ ...payment, amount: invoice.total })).status,
    400,
    "dépasse le reste dû",
  );

  // Dans la trésorerie : recette réglée, catégorie Cachets, liée à la prestation et à la facture, non modifiable
  const entries = (await treasurer.get(`/api/tresorerie/ecritures?exercice=2026-2027`)).body.entries;
  const entry = entries.find((e) => e.id === entryId);
  assert.deepEqual(
    [entry.kind, entry.status, entry.amount, entry.category.label, entry.event.id, entry.invoice.number],
    ["recette", "reglee", 100, "Cachets de prestations", invoice.event.id, invoice.number],
  );
  assert.equal((await treasurer.delete(`/api/tresorerie/ecritures/${entryId}`)).status, 409);
  assert.equal((await treasurer.delete(`/api/tresorerie/ecritures/${entryId}/reglement`)).status, 409);
  assert.equal((await tour.post(`/api/tour/factures/${invoice.id}/annulation`).send({ reason: "Erreur" })).status, 409, "payée");

  res = await treasurer.post(`/api/tour/factures/${invoice.id}/paiements`).send({ ...payment, amount: invoice.total - 100 });
  assert.deepEqual([res.body.remaining, res.body.payments.length], [0, 2]);
  res = await treasurer.delete(`/api/tour/factures/${invoice.id}/paiements/${entryId}`);
  assert.deepEqual([res.body.paid, res.body.payments.length], [invoice.total - 100, 1]);
  assert.ok(!(await treasurer.get(`/api/tresorerie/ecritures?exercice=2026-2027`)).body.entries.some((e) => e.id === entryId));
});

test("une facture émise est définitive : ni suppression, ni modification de son contenu", async () => {
  const { rows } = await pool.query("SELECT id FROM invoices LIMIT 1");
  await assert.rejects(pool.query("DELETE FROM invoices WHERE id = $1", [rows[0].id]), /définitive/);
  await assert.rejects(pool.query("UPDATE invoices SET number = 'X' WHERE id = $1", [rows[0].id]), /définitive/);
  await assert.rejects(pool.query("DELETE FROM invoice_lines WHERE invoice_id = $1", [rows[0].id]), /définitive/);
});

test("suivi financier d'une prestation : devis, facture en cours et solde, pour le Tour et la Trésorerie", async () => {
  const tour = await loginAs("elu_tour");
  const noel = (await pool.query("SELECT id FROM events WHERE title = 'Marché de Noël'")).rows[0];
  const { finances } = (await tour.get(`/api/events/${noel.id}/finances`)).body;
  assert.equal(finances.quote.statusLabel, "Accepté");
  assert.deepEqual([finances.invoice.status, finances.invoice.remaining], ["emise", 0], "la facture en cours, pas l'annulée");
  assert.equal(finances.recettes.reglee, 200);
  assert.equal(finances.fiscalYear, "2026-2027");

  const repetition = (await pool.query("SELECT id FROM events WHERE kind = 'repetition' LIMIT 1")).rows[0];
  assert.equal((await tour.get(`/api/events/${repetition.id}/finances`)).status, 400);
  assert.equal((await (await loginAs("membre")).get(`/api/events/${noel.id}/finances`)).status, 403);

  // Côté trésorerie, chaque prestation a aussi son devis et sa facture
  const { prestations } = (await (await loginAs("elu_tresorerie")).get("/api/tresorerie/prestations?exercice=2026-2027")).body;
  assert.equal(prestations.find((p) => p.id === noel.id).invoice.number, finances.invoice.number);
});

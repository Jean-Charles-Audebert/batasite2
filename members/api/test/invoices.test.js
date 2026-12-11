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
  assert.equal(demo.invoices.length, 1, "facture de démo");
  assert.match(demo.invoices[0].number, /^F-\d{4}-0001$/);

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
  res = await tour.post("/api/tour/factures").send({ quoteId: accepted.id, dueOn: "2099-01-31" });
  assert.equal(res.status, 201, "refacturable après annulation");
  assert.notEqual(res.body.number, invoice.number);
  assert.equal(res.body.dueOn, "2099-01-31");
  assert.equal((await tour.get("/api/tour/factures?statut=annulee")).body.invoices.length, 1);
});

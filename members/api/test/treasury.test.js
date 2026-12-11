/**
 * Tests de la trésorerie : exercice comptable, catégories et modes de paiement, droits.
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
const { fiscalYearOf, boundsOf } = require("../src/treasury/fiscalYear");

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

test("l'exercice comptable va du 1er octobre au 30 septembre", () => {
  assert.equal(fiscalYearOf("2026-10-01"), "2026-2027");
  assert.equal(fiscalYearOf("2026-09-30"), "2025-2026");
  assert.equal(fiscalYearOf("2027-01-15"), "2026-2027");
  assert.deepEqual(boundsOf("2026-2027"), { start: "2026-10-01", end: "2027-09-30" });
});

test("le bureau consulte le référentiel ; seule la Trésorerie le modifie ; un membre n'y a pas accès", async () => {
  assert.equal((await (await loginAs("membre")).get("/api/tresorerie/referentiel")).status, 403);
  const bureau = await loginAs("bureau");
  const ref = (await bureau.get("/api/tresorerie/referentiel")).body;
  assert.ok(ref.categories.some((c) => c.label === "Cotisations"));
  assert.ok(ref.paymentMethods.some((m) => m.label === "Chèque"));
  assert.match(ref.fiscalYear.current, /^\d{4}-\d{4}$/);
  assert.equal((await bureau.post("/api/tresorerie/categories").send({ label: "Divers", kind: "depense" })).status, 403);

  const tresorerie = await loginAs("elu_tresorerie");
  const costume = ref.commissions.find((c) => c.key === "costume");
  let res = await tresorerie.post("/api/tresorerie/categories").send({ label: "Retouches", kind: "depense", commissionId: costume.id });
  assert.equal(res.status, 201);
  const created = res.body.categories.find((c) => c.label === "Retouches");
  assert.equal(created.commissionId, costume.id);
  res = await tresorerie.post("/api/tresorerie/categories").send({ label: "retouches", kind: "depense", commissionId: costume.id });
  assert.equal(res.status, 409);
  res = await tresorerie.patch(`/api/tresorerie/categories/${created.id}`).send({ archived: true });
  assert.equal(res.body.categories.find((c) => c.id === created.id).archived, true);

  res = await tresorerie.post("/api/tresorerie/modes").send({ label: "Chèque vacances" });
  assert.equal(res.status, 201);
  assert.equal((await tresorerie.post("/api/tresorerie/modes").send({ label: "Chèque vacances" })).status, 409);
});

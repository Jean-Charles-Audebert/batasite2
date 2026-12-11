/**
 * Tests du journal des modifications : réservé à l'admin du site, filtres et pages.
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

test("journal : l'admin du site le lit, filtré et par pages ; les autres non", async () => {
  for (const persona of ["membre", "bureau", "elu_tresorerie"]) {
    assert.equal((await (await loginAs(persona)).get("/api/admin/journal")).status, 403, persona);
  }
  const admin = await loginAs("admin_site");
  const { body } = await admin.get("/api/admin/journal");
  assert.ok(body.entries.length >= 20 && body.domains.includes("invoice"), "historique de démo");
  const cancel = body.entries.find((e) => e.action === "invoice.cancel");
  assert.match(cancel.target.label, /^F-\d{4}-0001 · /);
  assert.match(cancel.details.creditNote, /^A-/);
  assert.ok(
    body.entries.every((e, i) => i === 0 || e.id < body.entries[i - 1].id),
    "du plus récent au plus ancien",
  );

  const invoices = (await admin.get("/api/admin/journal?domaine=invoice")).body.entries;
  assert.ok(invoices.length && invoices.every((e) => e.action.startsWith("invoice.")));
  const actor = cancel.actor.id;
  const byActor = (await admin.get(`/api/admin/journal?membre=${actor}`)).body.entries;
  assert.ok(byActor.every((e) => e.actor.id === actor));
  const older = (await admin.get(`/api/admin/journal?avant=${body.entries[2].id}`)).body.entries;
  assert.equal(older[0].id, body.entries[3].id, "page suivante");
  assert.equal((await admin.get("/api/admin/journal?domaine=x;drop")).status, 400);

  // Une modification faite maintenant apparaît en tête, avec sa cible nommée
  const me = (await admin.get("/api/auth/me")).body.member;
  await admin.patch(`/api/admin/members/${me.id}`).send({ nickname: "Admin démo" });
  const [last] = (await admin.get("/api/admin/journal")).body.entries;
  assert.deepEqual([last.action, last.actor.id, last.target.label], ["member.update", me.id, "Admin démo"]);
});

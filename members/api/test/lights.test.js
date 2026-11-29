/**
 * Tests du matériel lumière : droits, prêt, retour, kit selon le pupitre, hors service, historique.
 */
process.env.NODE_ENV = "test";
process.env.DEMO_MODE = "true";
process.env.DEMO_CODE = process.env.DEMO_CODE || "code-de-test";
process.env.JWT_ACCESS_SECRET = process.env.JWT_ACCESS_SECRET || "test-acces-secret";
process.env.JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || "test-refresh-secret";
if (process.env.TEST_DB_NAME) process.env.DB_NAME = process.env.TEST_DB_NAME;
process.env.DATA_DIR = require("path").join(__dirname, "fixtures-absent");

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
const idOf = async (persona) =>
  (await pool.query("SELECT id FROM users WHERE demo_persona = $1", [persona])).rows[0].id;
const inStock = async (type) =>
  (
    await pool.query(
      `SELECT e.id FROM light_equipment e WHERE e.type = $1 AND NOT e.out_of_service
         AND NOT EXISTS (SELECT 1 FROM light_loans l WHERE l.equipment_id = e.id AND l.end_date IS NULL)
       ORDER BY e.id LIMIT 1`,
      [type]
    )
  ).rows[0].id;

test("le matériel est réservé aux responsables ; un membre voit seulement ses prêts", async () => {
  const membre = await loginAs("membre");
  assert.equal((await membre.get("/api/lights")).status, 403);
  assert.equal((await membre.get(`/api/lights/member/${await idOf("membre")}`)).status, 200);
  assert.equal((await membre.get(`/api/lights/member/${await idOf("meneur")}`)).status, 403);

  const meneur = await loginAs("meneur");
  const res = await meneur.get("/api/lights");
  assert.equal(res.status, 200);
  assert.ok(["en_stock", "prete", "hs"].every((s) => res.body.equipment.some((e) => e.status === s)));
  assert.equal((await meneur.post("/api/lights/lend").send({ equipmentIds: [1], userId: 1 })).status, 403);
});

test("prêter, refuser un double prêt, récupérer : historique conservé", async () => {
  const agent = await loginAs("suppleant_instru");
  const id = await inStock("batterie");
  const userId = await idOf("membre");

  const lent = await agent.post("/api/lights/lend").send({ equipmentIds: [id], userId });
  assert.equal(lent.status, 200);
  assert.equal(lent.body.equipment[0].status, "prete");

  const twice = await agent.post("/api/lights/lend").send({ equipmentIds: [id], userId: await idOf("meneur") });
  assert.equal(twice.status, 409);

  const back = await agent.post(`/api/lights/${id}/return`);
  assert.equal(back.body.equipment.status, "en_stock");
  assert.equal(back.body.equipment.history.length >= 1, true);
  assert.equal((await agent.post(`/api/lights/${id}/return`)).status, 409);
});

test("kit selon le pupitre : 2 pièces pour une basse, 4 pour les autres", async () => {
  const agent = await loginAs("elu_instru");
  const instrumentOf = async (pupitre) =>
    (await pool.query("SELECT id FROM instruments WHERE pupitre = $1 ORDER BY id LIMIT 1", [pupitre])).rows[0].id;

  const bass = await agent.post("/api/lights/lend-kit").send({ instrumentId: await instrumentOf("basse1"), userId: await idOf("membre") });
  assert.equal(bass.status, 200);
  assert.deepEqual(bass.body.equipment.map((e) => e.type).sort(), ["batterie", "cable_batterie_module"]);

  const caixa = await agent.post("/api/lights/lend-kit").send({ instrumentId: await instrumentOf("caixa"), userId: await idOf("membre") });
  assert.deepEqual(
    caixa.body.equipment.map((e) => e.type).sort(),
    ["batterie", "cable_batterie_module", "cable_module_led", "module_commande"]
  );
  assert.ok(caixa.body.equipment.every((e) => e.loan.instrument));

  // Le membre voit ses prêts
  const membre = await loginAs("membre");
  const mine = (await membre.get(`/api/lights/member/${await idOf("membre")}`)).body.equipment;
  assert.ok(mine.length >= 6);
});

test("hors service : impossible tant qu'il est prêté, puis plus prêtable", async () => {
  const agent = await loginAs("suppleant_instru");
  const id = await inStock("cable_module_led");
  await agent.post("/api/lights/lend").send({ equipmentIds: [id], userId: await idOf("bureau") });
  assert.equal((await agent.patch(`/api/lights/${id}`).send({ outOfService: true })).status, 409);
  await agent.post(`/api/lights/${id}/return`);
  const hs = await agent.patch(`/api/lights/${id}`).send({ outOfService: true });
  assert.equal(hs.body.equipment.status, "hs");
  assert.equal((await agent.post("/api/lights/lend").send({ equipmentIds: [id], userId: await idOf("bureau") })).status, 409);
});

test("création : code unique, type contrôlé ; journal", async () => {
  const agent = await loginAs("suppleant_instru");
  const created = await agent.post("/api/lights").send({ code: "bat-99", type: "batterie" });
  assert.equal(created.status, 201);
  assert.equal(created.body.equipment.code, "BAT-99");
  assert.equal((await agent.post("/api/lights").send({ code: "BAT-99", type: "batterie" })).status, 409);
  assert.equal((await agent.post("/api/lights").send({ code: "X-1", type: "projecteur" })).status, 400);
  const { rows } = await pool.query("SELECT action FROM audit_log WHERE target_type = 'light' AND target_id = $1", [
    created.body.equipment.id,
  ]);
  assert.deepEqual(rows.map((r) => r.action), ["light.create"]);
});

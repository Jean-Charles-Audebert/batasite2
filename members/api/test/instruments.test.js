/**
 * Tests des instruments : droits (consulter / gérer), attributions, instrument principal,
 * historique et journal des modifications.
 */
process.env.NODE_ENV = "test";
process.env.DEMO_MODE = "true";
process.env.DEMO_CODE = process.env.DEMO_CODE || "code-de-test";
process.env.JWT_ACCESS_SECRET = process.env.JWT_ACCESS_SECRET || "test-acces-secret";
process.env.JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || "test-refresh-secret";
if (process.env.TEST_DB_NAME) process.env.DB_NAME = process.env.TEST_DB_NAME;
process.env.DATA_DIR = require("path").join(__dirname, "fixtures-absent"); // parc fictif, jamais le vrai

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

const memberId = async (persona) =>
  (await pool.query("SELECT id FROM users WHERE demo_persona = $1", [persona])).rows[0].id;

const freeInstrument = async (pupitre = null) =>
  (
    await pool.query(
      `SELECT i.id FROM instruments i
        WHERE ($1::text IS NULL OR i.pupitre = $1) AND NOT i.out_of_service
          AND NOT EXISTS (SELECT 1 FROM instrument_assignments a WHERE a.instrument_id = i.id AND a.end_date IS NULL)
        ORDER BY i.id LIMIT 1`,
      [pupitre]
    )
  ).rows[0].id;

test("un simple membre ne peut pas consulter le parc", async () => {
  const agent = await loginAs("membre");
  assert.equal((await agent.get("/api/instruments")).status, 403);
});

for (const persona of ["meneur", "bureau", "suppleant_instru", "admin_site"]) {
  test(`${persona} consulte le parc avec statuts et détenteurs`, async () => {
    const agent = await loginAs(persona);
    const res = await agent.get("/api/instruments");
    assert.equal(res.status, 200);
    assert.ok(res.body.instruments.some((i) => i.status === "dispo"));
    assert.ok(res.body.instruments.some((i) => i.status === "attribue" && i.assignment.holder.displayName));
  });
}

for (const persona of ["meneur", "bureau", "elu_tresorerie"]) {
  test(`${persona} ne peut pas modifier les attributions`, async () => {
    const agent = await loginAs(persona);
    const id = await freeInstrument("caixa");
    const res = await agent.post(`/api/instruments/${id}/assign`).send({ userId: await memberId("membre") });
    assert.equal(res.status, 403);
  });
}

test("attribuer, refuser un doublon, remplacer, libérer : historique conservé", async () => {
  const agent = await loginAs("suppleant_instru");
  const id = await freeInstrument("dobra");
  const a = await memberId("membre");
  const b = await memberId("meneur");

  const assigned = await agent.post(`/api/instruments/${id}/assign`).send({ userId: a, isPrimary: false });
  assert.equal(assigned.status, 200);
  assert.equal(assigned.body.instrument.status, "attribue");

  const dup = await agent.post(`/api/instruments/${id}/assign`).send({ userId: b, isPrimary: false });
  assert.equal(dup.status, 409, "déjà attribué sans confirmation");

  const replaced = await agent
    .post(`/api/instruments/${id}/assign`)
    .send({ userId: b, isPrimary: false, replace: true });
  assert.equal(replaced.status, 200);
  assert.equal(replaced.body.instrument.assignment.holder.id, b);

  const released = await agent.post(`/api/instruments/${id}/release`);
  assert.equal(released.body.instrument.status, "dispo");
  assert.equal(released.body.instrument.history.length, 2, "les deux attributions restent dans l'historique");
  assert.ok(released.body.instrument.history.every((h) => h.endDate));

  assert.equal((await agent.post(`/api/instruments/${id}/release`)).status, 409);
});

test("un seul instrument principal : le nouveau principal rend l'ancien secondaire", async () => {
  const agent = await loginAs("elu_instru");
  const userId = await memberId("membre");
  const { rows: before } = await pool.query(
    "SELECT instrument_id FROM instrument_assignments WHERE user_id = $1 AND end_date IS NULL AND is_primary",
    [userId]
  );
  const oldPrimary = before[0].instrument_id;
  const id = await freeInstrument("repinique");
  const res = await agent.post(`/api/instruments/${id}/assign`).send({ userId, isPrimary: true });
  assert.equal(res.status, 200);

  const { rows } = await pool.query(
    "SELECT instrument_id, is_primary FROM instrument_assignments WHERE user_id = $1 AND end_date IS NULL",
    [userId]
  );
  assert.equal(rows.filter((r) => r.is_primary).length, 1);
  assert.equal(rows.find((r) => r.is_primary).instrument_id, id);

  // Le pupitre du membre suit son instrument principal
  const profile = (await agent.get(`/api/members/${userId}`)).body.profile;
  assert.equal(profile.pupitre, "repinique");

  // Rétablir l'ancien principal
  assert.ok(rows.some((r) => r.instrument_id === oldPrimary && !r.is_primary), "l'ancien reste attribué, en secondaire");
  const back = await agent.post(`/api/instruments/${oldPrimary}/primary`);
  assert.equal(back.status, 200);
  assert.equal((await agent.get(`/api/members/${userId}`)).body.profile.pupitre, "caixa");
});

test("création, code unique, modification, retrait du parc", async () => {
  const agent = await loginAs("suppleant_instru");
  const created = await agent
    .post("/api/instruments")
    .send({ code: "cc-99", pupitre: "caixa", hasLight: true, weightKg: 3.1 });
  assert.equal(created.status, 201);
  assert.equal(created.body.instrument.code, "CC-99");

  const dup = await agent.post("/api/instruments").send({ code: "CC-99", pupitre: "caixa" });
  assert.equal(dup.status, 409);

  const id = created.body.instrument.id;
  const upd = await agent.patch(`/api/instruments/${id}`).send({ observation: "Peau neuve", hasSticker: true });
  assert.equal(upd.body.instrument.observation, "Peau neuve");

  await agent.post(`/api/instruments/${id}/assign`).send({ userId: await memberId("bureau"), isPrimary: false });
  const blocked = await agent.patch(`/api/instruments/${id}`).send({ outOfService: true });
  assert.equal(blocked.status, 409, "on ne retire pas du parc un instrument attribué");
  await agent.post(`/api/instruments/${id}/release`);
  const retired = await agent.patch(`/api/instruments/${id}`).send({ outOfService: true });
  assert.equal(retired.body.instrument.outOfService, true);
  const assignRetired = await agent
    .post(`/api/instruments/${id}/assign`)
    .send({ userId: await memberId("bureau") });
  assert.equal(assignRetired.status, 409);
});

test("validation : pupitre et code invalides refusés", async () => {
  const agent = await loginAs("suppleant_instru");
  assert.equal((await agent.post("/api/instruments").send({ code: "X 1", pupitre: "caixa" })).status, 400);
  assert.equal((await agent.post("/api/instruments").send({ code: "X-1", pupitre: "tuba" })).status, 400);
});

test("chaque modification est inscrite au journal avec son auteur", async () => {
  // Un meneur à qui l'on donne le rôle secret : il peut tout faire, et c'est tracé
  const actor = await memberId("meneur");
  await pool.query(
    "INSERT INTO user_roles (user_id, role_id) VALUES ($1, (SELECT id FROM roles WHERE key = 'super_admin')) ON CONFLICT DO NOTHING",
    [actor]
  );
  const agent = await loginAs("meneur");
  const id = await freeInstrument();
  await agent.post(`/api/instruments/${id}/assign`).send({ userId: await memberId("membre"), isPrimary: false });
  await agent.post(`/api/instruments/${id}/release`);
  const { rows } = await pool.query(
    "SELECT action FROM audit_log WHERE target_type = 'instrument' AND target_id = $1 AND actor_id = $2 ORDER BY id",
    [id, actor]
  );
  // Les actions du titulaire du rôle secret sont tracées comme celles de tout le monde
  assert.deepEqual(rows.map((r) => r.action), ["instrument.assign", "instrument.release"]);
});

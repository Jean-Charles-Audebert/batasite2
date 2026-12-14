/**
 * Tests du journal d'activité : connexions (réussies ou non), parcours, erreurs ; lecture réservée à l'admin du site.
 */
process.env.NODE_ENV = "test";
process.env.DEMO_MODE = "true";
process.env.DEMO_CODE = process.env.DEMO_CODE || "code-de-test";
process.env.JWT_ACCESS_SECRET = process.env.JWT_ACCESS_SECRET || "test-acces-secret";
process.env.JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || "test-refresh-secret";
if (process.env.TEST_DB_NAME) process.env.DB_NAME = process.env.TEST_DB_NAME;

const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const argon2 = require("argon2");
const request = require("supertest");
const { config } = require("../src/config");
const { pool } = require("../src/db/pool");
const { seedDemo } = require("../src/demo/seed");
const { createApp } = require("../src/app");
const { purgeActivity } = require("../src/activity/retention");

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

const personaId = async (persona) => (await pool.query("SELECT id FROM users WHERE demo_persona = $1", [persona])).rows[0].id;
const view = async (agent, vue, extra = "") => (await agent.get(`/api/admin/activite?vue=${vue}${extra}`)).body.entries;

test("journal d'activité : l'admin du site le lit ; les autres non ; la démo a de quoi montrer", async () => {
  for (const persona of ["membre", "bureau", "elu_tour"]) {
    assert.equal((await (await loginAs(persona)).get("/api/admin/activite?vue=connexions")).status, 403, persona);
  }
  const admin = await loginAs("admin_site");
  assert.equal((await admin.get("/api/admin/activite?vue=autre")).status, 400);
  const logins = await view(admin, "connexions");
  assert.ok(
    logins.some((e) => e.kind === "echec" && !e.member),
    "échec sur une adresse inconnue",
  );
  assert.ok(
    logins.every((e, i) => i === 0 || e.id < logins[i - 1].id),
    "du plus récent au plus ancien",
  );
  assert.ok((await view(admin, "parcours")).length >= 10);
  const errors = await view(admin, "erreurs");
  assert.deepEqual([...new Set(errors.map((e) => e.detail.source))].sort(), ["api", "web"]);
});

test("connexions : réussie, mot de passe incorrect, adresse inconnue, profil de démo", async () => {
  const id = await personaId("membre");
  const { rows } = await pool.query("UPDATE users SET password_hash = $1 WHERE id = $2 RETURNING email", [
    await argon2.hash("mot-de-passe-de-test"),
    id,
  ]);
  const ua =
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1";
  const login = (email, password) => request(app).post("/api/auth/login").set("User-Agent", ua).send({ email, password });
  assert.equal((await login(rows[0].email, "faux")).status, 401);
  assert.equal((await login("personne@exemple.fr", "faux")).status, 401);
  assert.equal((await login(rows[0].email, "mot-de-passe-de-test")).status, 200);

  const admin = await loginAs("admin_site");
  const [ok, wrong] = await view(admin, "connexions", `&membre=${id}`);
  assert.deepEqual([ok.kind, ok.detail.via, ok.detail.device], ["connexion", "mot de passe", "iPhone/iPad · Safari"]);
  assert.deepEqual([wrong.kind, wrong.detail.reason, wrong.member.id], ["echec", "mot de passe incorrect", id]);
  const unknown = (await view(admin, "connexions")).find((e) => e.kind === "echec" && e.detail.device === "iPhone/iPad · Safari");
  assert.deepEqual(
    [unknown.member, unknown.detail.reason, JSON.stringify(unknown).includes("personne@")],
    [null, "adresse inconnue", false],
  );
  assert.equal((await view(admin, "connexions"))[0].detail.via, "démo", "la connexion de l'admin elle-même");
});

test("parcours et erreurs du navigateur ; le parcours du super admin n'est pas noté", async () => {
  const membre = await loginAs("membre");
  assert.equal((await membre.post("/api/activite/page").send({ path: "/agenda/12" })).status, 204);
  assert.equal((await membre.post("/api/activite/page").send({ path: "agenda" })).status, 400);
  assert.equal((await request(app).post("/api/activite/page").send({ path: "/" })).status, 401);
  const error = { path: "/instruments", message: "x is undefined", stack: "at Instruments (Page.jsx:3)" };
  assert.equal((await membre.post("/api/activite/erreur").send(error)).status, 204);

  const bureau = await personaId("bureau");
  await pool.query("INSERT INTO user_roles (user_id, role_id) VALUES ($1, (SELECT id FROM roles WHERE key = 'super_admin'))", [
    bureau,
  ]);
  assert.equal((await (await loginAs("bureau")).post("/api/activite/page").send({ path: "/gestion/journal" })).status, 204);

  const admin = await loginAs("admin_site");
  const [page] = await view(admin, "parcours");
  assert.deepEqual([page.path, page.member.id], ["/agenda/12", await personaId("membre")]);
  assert.equal((await view(admin, "parcours", `&membre=${bureau}`)).length, 0);
  const [web] = await view(admin, "erreurs");
  assert.deepEqual([web.detail.source, web.detail.message, web.path], ["web", "x is undefined", "/instruments"]);
});

test("le journal d'activité s'efface après le délai de conservation", async () => {
  await pool.query("UPDATE activity_log SET created_at = now() - make_interval(days => $1 + 1) WHERE kind = 'page'", [
    config.activityRetentionDays,
  ]);
  assert.ok((await purgeActivity()) >= 10);
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM activity_log WHERE kind = 'page'")).rows[0].n, 0);
});

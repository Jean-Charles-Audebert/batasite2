/**
 * Tests de l'authentification et des droits (base de test dédiée, données de démo).
 * Lancement : npm test (variables TEST_DB_* ou celles de .env.local, base distincte conseillée).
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

// Connexion démo : renvoie un agent qui garde les cookies
const loginAs = async (persona) => {
  const agent = request.agent(app);
  const res = await agent.post("/api/demo/login").send({ code: config.demo.code, persona });
  assert.equal(res.status, 200, `connexion ${persona}`);
  return agent;
};

test("sans session, /me répond 401", async () => {
  const res = await request(app).get("/api/auth/me");
  assert.equal(res.status, 401);
});

test("un mauvais code de démo est refusé", async () => {
  const res = await request(app).post("/api/demo/login").send({ code: "mauvais", persona: "membre" });
  assert.equal(res.status, 401);
});

test("un profil inconnu est refusé", async () => {
  const res = await request(app).post("/api/demo/login").send({ code: config.demo.code, persona: "pirate" });
  assert.equal(res.status, 400);
});

test("les cookies de session sont HttpOnly et SameSite=Strict", async () => {
  const res = await request(app).post("/api/demo/login").send({ code: config.demo.code, persona: "membre" });
  const cookies = res.headers["set-cookie"].join(" | ");
  assert.match(cookies, /members_at=.*HttpOnly.*SameSite=Strict/);
  assert.match(cookies, /members_rt=.*Path=\/api\/auth.*HttpOnly/);
});

const EXPECTED = {
  membre: [],
  meneur: [
    "costumes.read", "events.manage", "instruments.read", "members.read_private", "tour.read", "treasury.read",
  ],
  suppleant_instru: [
    "costumes.read", "events.manage", "instruments.manage", "instruments.read", "members.manage", "members.read_private",
    "repairs.notify", "roles.manage", "seasons.manage", "tour.read", "treasury.read",
  ],
  elu_instru: [
    "costumes.read", "events.manage", "instruments.manage", "instruments.read", "members.manage", "members.read_private",
    "repairs.notify", "roles.manage", "seasons.manage", "tour.read", "treasury.read",
  ],
  elu_tresorerie: [
    "costumes.read", "dues.manage", "events.manage", "instruments.read", "members.manage", "members.read_private",
    "roles.manage", "seasons.manage", "tour.read", "treasury.manage", "treasury.read",
  ],
  elu_costume: [
    "costumes.manage", "costumes.read", "events.manage", "instruments.read", "members.manage", "members.read_private",
    "roles.manage", "seasons.manage", "tour.read", "treasury.read",
  ],
  bureau: [
    "costumes.read", "events.manage", "instruments.read", "members.manage", "members.read_private", "roles.manage",
    "seasons.manage", "tour.read", "treasury.read",
  ],
  admin_site: [
    "audit.read", "costumes.manage", "costumes.read", "dues.manage", "events.manage", "instruments.manage",
    "instruments.read", "members.delete", "members.manage", "members.read_private", "roles.manage", "seasons.manage",
    "tour.manage", "tour.read", "treasury.manage", "treasury.read",
  ],
  elu_tour: [
    "costumes.read", "events.manage", "instruments.read", "members.manage", "members.read_private", "roles.manage",
    "seasons.manage", "tour.manage", "tour.read", "treasury.read",
  ],
};

for (const [persona, permissions] of Object.entries(EXPECTED)) {
  test(`droits du profil ${persona}`, async () => {
    const agent = await loginAs(persona);
    const res = await agent.get("/api/auth/me");
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.member.permissions, permissions);
    assert.equal(res.body.member.tokenVersion, undefined, "token_version ne doit pas fuiter");
  });
}

test("au bureau, seule la Com' Instru modifie les instruments", async () => {
  const bureau = await (await loginAs("bureau")).get("/api/auth/me");
  assert.ok(!bureau.body.member.permissions.includes("instruments.manage"));
  const suppleant = await (await loginAs("suppleant_instru")).get("/api/auth/me");
  assert.ok(suppleant.body.member.permissions.includes("instruments.manage"));
});

test("un membre archivé perd immédiatement l'accès", async () => {
  const agent = await loginAs("membre");
  await pool.query("UPDATE users SET status = 'ancien' WHERE demo_persona = 'membre'");
  try {
    const res = await agent.get("/api/auth/me");
    assert.equal(res.status, 401);
  } finally {
    await pool.query("UPDATE users SET status = 'actif' WHERE demo_persona = 'membre'");
  }
});

test("incrémenter token_version révoque les sessions (accès et refresh)", async () => {
  const agent = await loginAs("meneur");
  await pool.query("UPDATE users SET token_version = token_version + 1 WHERE demo_persona = 'meneur'");
  assert.equal((await agent.get("/api/auth/me")).status, 401);
  assert.equal((await agent.post("/api/auth/refresh")).status, 401);
});

test("le refresh renouvelle la session", async () => {
  const agent = await loginAs("bureau");
  const res = await agent.post("/api/auth/refresh");
  assert.equal(res.status, 200);
  assert.equal(res.body.member.displayName, "Président");
});

test("la déconnexion efface les cookies", async () => {
  const agent = await loginAs("membre");
  await agent.post("/api/auth/logout");
  assert.equal((await agent.get("/api/auth/me")).status, 401);
});

test("le membre supprimé est anonymisé (prénom et nom conservés)", async () => {
  const { rows } = await pool.query(
    "SELECT first_name, last_name, email, phone, address, birth_date FROM users WHERE status = 'supprime'"
  );
  assert.equal(rows.length, 1);
  assert.ok(rows[0].first_name && rows[0].last_name);
  assert.equal(rows[0].email, null);
  assert.equal(rows[0].phone, null);
  assert.equal(rows[0].address, null);
  assert.equal(rows[0].birth_date, null);
});

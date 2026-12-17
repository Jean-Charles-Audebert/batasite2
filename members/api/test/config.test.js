/**
 * Configuration de l'organisation (marque blanche) et démo publique : identité servie au navigateur,
 * accès aux profils sans code, envoi de fichiers désactivé.
 */
process.env.NODE_ENV = "test";
process.env.ORG_PRESET = "batucada-exemplo"; // organisation générique (setup.js choisit Batala pour les autres tests)
process.env.DEMO_MODE = "true";
process.env.DEMO_PUBLIC = "true";
delete process.env.DEMO_CODE;
delete process.env.JWT_ACCESS_SECRET;
delete process.env.JWT_REFRESH_SECRET;
if (process.env.TEST_DB_NAME) process.env.DB_NAME = process.env.TEST_DB_NAME;

const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");
const { config, validateConfig } = require("../src/config");
const { pool } = require("../src/db/pool");
const { seedDemo } = require("../src/demo/seed");
const { createApp } = require("../src/app");

let app;
before(async () => {
  validateConfig(); // secrets éphémères générés pour la démo publique
  await seedDemo({ log: () => {} });
  app = createApp();
});
after(async () => {
  await pool.end();
});

test("démo publique : secrets générés, aucun code exigé", () => {
  assert.equal(config.demo.public, true);
  assert.ok(config.auth.accessSecret.length >= 8);
  assert.notEqual(config.auth.accessSecret, config.auth.refreshSecret);
});

test("GET /api/config : identité et options publiques, sans secret", async () => {
  const res = await request(app).get("/api/config");
  assert.equal(res.status, 200);
  const { organisation, demo } = res.body;
  assert.equal(organisation.name, "Batucada Exemplo");
  assert.ok(organisation.sections.some((s) => s.key === "tamborim"));
  assert.equal(organisation.lights.enabled, true);
  assert.ok(!organisation.lights.sections.includes("tamborim"));
  assert.deepEqual(demo, { enabled: true, public: true });
  assert.doesNotMatch(JSON.stringify(res.body), /secret|password|batala|brands/i);
});

test("logo généré aux couleurs de l'organisation (aucun fichier de logo)", async () => {
  const res = await request(app).get("/api/brand/logo");
  assert.equal(res.status, 200);
  assert.match(res.headers["content-type"], /image\/svg\+xml/);
  assert.match(res.body.toString(), /#0f766e/);
});

test("connexion à un profil sans code ; envoi de photo refusé", async () => {
  const agent = request.agent(app);
  const login = await agent.post("/api/demo/login").send({ persona: "membre" });
  assert.equal(login.status, 200);
  const upload = await agent.put("/api/members/me/avatar").attach("avatar", Buffer.from("x"), "a.png");
  assert.equal(upload.status, 403);
});

test("aucun justificatif ni photo de costume envoyé dans la démo publique", async () => {
  const tresorerie = request.agent(app);
  await tresorerie.post("/api/demo/login").send({ persona: "elu_tresorerie" });
  const { rows: entries } = await pool.query("SELECT id FROM treasury_entries ORDER BY id LIMIT 1");
  const doc = await tresorerie
    .post(`/api/tresorerie/ecritures/${entries[0].id}/justificatifs`)
    .attach("fichier", Buffer.from("%PDF-1.4"), { filename: "a.pdf", contentType: "application/pdf" });
  assert.equal(doc.status, 403);

  const costume = request.agent(app);
  await costume.post("/api/demo/login").send({ persona: "elu_costume" });
  const { rows: collections } = await pool.query("SELECT id FROM costume_collections ORDER BY id LIMIT 1");
  const photo = await costume.put(`/api/costumes/${collections[0].id}/photo`).attach("photo", Buffer.from("x"), "a.png");
  assert.equal(photo.status, 403);
});

test("signalement « lumières » refusé sur un pupitre sans lumières", async () => {
  const agent = request.agent(app);
  await agent.post("/api/demo/login").send({ persona: "elu_instru" });
  const { rows } = await pool.query("SELECT id FROM instruments WHERE pupitre = 'agogo' ORDER BY id LIMIT 1");
  const res = await agent.post("/api/repairs").send({ instrumentId: rows[0].id, type: "lumieres" });
  assert.equal(res.status, 400);
});

test("préréglage Batala : pupitres, logo fourni et module lumière", () => {
  const { PRESETS } = require("../src/config/organisation");
  const batala = PRESETS.batala;
  assert.deepEqual(
    batala.sections.map((s) => s.key),
    ["basse1", "basse2", "dobra", "caixa", "repinique"]
  );
  assert.ok(require("fs").existsSync(batala.logo));
  assert.deepEqual(batala.lights.kits.basse1, ["batterie", "cable_batterie_module"]);
  for (const persona of Object.values(batala.demo.personaSections)) {
    assert.ok(batala.sections.some((s) => s.key === persona), persona);
  }
});

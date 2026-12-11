/**
 * Tests des statistiques de présence : par membre (lui-même et les responsables) et pour la saison.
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

const meOf = async (agent) => (await agent.get("/api/auth/me")).body.member.id;

test("présences d'un membre : visibles par lui-même et les responsables, pas par les autres membres", async () => {
  const membre = await loginAs("membre");
  const meneur = await loginAs("meneur");
  const membreId = await meOf(membre);
  const meneurId = await meOf(meneur);

  const own = await membre.get(`/api/events/stats/membres/${membreId}`);
  assert.equal(own.status, 200);
  assert.equal(own.body.season, "2026-2027");
  assert.ok(own.body.categories.some((c) => c.label === "Répétition du lundi"));
  for (const c of own.body.categories) assert.equal(c.present + c.absent + c.unanswered, c.held);

  assert.equal((await meneur.get(`/api/events/stats/membres/${membreId}`)).status, 200);
  assert.equal((await membre.get(`/api/events/stats/membres/${meneurId}`)).status, 403);
});

test("une présence corrigée compte dans les statistiques ; les événements à venir non", async () => {
  const membre = await loginAs("membre");
  const meneur = await loginAs("meneur");
  const membreId = await meOf(membre);
  const lundis = async () => (await membre.get(`/api/events/stats/membres/${membreId}`)).body.categories.find((c) => c.label === "Répétition du lundi");
  const before = await lundis();

  const past = (await meneur.get("/api/events?passes=1")).body.events.filter((e) => e.series?.title === "Répétition du lundi" && e.status === "confirme");
  const [target] = past;
  await meneur.put(`/api/events/${target.id}/reponses/${membreId}`).send({ answer: null });
  const cleared = await lundis();
  await meneur.put(`/api/events/${target.id}/reponses/${membreId}`).send({ answer: "present", pupitre: "caixa" });
  const after = await lundis();
  assert.equal(after.held, before.held);
  assert.equal(after.present, cleared.present + 1);
  assert.equal(after.unanswered, cleared.unanswered - 1);
});

test("récap de la saison : catégories, moyenne de présents, moyenne par pupitre", async () => {
  const membre = await loginAs("membre");
  const { body } = await membre.get("/api/events/stats");
  assert.equal(body.season, "2026-2027");
  const lundi = body.categories.find((c) => c.label === "Répétition du lundi");
  assert.ok(lundi.held > 0 && lundi.averagePresent > 0);
  assert.ok(lundi.cancelled >= 1, "la répétition annulée de la démo");
  assert.ok(!body.categories.some((c) => !c.held && !c.cancelled), "pas de catégorie vide");
  const caixa = body.pupitres.repetition.find((p) => p.key === "caixa");
  assert.ok(caixa.average > 0);
});

test("classement : les plus et les moins présents, pour les meneurs et le bureau seulement", async () => {
  assert.equal((await (await loginAs("membre")).get("/api/events/stats/classement")).status, 403);
  const meneur = await loginAs("meneur");
  assert.equal((await meneur.get("/api/events/stats/classement?nombre=7")).status, 400);
  const { body } = await meneur.get("/api/events/stats/classement?nombre=10");
  assert.equal(body.top.length, 10);
  assert.ok(body.held.repetitions > 0 && body.held.prestations > 0);
  const rates = [...body.top, ...[...body.bottom].reverse()].map((m) => m.rate);
  assert.deepEqual(rates, [...rates].sort((a, b) => b - a), "du plus au moins présent");
  assert.ok(!body.bottom.some((m) => body.top.some((t) => t.id === m.id)), "pas de doublon");
  const first = body.top[0];
  assert.equal(first.rate, Math.round(((first.repetitions + first.prestations) / (body.held.repetitions + body.held.prestations)) * 100));
  assert.equal((await meneur.get("/api/events/stats/classement")).body.top.length, 5);
});

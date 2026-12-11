/**
 * Tests des événements proposés par les membres : création, droits de l'auteur et des responsables,
 * réponses sans pupitre, absents des statistiques.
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

const startsAt = () => new Date(Date.now() + 20 * 86400000).toISOString();
const propose = (agent, data = {}) => agent.post("/api/events").send({ kind: "membre", title: "Pique-nique", startsAt: startsAt(), place: "Parc", ...data });

test("un membre propose un événement, le modifie et le supprime ; les autres membres non", async () => {
  const membre = await loginAs("membre");
  const created = await propose(membre);
  assert.equal(created.status, 201);
  const { id, createdBy, status } = created.body.event;
  assert.equal(status, "confirme");
  assert.equal(createdBy.id, (await membre.get("/api/auth/me")).body.member.id);

  assert.equal((await membre.patch(`/api/events/${id}`).send({ title: "Grand pique-nique" })).body.event.title, "Grand pique-nique");
  assert.equal((await membre.delete(`/api/events/${id}`)).status, 200);

  // Proposé par un autre membre : pas modifiable (toutes les autres personas sont responsables)
  const other = (await propose(membre)).body.event.id;
  await pool.query("UPDATE events SET created_by = (SELECT id FROM users WHERE demo_persona IS NULL AND status = 'actif' LIMIT 1) WHERE id = $1", [other]);
  assert.equal((await membre.patch(`/api/events/${other}`).send({ title: "Piraté" })).status, 403);
  assert.equal((await membre.delete(`/api/events/${other}`)).status, 403);
  await pool.query("DELETE FROM events WHERE id = $1", [other]);
});

test("un membre ne crée que des événements de membres, sans les champs réservés aux responsables", async () => {
  const membre = await loginAs("membre");
  assert.equal((await propose(membre, { kind: "prestation" })).status, 400);
  assert.equal((await propose(membre, { status: "annule" })).status, 400);
  assert.equal((await propose(membre, { feeAmount: 100 })).status, 400);
  const carnaval = (await membre.get("/api/events")).body.events.find((e) => e.title === "Carnaval de Ville-Exemple");
  assert.equal((await membre.patch(`/api/events/${carnaval.id}`).send({ title: "x" })).status, 403);
  const { id } = (await propose(membre)).body.event;
  assert.equal((await membre.patch(`/api/events/${id}`).send({ kind: "prestation" })).status, 400);
  await membre.delete(`/api/events/${id}`);
});

test("les responsables suppriment un événement de membre ; on y répond sans pupitre ; hors statistiques", async () => {
  const membre = await loginAs("membre");
  const meneur = await loginAs("meneur");
  const { id } = (await propose(membre)).body.event;
  const r = (await meneur.put(`/api/events/${id}/reponse`).send({ answer: "present", pupitre: "caixa" })).body.responses;
  assert.equal(r.present[0].pupitre, null, "on ne joue pas à un événement de membre");
  assert.ok(!(await meneur.get("/api/events/stats")).body.categories.some((c) => c.key === "membre"));
  assert.equal((await meneur.delete(`/api/events/${id}`)).status, 200);
});

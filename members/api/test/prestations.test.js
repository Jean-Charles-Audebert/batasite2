/**
 * Tests des prestations : statuts (à confirmer, sans suite…), détails pratiques visibles de tous,
 * notes du bureau réservées aux meneurs et au bureau.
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

const prestation = async (agent, title) => (await agent.get("/api/events")).body.events.find((e) => e.title === title);

test("tout membre voit les détails d'une prestation, cachet compris, mais pas les notes du bureau", async () => {
  const membre = await loginAs("membre");
  const { id } = await prestation(membre, "Carnaval de Ville-Exemple");
  const { event, statuses } = (await membre.get(`/api/events/${id}`)).body;
  assert.equal(event.meetingTime, "13:15");
  assert.equal(event.departureTime, "12:30");
  assert.equal(event.feeAmount, 350);
  assert.equal(event.costumeTop, "T-shirt rouge Batala");
  assert.ok(event.practicalInfo);
  assert.equal(event.bureauNotes, undefined);
  assert.ok(!("bureauNotes" in (await prestation(membre, "Carnaval de Ville-Exemple"))));
  assert.deepEqual(
    statuses.map((s) => s.key),
    ["a_confirmer", "confirme", "annule", "sans_suite"]
  );

  const meneur = await loginAs("meneur");
  assert.match((await meneur.get(`/api/events/${id}`)).body.event.bureauNotes, /Contrat signé/);
});

test("une prestation à confirmer recueille les dispos ; classée sans suite, elle n'en accepte plus", async () => {
  const membre = await loginAs("membre");
  const meneur = await loginAs("meneur");
  const fete = await prestation(membre, "Fête de quartier");
  assert.equal(fete.status, "a_confirmer");
  assert.equal(fete.feeNote, "Au chapeau");
  assert.equal((await membre.put(`/api/events/${fete.id}/reponse`).send({ answer: "present" })).status, 200);

  assert.equal((await meneur.patch(`/api/events/${fete.id}`).send({ status: "sans_suite" })).status, 200);
  assert.equal((await membre.put(`/api/events/${fete.id}/reponse`).send({ answer: "absent" })).status, 409);
  await meneur.patch(`/api/events/${fete.id}`).send({ status: "a_confirmer" });
  await membre.delete(`/api/events/${fete.id}/reponse`);
});

test("modifier et vider les détails ; validation", async () => {
  const meneur = await loginAs("meneur");
  const { id } = await prestation(meneur, "Fête de quartier");
  let res = await meneur.patch(`/api/events/${id}`).send({ feeAmount: 120.5, meal: "Sandwichs", bureauNotes: "Relancer l'organisateur" });
  assert.equal(res.status, 200);
  assert.equal(res.body.event.feeAmount, 120.5);
  assert.equal(res.body.event.meal, "Sandwichs");

  res = await meneur.patch(`/api/events/${id}`).send({ meal: "", bureauNotes: "", feeAmount: null });
  assert.equal(res.body.event.meal, null);
  assert.equal(res.body.event.bureauNotes, null);
  assert.equal(res.body.event.feeAmount, null);

  assert.equal((await meneur.patch(`/api/events/${id}`).send({ meetingTime: "25:00" })).status, 400);
  assert.equal((await meneur.patch(`/api/events/${id}`).send({ feeAmount: -5 })).status, 400);
  assert.equal((await meneur.patch(`/api/events/${id}`).send({ status: "reporte" })).status, 400);
  assert.equal((await (await loginAs("membre")).patch(`/api/events/${id}`).send({ meal: "X" })).status, 403);
});

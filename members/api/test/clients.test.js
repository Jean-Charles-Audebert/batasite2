/**
 * Tests du Tour : clients, contacts, client et organisateur d'une prestation, droits.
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

test("la Com' Tour gère les clients et leurs contacts ; le bureau consulte ; un membre n'y a pas accès", async () => {
  const tour = await loginAs("elu_tour");
  let res = await tour.get("/api/tour/clients?q=mairie");
  assert.equal(res.status, 200);
  assert.deepEqual(
    res.body.clients.map((c) => c.name),
    ["Mairie de Ville-Exemple"],
  );
  assert.equal(res.body.clients[0].contact.isPrimary, true);

  res = await tour
    .post("/api/tour/clients")
    .send({ kind: "entreprise", name: "Brasserie Exemple", city: "Ville-Exemple", email: "" });
  assert.equal(res.status, 201);
  const client = res.body;
  assert.equal(client.email, null);
  assert.equal((await tour.post("/api/tour/clients").send({ kind: "entreprise", name: "brasserie exemple" })).status, 409);
  assert.equal((await tour.post("/api/tour/clients").send({ kind: "autre", name: "X", siret: "abc" })).status, 400);

  res = await tour.post(`/api/tour/clients/${client.id}/contacts`).send({ name: "Léa Exemple", role: "Gérante" });
  assert.equal(res.body.contacts[0].isPrimary, true, "le premier contact est le principal");
  res = await tour.post(`/api/tour/clients/${client.id}/contacts`).send({ name: "Hugo Exemple", isPrimary: true });
  assert.deepEqual(
    res.body.contacts.map((c) => [c.name, c.isPrimary]),
    [
      ["Hugo Exemple", true],
      ["Léa Exemple", false],
    ],
  );
  res = await tour.delete(`/api/tour/clients/${client.id}/contacts/${res.body.contacts[0].id}`);
  assert.deepEqual(
    res.body.contacts.map((c) => [c.name, c.isPrimary]),
    [["Léa Exemple", true]],
  );

  const bureau = await loginAs("bureau");
  assert.equal((await bureau.get(`/api/tour/clients/${client.id}`)).status, 200);
  assert.equal((await bureau.patch(`/api/tour/clients/${client.id}`).send({ archived: true })).status, 403);
  assert.equal((await (await loginAs("membre")).get("/api/tour/clients")).status, 403);
  res = await tour.patch(`/api/tour/clients/${client.id}`).send({ archived: true });
  assert.equal(res.body.archived, true);
});

test("une prestation a un client et un organisateur ; ses coordonnées ne sont visibles que du bureau et des meneurs", async () => {
  const tour = await loginAs("elu_tour");
  const mairie = (await tour.get("/api/tour/clients?q=mairie")).body.clients[0];
  const fiche = (await tour.get(`/api/tour/clients/${mairie.id}`)).body;
  assert.ok(fiche.prestations.some((p) => p.title === "Carnaval de Ville-Exemple"));
  const eventId = fiche.prestations.find((p) => p.title === "Carnaval de Ville-Exemple").id;

  let res = await tour.get(`/api/events/${eventId}`);
  assert.equal(res.body.event.client.name, "Mairie de Ville-Exemple");
  assert.ok(res.body.event.organizer.phone);
  const membre = await loginAs("membre");
  res = await membre.get(`/api/events/${eventId}`);
  assert.equal(res.body.event.organizer.name, fiche.contacts[0].name);
  assert.equal(res.body.event.organizer.phone, undefined);

  // L'organisateur doit être un contact du client ; changer de client retire l'organisateur
  const other = (await tour.get("/api/tour/clients?q=moulin")).body.clients[0];
  assert.equal((await tour.patch(`/api/events/${eventId}`).send({ clientContactId: other.contact.id })).status, 400);
  res = await tour.patch(`/api/events/${eventId}`).send({ clientId: other.id });
  assert.deepEqual([res.body.event.client.id, res.body.event.organizer], [other.id, null]);
  res = await tour.patch(`/api/events/${eventId}`).send({ clientId: mairie.id, clientContactId: fiche.contacts[1].id });
  assert.equal(res.body.event.organizer.name, fiche.contacts[1].name);
});

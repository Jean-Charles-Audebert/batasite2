/**
 * Tests de l'export d'agenda : fichier .ics d'un événement et lien d'abonnement personnel.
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

const carnavalOf = async (agent) => (await agent.get("/api/events")).body.events.find((e) => e.title === "Carnaval de Ville-Exemple");
const feedPath = (url) => new URL(url).pathname;

test("un événement s'exporte en .ics, sans les notes du bureau", async () => {
  const meneur = await loginAs("meneur");
  const carnaval = await carnavalOf(meneur);
  const res = await meneur.get(`/api/calendrier/evenements/${carnaval.id}.ics`);
  assert.equal(res.status, 200);
  assert.match(res.headers["content-type"], /^text\/calendar/);
  const ics = res.text;
  assert.match(ics, /^BEGIN:VCALENDAR\r\n/);
  assert.match(ics, new RegExp(`UID:evenement-${carnaval.id}@`));
  assert.match(ics, /SUMMARY:Carnaval de Ville-Exemple\r\n/);
  assert.match(ics, /LOCATION:Place de la Mairie\\, Ville-Exemple/);
  assert.match(ics, /GEO:46.1594;-1.1514/);
  assert.match(ics, /STATUS:CONFIRMED/);
  const { bureauNotes } = (await meneur.get(`/api/events/${carnaval.id}`)).body.event;
  assert.ok(bureauNotes, "le meneur voit les notes du bureau");
  assert.ok(!ics.includes(bureauNotes.slice(0, 12)), "mais elles ne sont pas exportées");
  for (const line of ics.split("\r\n")) assert.ok(Buffer.byteLength(line) <= 75, `ligne trop longue : ${line}`);

  assert.equal((await request(app).get(`/api/calendrier/evenements/${carnaval.id}.ics`)).status, 401, "réservé aux membres connectés");
});

test("lien d'abonnement : créé par le membre, lu sans session, remplacé puis supprimé", async () => {
  const membre = await loginAs("membre");
  assert.equal((await membre.get("/api/calendrier/abonnement")).body.active, false);

  const first = (await membre.post("/api/calendrier/abonnement")).body;
  assert.ok(first.active);
  const feed = await request(app).get(feedPath(first.url));
  assert.equal(feed.status, 200);
  assert.match(feed.text, /SUMMARY:Carnaval de Ville-Exemple/);
  assert.match(feed.text, /SUMMARY:Fête de quartier \(à confirmer\)/);
  assert.match(feed.text, /STATUS:CANCELLED/, "les annulations sont transmises");

  const second = (await membre.post("/api/calendrier/abonnement")).body;
  assert.equal((await request(app).get(feedPath(first.url))).status, 404, "l'ancien lien ne marche plus");
  assert.equal((await request(app).get(feedPath(second.url))).status, 200);

  await membre.delete("/api/calendrier/abonnement");
  assert.equal((await request(app).get(feedPath(second.url))).status, 404);
  assert.equal((await membre.get("/api/calendrier/abonnement")).body.active, false);
  assert.equal((await request(app).get("/api/calendrier/inconnu.ics")).status, 404);
});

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
  assert.equal(event.costumeSeason.label, "2026-2027", "dotation de la saison");
  assert.ok(event.practicalInfo);
  assert.equal(event.bureauNotes, undefined);
  assert.ok(!("bureauNotes" in (await prestation(membre, "Carnaval de Ville-Exemple"))));
  assert.deepEqual(
    statuses.map((s) => s.key),
    ["a_confirmer", "confirme", "annule", "sans_suite"],
  );

  const meneur = await loginAs("meneur");
  assert.match((await meneur.get(`/api/events/${id}`)).body.event.bureauNotes, /Contrat signé/);
});

test("une prestation à confirmer recueille les dispos ; classée sans suite, elle n'en accepte plus", async () => {
  const membre = await loginAs("membre");
  const meneur = await loginAs("meneur");
  const fete = await prestation(membre, "Fête de quartier");
  assert.equal(fete.status, "a_confirmer");
  assert.equal(fete.feeNote, "Selon devis");
  assert.equal((await membre.put(`/api/events/${fete.id}/reponse`).send({ answer: "present" })).status, 200);

  assert.equal((await meneur.patch(`/api/events/${fete.id}`).send({ status: "sans_suite" })).status, 200);
  assert.equal((await membre.put(`/api/events/${fete.id}/reponse`).send({ answer: "absent" })).status, 409);
  await meneur.patch(`/api/events/${fete.id}`).send({ status: "a_confirmer" });
  await membre.delete(`/api/events/${fete.id}/reponse`);
});

test("modifier et vider les détails ; validation", async () => {
  const meneur = await loginAs("meneur");
  const { id } = await prestation(meneur, "Fête de quartier");
  let res = await meneur
    .patch(`/api/events/${id}`)
    .send({ feeAmount: 120.5, meal: "Sandwichs", bureauNotes: "Relancer l'organisateur" });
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

test("logistique : programme, covoiturage, parking et camion visibles de tous", async () => {
  const membre = await loginAs("membre");
  const { id } = await prestation(membre, "Carnaval de Ville-Exemple");
  const { event, setKinds } = (await membre.get(`/api/events/${id}`)).body;
  assert.deepEqual(
    event.sets.map((s) => [s.startTime, s.kind]),
    [
      ["14:00", "deambulation"],
      ["16:00", "statique"],
      ["17:15", "deambulation"],
    ],
  );
  assert.equal(setKinds.length, 2);
  assert.equal(event.carpoolPoint, "Parking du stade, La Rochelle");
  assert.ok(event.parking);
  assert.equal(event.truck, true);
  assert.ok(event.truckDriver.displayName);
  const fete = await prestation(membre, "Fête de quartier");
  assert.equal(fete.truck, true);
  assert.equal(fete.truckDriver, null, "chauffeur à trouver");
});

test("programme : remplacé en entier et rangé par horaire ; validation", async () => {
  const meneur = await loginAs("meneur");
  const { id } = await prestation(meneur, "Fête de quartier");
  const res = await meneur.put(`/api/events/${id}/sets`).send({
    sets: [
      { startTime: "18:00", kind: "statique", place: "Scène du parc" },
      { startTime: "16:30", endTime: "17:30", kind: "deambulation", place: "" },
    ],
  });
  assert.equal(res.status, 200);
  assert.deepEqual(
    res.body.event.sets.map((s) => [s.startTime, s.endTime, s.place]),
    [
      ["16:30", "17:30", null],
      ["18:00", null, "Scène du parc"],
    ],
  );
  const bad = (sets) => meneur.put(`/api/events/${id}/sets`).send({ sets });
  assert.equal((await bad([{ startTime: "18:00", endTime: "17:00", kind: "statique" }])).status, 400);
  assert.equal((await bad([{ startTime: "18:00", kind: "parade" }])).status, 400);
  assert.equal((await (await loginAs("membre")).put(`/api/events/${id}/sets`).send({ sets: [] })).status, 403);
  assert.deepEqual((await bad([])).body.event.sets, []);
});

test("camion : un chauffeur suppose un camion ; retirer le camion retire le chauffeur", async () => {
  const meneur = await loginAs("meneur");
  const me = (await meneur.get("/api/auth/me")).body.member.id;
  const { id } = await prestation(meneur, "Fête de quartier");
  let res = await meneur.patch(`/api/events/${id}`).send({ truckDriverId: me });
  assert.equal(res.body.event.truckDriver.id, me);
  res = await meneur.patch(`/api/events/${id}`).send({ truck: false });
  assert.equal(res.body.event.truckDriver, null);
  assert.equal((await meneur.patch(`/api/events/${id}`).send({ truckDriverId: me })).status, 400);
  assert.equal((await meneur.patch(`/api/events/${id}`).send({ truck: true, truckDriverId: 999999 })).status, 400);
  res = await meneur.patch(`/api/events/${id}`).send({ truck: true, carpoolPoint: "Place de Verdun", parking: "" });
  assert.equal(res.body.event.carpoolPoint, "Place de Verdun");
  assert.equal(res.body.event.parking, null);
});

test("lumières aux instruments : automatiques selon le coucher du soleil, ou forcées", async () => {
  const meneur = await loginAs("meneur");
  const { id } = await prestation(meneur, "Fête de quartier");
  const at = async (startsAt, endsAt) =>
    (await meneur.patch(`/api/events/${id}`).send({ startsAt, endsAt })).body.event.instrumentLights;
  // À La Rochelle (position par défaut), le soleil se couche vers 17 h 20 en décembre et 22 h en juin
  assert.deepEqual(await at("2027-12-18T15:00:00Z", "2027-12-18T17:30:00Z"), { forced: null, needed: true });
  assert.deepEqual(await at("2027-06-19T15:00:00Z", "2027-06-19T18:00:00Z"), { forced: null, needed: false });
  let res = await meneur.patch(`/api/events/${id}`).send({ instrumentLights: true });
  assert.deepEqual(res.body.event.instrumentLights, { forced: true, needed: true }, "forcé à oui en plein jour");
  res = await meneur.patch(`/api/events/${id}`).send({ instrumentLights: null });
  assert.equal(res.body.event.instrumentLights.needed, false, "de nouveau automatique");
});

test("à J-14, les réponses d'une prestation sont closes pour les membres", async () => {
  const membre = await loginAs("membre");
  const inauguration = await prestation(membre, "Inauguration de la médiathèque");
  assert.ok(new Date(inauguration.locksAt) <= new Date(), "verrouillée");
  const res = await membre.put(`/api/events/${inauguration.id}/reponse`).send({ answer: "present" });
  assert.equal(res.status, 409);
  assert.match(res.body.error, /meneur/);
  assert.equal((await membre.post(`/api/events/${inauguration.id}/invites`).send({ name: "Zoé" })).status, 409);

  const carnaval = await prestation(membre, "Carnaval de Ville-Exemple");
  const days = (new Date(carnaval.startsAt) - new Date(carnaval.locksAt)) / 86400000;
  assert.equal(days, 14);
  const repetition = (await membre.get("/api/events")).body.events.find((e) => e.kind === "repetition");
  assert.equal(repetition.locksAt, null, "pas de verrou pour les répétitions");
});

test("date limite de réponse : avant l'événement, modifiable et effaçable", async () => {
  const meneur = await loginAs("meneur");
  const carnaval = await prestation(meneur, "Carnaval de Ville-Exemple");
  assert.match(carnaval.respondBy, /^\d{4}-\d{2}-\d{2}$/);
  const day = new Date(carnaval.startsAt).toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" });
  assert.equal((await meneur.patch(`/api/events/${carnaval.id}`).send({ respondBy: day })).status, 400, "le jour même");
  assert.equal((await meneur.patch(`/api/events/${carnaval.id}`).send({ respondBy: "03/01/2027" })).status, 400);
  let res = await meneur.patch(`/api/events/${carnaval.id}`).send({ respondBy: null });
  assert.equal(res.body.event.respondBy, null);
  res = await meneur.patch(`/api/events/${carnaval.id}`).send({ respondBy: carnaval.respondBy });
  assert.equal(res.body.event.respondBy, carnaval.respondBy);
});

test("position sur la carte : lieu ponctuel d'un événement et lieu habituel", async () => {
  const meneur = await loginAs("meneur");
  const startsAt = new Date(Date.now() + 60 * 86400000).toISOString();
  const position = { lat: 46.1594, lon: -1.1514 };
  let { body, status } = await meneur
    .post("/api/events")
    .send({ kind: "autre", title: "Pique-nique", startsAt, place: "Parc Charruyer", position });
  assert.equal(status, 201);
  assert.deepEqual(body.event.position, position);
  const id = body.event.id;
  assert.equal((await meneur.patch(`/api/events/${id}`).send({ position: { lat: 120, lon: 0 } })).status, 400);
  ({ body } = await meneur.patch(`/api/events/${id}`).send({ position: null }));
  assert.equal(body.event.position, null);

  // Avec un lieu habituel, la position est celle du lieu ; celle de l'événement est effacée
  const venue = (await meneur.post("/api/events/venues").send({ name: "Parc Charruyer", address: "La Rochelle", position })).body
    .venue;
  assert.deepEqual(venue.position, position);
  await meneur.patch(`/api/events/${id}`).send({ place: "Parc Charruyer", position });
  ({ body } = await meneur.patch(`/api/events/${id}`).send({ venueId: venue.id, place: null }));
  assert.equal(body.event.position, null);
  assert.deepEqual(body.event.venue.position, position);
  assert.equal((await meneur.patch(`/api/events/venues/${venue.id}`).send({ position: null })).body.venue.position, null);
  await meneur.delete(`/api/events/${id}`);
});

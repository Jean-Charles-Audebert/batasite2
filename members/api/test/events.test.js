/**
 * Tests de l'agenda : lecture par tous, gestion par les meneurs et le bureau, lieux, validation.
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

const inDays = (days, hour) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  d.setHours(hour, 0, 0, 0);
  return d.toISOString();
};

test("tout membre consulte l'agenda (à venir et passés) et la fiche d'un événement", async () => {
  const agent = await loginAs("membre");
  const upcoming = (await agent.get("/api/events")).body.events;
  assert.ok(upcoming.length >= 3);
  assert.ok(upcoming.every((e, i) => i === 0 || e.startsAt >= upcoming[i - 1].startsAt), "dans l'ordre");
  const past = (await agent.get("/api/events?passes=1")).body.events;
  assert.ok(past.some((e) => e.title === "Marché de Noël"));
  const one = await agent.get(`/api/events/${upcoming[0].id}`);
  assert.equal(one.status, 200);
  assert.equal(one.body.event.id, upcoming[0].id);
  assert.equal((await agent.get("/api/events/999999")).status, 404);
});

test("un membre ne crée que des événements de membres, et pas de lieu", async () => {
  const agent = await loginAs("membre");
  const payload = { kind: "autre", title: "Pique-nique", startsAt: inDays(5, 12) };
  assert.equal((await agent.post("/api/events").send(payload)).status, 400);
  assert.equal((await agent.post("/api/events/venues").send({ name: "Chez moi" })).status, 403);
});

for (const persona of ["meneur", "elu_tresorerie"]) {
  test(`${persona} crée, modifie, annule et supprime un événement`, async () => {
    const agent = await loginAs(persona);
    const venues = (await agent.get("/api/events/venues")).body.venues;
    const created = await agent.post("/api/events").send({
      kind: "repetition",
      title: `Répétition ${persona}`,
      startsAt: inDays(9, 19),
      endsAt: inDays(9, 21),
      venueId: venues[0].id,
    });
    assert.equal(created.status, 201);
    const id = created.body.event.id;
    assert.equal(created.body.event.venue.name, venues[0].name);

    const moved = await agent.patch(`/api/events/${id}`).send({ place: "Gymnase des Écoles" });
    assert.equal(moved.body.event.venue, null, "un lieu ponctuel remplace le lieu habituel");
    assert.equal(moved.body.event.place, "Gymnase des Écoles");
    assert.equal((await agent.patch(`/api/events/${id}`).send({ status: "annule" })).body.event.status, "annule");
    assert.equal((await agent.delete(`/api/events/${id}`)).status, 200);
    assert.equal((await agent.get(`/api/events/${id}`)).status, 404);
  });
}

test("validation : champs obligatoires, fin après le début, un seul lieu", async () => {
  const agent = await loginAs("meneur");
  assert.equal((await agent.post("/api/events").send({ kind: "autre", startsAt: inDays(3, 10) })).status, 400);
  assert.equal((await agent.post("/api/events").send({ kind: "fete", title: "X", startsAt: inDays(3, 10) })).status, 400);
  const reversed = await agent.post("/api/events").send({ kind: "autre", title: "X", startsAt: inDays(3, 10), endsAt: inDays(3, 9) });
  assert.equal(reversed.status, 400);
  assert.match(reversed.body.error, /fin/);
  const both = await agent.post("/api/events").send({ kind: "autre", title: "X", startsAt: inDays(3, 10), venueId: 1, place: "Ailleurs" });
  assert.equal(both.status, 400);

  const id = (await agent.get("/api/events")).body.events[0].id;
  const early = await agent.patch(`/api/events/${id}`).send({ endsAt: inDays(-30, 10) });
  assert.equal(early.status, 400, "fin avant le début existant");
});

test("le formulaire envoie toujours les deux champs de lieu, l'un vide", async () => {
  const agent = await loginAs("meneur");
  const base = { kind: "prestation", title: "Prestation du formulaire", startsAt: inDays(5, 15), description: "" };
  const venueId = (await agent.get("/api/events/venues")).body.venues[0].id;
  for (const where of [{ venueId: null, place: "Parc des Expos" }, { venueId, place: null }, { venueId: null, place: null }]) {
    const res = await agent.post("/api/events").send({ ...base, ...where, feeAmount: null, meal: null, bureauNotes: null });
    assert.equal(res.status, 201, JSON.stringify(where));
    const patched = await agent.patch(`/api/events/${res.body.event.id}`).send({ ...where, title: "Modifiée" });
    assert.equal(patched.status, 200, JSON.stringify(where));
    await agent.delete(`/api/events/${res.body.event.id}`);
  }
});

test("lieux : création, nom unique, archivage", async () => {
  const agent = await loginAs("meneur");
  const created = await agent.post("/api/events/venues").send({ name: "Salle Test", address: "1 rue du Test" });
  assert.equal(created.status, 201);
  assert.equal((await agent.post("/api/events/venues").send({ name: "Salle Test" })).status, 409);
  const archived = await agent.patch(`/api/events/venues/${created.body.venue.id}`).send({ archived: true });
  assert.equal(archived.body.venue.archived, true);
  assert.equal(archived.body.venue.address, "1 rue du Test", "adresse conservée");
});

test("les meneurs de démo sont affichés dans l'agenda", async () => {
  const events = (await (await loginAs("membre")).get("/api/events")).body.events;
  assert.ok(events.filter((e) => e.status === "confirme" && e.kind !== "membre").every((e) => e.leaders.length >= 1));
  assert.ok(events.some((e) => e.leaders.some((l) => l.name === "Mestre Lucas (invité)")));
});

test("meneurs d'un événement : membres et noms libres, dans l'ordre ; réservé aux responsables", async () => {
  const meneur = await loginAs("meneur");
  const id = (await meneur.get("/api/events")).body.events[0].id;
  const me = (await meneur.get("/api/auth/me")).body.member.id;
  const res = await meneur.put(`/api/events/${id}/leaders`).send({ leaders: [{ name: "Mestre Invité" }, { userId: me }] });
  assert.equal(res.status, 200);
  assert.deepEqual(
    res.body.event.leaders.map((l) => l.name || l.userId),
    ["Mestre Invité", me]
  );
  assert.ok(res.body.event.leaders[1].displayName);

  assert.equal((await meneur.put(`/api/events/${id}/leaders`).send({ leaders: [{ userId: me }, { userId: me }] })).status, 400);
  assert.equal((await meneur.put(`/api/events/${id}/leaders`).send({ leaders: [{ userId: 999999 }] })).status, 400);
  assert.equal((await meneur.put(`/api/events/${id}/leaders`).send({ leaders: [{ userId: me, name: "X" }] })).status, 400);
  assert.equal((await (await loginAs("membre")).put(`/api/events/${id}/leaders`).send({ leaders: [] })).status, 403);

  const cleared = await meneur.put(`/api/events/${id}/leaders`).send({ leaders: [] });
  assert.deepEqual(cleared.body.event.leaders, []);
});

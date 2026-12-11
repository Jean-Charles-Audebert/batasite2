/**
 * Tests des répétitions régulières : génération des séances, modification du modèle
 * (les séances modifiées à la main gardent leur particularité), période raccourcie ou allongée.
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

const isoDay = (days) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
};

const sessionsOf = async (agent, seriesId) =>
  (await agent.get("/api/events")).body.events.filter((e) => e.series?.id === seriesId);

test("les répétitions de démo sont générées ; tout membre voit les séries", async () => {
  const agent = await loginAs("membre");
  const list = (await agent.get("/api/events/series")).body.series;
  const lundi = list.find((s) => s.title === "Répétition du lundi");
  assert.equal(lundi.weekday, 1);
  assert.ok(lundi.upcoming > 0);
  const sessions = await sessionsOf(agent, lundi.id);
  assert.ok(sessions.every((e) => new Date(e.startsAt).getDay() === 1), "toujours un lundi");
  assert.ok(sessions.some((e) => e.status === "annule"), "une séance annulée");
  assert.equal((await agent.post("/api/events/series").send({})).status, 403);
});

test("créer une série génère une séance par semaine sur la période", async () => {
  const agent = await loginAs("meneur");
  const venues = (await agent.get("/api/events/venues")).body.venues;
  const res = await agent.post("/api/events/series").send({
    title: "Atelier du vendredi",
    weekday: 5,
    startTime: "18:00",
    endTime: "20:00",
    venueId: venues[0].id,
    startsOn: isoDay(1),
    endsOn: isoDay(28),
  });
  assert.equal(res.status, 201);
  assert.equal(res.body.created, 4);
  const sessions = await sessionsOf(agent, res.body.series.id);
  assert.equal(sessions.length, 4);
  assert.ok(sessions.every((e) => e.kind === "repetition" && e.venue.id === venues[0].id));
});

test("modifier le modèle : les séances à venir suivent, sauf celles modifiées à la main", async () => {
  const agent = await loginAs("meneur");
  const venues = (await agent.get("/api/events/venues")).body.venues;
  const s = (await agent.get("/api/events/series")).body.series.find((x) => x.title === "Atelier du vendredi");
  const [first, second] = await sessionsOf(agent, s.id);
  await agent.patch(`/api/events/${first.id}`).send({ place: "Gymnase des Écoles" });

  const res = await agent.patch(`/api/events/series/${s.id}`).send({ venueId: venues[1].id, startTime: "18:30", title: "Atelier caixa" });
  assert.equal(res.status, 200);
  const after = await sessionsOf(agent, s.id);
  assert.equal(after.find((e) => e.id === first.id).place, "Gymnase des Écoles", "particularité conservée");
  const moved = after.find((e) => e.id === second.id);
  assert.equal(moved.venue.id, venues[1].id);
  assert.equal(moved.title, "Atelier caixa");
  assert.equal(new Date(moved.startsAt).getMinutes(), 30);
});

test("raccourcir puis allonger la période", async () => {
  const agent = await loginAs("meneur");
  const s = (await agent.get("/api/events/series")).body.series.find((x) => x.title === "Atelier caixa");
  await agent.patch(`/api/events/series/${s.id}`).send({ endsOn: isoDay(10) });
  assert.ok((await sessionsOf(agent, s.id)).length <= 2);
  await agent.patch(`/api/events/series/${s.id}`).send({ endsOn: isoDay(42) });
  assert.equal((await sessionsOf(agent, s.id)).length, 6);
});

test("validation des séries", async () => {
  const agent = await loginAs("meneur");
  const base = { title: "X", weekday: 2, startTime: "20:00", endTime: "19:00", startsOn: isoDay(1), endsOn: isoDay(30) };
  assert.equal((await agent.post("/api/events/series").send(base)).status, 400, "fin avant le début");
  assert.equal((await agent.post("/api/events/series").send({ ...base, endTime: "21:00", weekday: 8 })).status, 400);
  assert.equal((await agent.post("/api/events/series").send({ ...base, endTime: "21:00", endsOn: isoDay(-5) })).status, 400);
  assert.equal((await agent.patch("/api/events/series/999999").send({ title: "Y" })).status, 404);
});

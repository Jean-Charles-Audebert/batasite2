/**
 * Tests de la météo des événements, sans réseau : le service de prévisions est simulé.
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
const { pool } = require("../src/db/pool");
const { seedDemo } = require("../src/demo/seed");
const { createApp } = require("../src/app");
const { config } = require("../src/config");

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

// Prévisions simulées : 24 heures de données, pluie probable l'après-midi
const hourly = {
  time: Array.from({ length: 24 }, (_, h) => `J T${String(h).padStart(2, "0")}:00`),
  temperature_2m: Array.from({ length: 24 }, (_, h) => 8 + h / 2),
  precipitation_probability: Array.from({ length: 24 }, (_, h) => (h >= 14 ? 70 : 10)),
  weather_code: Array.from({ length: 24 }, (_, h) => (h >= 14 ? 61 : 2)),
  wind_speed_10m: Array.from({ length: 24 }, () => 12.4),
};
let calls = 0;
const realFetch = global.fetch;
before(() => {
  config.weatherUrl = "https://meteo.test/forecast";
  global.fetch = async (url) => {
    calls += 1;
    assert.match(String(url), /^https:\/\/meteo\.test\/forecast\?latitude=/);
    return { ok: true, json: async () => ({ hourly }) };
  };
});
after(() => {
  global.fetch = realFetch;
  config.weatherUrl = "";
});

test("météo : prévision sur les heures d'un événement proche dont le lieu a une position, mise en cache", async () => {
  const meneur = await loginAs("meneur");
  const day = new Date(Date.now() + 3 * 86400000).toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" });
  // Décalage horaire de Paris ce jour-là (+01:00 l'hiver, +02:00 l'été)
  const offset = new Date(`${day}T12:00:00Z`).toLocaleString("en-GB", { timeZone: "Europe/Paris", timeZoneName: "shortOffset" }).slice(-1);
  const startsAt = new Date(`${day}T15:00:00+0${offset}:00`).toISOString();
  const endsAt = new Date(`${day}T18:00:00+0${offset}:00`).toISOString();
  const { body } = await meneur.post("/api/events").send({ kind: "autre", title: "Pique-nique", startsAt, endsAt, place: "Parc", position: { lat: 46.16, lon: -1.15 } });
  const id = body.event.id;

  const { weather } = (await meneur.get(`/api/events/${id}/meteo`)).body;
  assert.deepEqual(weather, { code: 61, tempMin: 16, tempMax: 17, rainChance: 70, windMax: 12 });
  await meneur.get(`/api/events/${id}/meteo`);
  assert.equal(calls, 1, "seconde demande servie par le cache");

  await meneur.patch(`/api/events/${id}`).send({ position: null });
  assert.equal((await meneur.get(`/api/events/${id}/meteo`)).body.weather, null, "sans position, pas de météo");
  await meneur.delete(`/api/events/${id}`);
});

test("météo : rien au-delà de 16 jours, ni quand le service est en panne", async () => {
  const meneur = await loginAs("meneur");
  const far = new Date(Date.now() + 30 * 86400000).toISOString();
  const soon = new Date(Date.now() + 5 * 86400000).toISOString();
  const create = async (startsAt) =>
    (await meneur.post("/api/events").send({ kind: "autre", title: "Sortie", startsAt, place: "Plage", position: { lat: 46.1, lon: -1.2 } })).body.event.id;
  const farId = await create(far);
  const before = calls;
  assert.equal((await meneur.get(`/api/events/${farId}/meteo`)).body.weather, null);
  assert.equal(calls, before, "pas d'appel inutile");

  global.fetch = async () => ({ ok: false, status: 503 });
  const soonId = await create(soon);
  const res = await meneur.get(`/api/events/${soonId}/meteo`);
  assert.equal(res.status, 200);
  assert.equal(res.body.weather, null);
  for (const id of [farId, soonId]) await meneur.delete(`/api/events/${id}`);
});

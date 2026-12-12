/**
 * Tests de la recherche de lieu sur la carte, sans réseau : le service Photon est simulé.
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

const feature = (properties, lon, lat) => ({
  properties: { countrycode: "FR", ...properties },
  geometry: { coordinates: [lon, lat] },
});
const found = {
  features: [
    feature({ name: "Piscine", street: "Chemin des Remparts", city: "La Rochelle", osm_value: "bus_stop" }, -1.15, 46.16),
    feature(
      {
        name: "Piscine Municipale Lucien Maylin",
        street: "Rue Léonce Mailho",
        postcode: "17000",
        city: "La Rochelle",
        county: "Charente-Maritime",
        osm_key: "leisure",
        osm_value: "sports_centre",
      },
      -1.1612977,
      46.1428321,
    ),
    feature({ name: "Résidence de la Piscine", city: "La Rochelle", osm_key: "building", osm_value: "apartments" }, -1.14, 46.15),
    feature(
      { name: "Rue de la Piscine", street: "Rue de la Piscine", city: "Lagord", osm_key: "highway", osm_value: "residential" },
      -1.17,
      46.18,
    ),
    feature({ name: "Piscine de Bruxelles", city: "Bruxelles", countrycode: "BE", osm_value: "swimming_pool" }, 4.35, 50.85),
  ],
};
let calls = 0;
const realFetch = global.fetch;
before(() => {
  config.geocodeUrl = "https://geo.test/search";
  global.fetch = async (url, options) => {
    calls += 1;
    assert.match(String(url), /^https:\/\/geo\.test\/search\?q=piscine\+la\+rochelle&lang=fr/);
    assert.match(options.headers["User-Agent"], /members-pwa/);
    return { ok: true, json: async () => found };
  };
});
after(() => {
  global.fetch = realFetch;
  config.geocodeUrl = "";
});

test("recherche de lieu : propositions avec adresse et position, en cache ; réservée à qui crée les événements", async () => {
  const meneur = await loginAs("meneur");
  const { places } = (await meneur.get("/api/events/venues/recherche?q=piscine de la rochelle")).body;
  assert.deepEqual(
    places,
    [
      {
        label: "Piscine Municipale Lucien Maylin, Rue Léonce Mailho, 17000 La Rochelle",
        detail: "Piscine Municipale Lucien Maylin, Rue Léonce Mailho, 17000 La Rochelle, Charente-Maritime",
        position: { lat: 46.142832, lon: -1.161298 },
      },
      { label: "Rue de la Piscine, Lagord", detail: "Rue de la Piscine, Lagord", position: { lat: 46.18, lon: -1.17 } },
      {
        label: "Résidence de la Piscine, La Rochelle",
        detail: "Résidence de la Piscine, La Rochelle",
        position: { lat: 46.15, lon: -1.14 },
      },
    ],
    "lieux publics d'abord, logements en dernier ; sans arrêt de bus ni lieu hors de France",
  );
  await meneur.get("/api/events/venues/recherche?q=Piscine de La Rochelle");
  assert.equal(calls, 1, "même recherche : pas de nouvel appel");
  assert.equal((await meneur.get("/api/events/venues/recherche?q=ab")).status, 400);
  assert.equal((await (await loginAs("membre")).get("/api/events/venues/recherche?q=piscine")).status, 403);
});

test("recherche de lieu : service en panne ou désactivé", async () => {
  const meneur = await loginAs("meneur");
  global.fetch = async () => ({ ok: false, status: 429 });
  assert.equal((await meneur.get("/api/events/venues/recherche?q=salle des fêtes")).status, 502);
  config.geocodeUrl = "";
  assert.equal((await meneur.get("/api/events/venues/recherche?q=salle des fêtes")).status, 503);
});

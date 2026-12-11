/**
 * Tests des notifications push, sans réseau : l'envoi Web Push est simulé.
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
const webpush = require("web-push");
const { createApp } = require("../src/app");
const { flushPush } = require("../src/notifications/push");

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

// Envois simulés ; un point d'accès « expire » répond 410 comme un abonnement révoqué
const sent = [];
webpush.sendNotification = async (subscription, payload) => {
  if (subscription.endpoint.includes("expire")) throw Object.assign(new Error("Gone"), { statusCode: 410 });
  sent.push({ endpoint: subscription.endpoint, message: JSON.parse(payload) });
};
const device = (name) => ({ endpoint: `https://push.example.org/${name}`, keys: { p256dh: "BPkey", auth: "authkey" }, device: "Test" });

test("un membre active le push sur un appareil, l'essaie, puis le désactive", async () => {
  const membre = await loginAs("membre");
  const info = (await membre.get("/api/push")).body;
  assert.match(info.publicKey, /^[A-Za-z0-9_-]{80,}$/, "clé VAPID publique créée");
  assert.equal(info.devices.length, 0);

  assert.equal((await membre.post("/api/push/abonnements").send({ ...device("membre"), expirationTime: null })).status, 201);
  assert.equal((await membre.post("/api/push/abonnements").send(device("membre"))).body.devices.length, 1, "même appareil : pas de doublon");
  assert.equal((await membre.post("/api/push/abonnements").send({ endpoint: "http://x.org", keys: { p256dh: "a", auth: "b" } })).status, 400);

  sent.length = 0;
  assert.equal((await membre.post("/api/push/essai")).body.sent, 1);
  assert.equal(sent[0].message.title, "Notifications activées");

  const res = await membre.delete("/api/push/abonnements").send({ endpoint: device("membre").endpoint });
  assert.equal(res.body.devices.length, 0);
});

test("une notification part en push une seule fois, sur les appareils de son destinataire ; un abonnement expiré est retiré", async () => {
  const membre = await loginAs("membre");
  const meneur = await loginAs("meneur");
  await membre.post("/api/push/abonnements").send(device("membre-2"));
  await membre.post("/api/push/abonnements").send(device("membre-expire"));
  await flushPush();
  sent.length = 0;

  const startsAt = new Date(Date.now() + 40 * 86400000).toISOString();
  const { id } = (await meneur.post("/api/events").send({ kind: "prestation", title: "Fête du port", startsAt, place: "Vieux port" })).body.event;
  // L'envoi part de lui-même juste après la création (en arrière-plan) : on l'attend
  for (let i = 0; i < 50 && !sent.some((s) => s.endpoint.endsWith("membre-2")); i++) await new Promise((r) => setTimeout(r, 20));
  const mine = sent.filter((s) => s.endpoint.endsWith("membre-2"));
  assert.equal(mine.length, 1);
  assert.equal(mine[0].message.title, "Nouvelle prestation : Fête du port");
  assert.equal(mine[0].message.link, `/agenda/${id}`);
  assert.equal(await flushPush(), 0, "rien de plus à envoyer");
  assert.equal(sent.filter((s) => s.endpoint.endsWith("membre-2")).length, 1, "pas de doublon");

  const devices = (await membre.get("/api/push")).body.devices.map((d) => d.endpoint);
  assert.ok(!devices.some((e) => e.includes("expire")), "abonnement expiré supprimé");
  await membre.delete("/api/push/abonnements").send({ endpoint: device("membre-2").endpoint });
  await meneur.delete(`/api/events/${id}`);
});

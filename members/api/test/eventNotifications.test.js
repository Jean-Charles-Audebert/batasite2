/**
 * Tests des notifications de l'agenda : annonce à la création (sauf répétitions), relances avant la date limite.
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
const { sendReminders } = require("../src/events/notifications");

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

const notificationsOf = async (agent) => (await agent.get("/api/notifications")).body.notifications;

test("créer une prestation prévient les autres membres ; une répétition, personne", async () => {
  const meneur = await loginAs("meneur");
  const membre = await loginAs("membre");
  const startsAt = new Date(Date.now() + 40 * 86400000).toISOString();
  const created = await meneur.post("/api/events").send({ kind: "prestation", title: "Fête de la musique", startsAt, place: "Quai Duperré" });
  assert.equal(created.status, 201);
  const notice = (await notificationsOf(membre)).find((n) => n.title === "Nouvelle prestation : Fête de la musique");
  assert.ok(notice);
  assert.equal(notice.link, `/agenda/${created.body.event.id}`);
  assert.match(notice.body, /Quai Duperré/);
  assert.ok(!(await notificationsOf(meneur)).some((n) => n.title.includes("Fête de la musique")), "pas l'auteur");

  await meneur.post("/api/events").send({ kind: "repetition", title: "Répétition surprise", startsAt });
  assert.ok(!(await notificationsOf(membre)).some((n) => n.title.includes("Répétition surprise")));
});

test("relances : aux membres sans réponse, au plus une fois par 24 h, plus après avoir répondu", async () => {
  const membre = await loginAs("membre");
  const carnaval = (await membre.get("/api/events")).body.events.find((e) => e.title === "Carnaval de Ville-Exemple");
  const reminders = async () => (await notificationsOf(membre)).filter((n) => n.title === "Réponse attendue : Carnaval de Ville-Exemple");

  assert.ok((await sendReminders()) > 0);
  assert.equal((await reminders()).length, 1);
  assert.equal(await sendReminders(), 0, "pas deux fois dans la journée");

  // Le lendemain, toujours sans réponse : nouvelle relance
  await pool.query("UPDATE event_reminders SET last_sent_at = now() - interval '25 hours'");
  await sendReminders();
  assert.equal((await reminders()).length, 2);

  await membre.put(`/api/events/${carnaval.id}/reponse`).send({ answer: "absent" });
  await pool.query("UPDATE event_reminders SET last_sent_at = now() - interval '25 hours'");
  await sendReminders();
  assert.equal((await reminders()).length, 2, "plus de relance après la réponse");
});

test("pas de relance trop tôt, ni pour une prestation verrouillée", async () => {
  const titles = async () => {
    const { rows } = await pool.query("SELECT DISTINCT e.title FROM event_reminders m JOIN events e ON e.id = m.event_id");
    return rows.map((r) => r.title);
  };
  await sendReminders();
  const sent = await titles();
  assert.ok(!sent.includes("Fête de quartier"), "date limite dans un mois");
  assert.ok(!sent.includes("Inauguration de la médiathèque"), "verrouillée");
});

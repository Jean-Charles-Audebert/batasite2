/**
 * Tests des réparations : signalement (droits, questionnaire par pupitre), notifications de la Com' Instru,
 * e-mails en démo (jamais envoyés), prise en charge, affectation, résolution, statut « à réparer ».
 */
process.env.NODE_ENV = "test";
process.env.DEMO_MODE = "true";
process.env.DEMO_CODE = process.env.DEMO_CODE || "code-de-test";
process.env.JWT_ACCESS_SECRET = process.env.JWT_ACCESS_SECRET || "test-acces-secret";
process.env.JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || "test-refresh-secret";
if (process.env.TEST_DB_NAME) process.env.DB_NAME = process.env.TEST_DB_NAME;
process.env.DATA_DIR = require("path").join(__dirname, "fixtures-absent");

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

const idOf = async (persona) =>
  (await pool.query("SELECT id FROM users WHERE demo_persona = $1", [persona])).rows[0].id;

// Instrument principal en cours d'un profil
const primaryOf = async (persona) =>
  (
    await pool.query(
      `SELECT i.id, i.pupitre FROM instrument_assignments a JOIN instruments i ON i.id = a.instrument_id
        WHERE a.user_id = $1 AND a.end_date IS NULL AND a.is_primary`,
      [await idOf(persona)]
    )
  ).rows[0];

test("le questionnaire dépend du pupitre (basses : 2 questions, autres : 6)", async () => {
  const agent = await loginAs("membre");
  const { body } = await agent.get("/api/repairs/meta");
  assert.equal(body.questions.basse1.length, 2);
  assert.equal(body.questions.caixa.length, 6);
  assert.deepEqual(body.types.map((t) => t.key), ["peau", "lumieres", "autre"]);
});

test("un membre signale un problème sur son instrument : Com' Instru notifiée, e-mail en démo", async () => {
  const agent = await loginAs("membre"); // caixa
  const instrument = await primaryOf("membre");
  const res = await agent.post("/api/repairs").send({
    instrumentId: instrument.id,
    type: "lumieres",
    checklist: { batterie_chargee: "oui", panne_autre_module: "non", question_inventee: "oui" },
    description: "S'éteint après 5 minutes",
  });
  assert.equal(res.status, 201);
  const repair = res.body.repair;
  assert.equal(repair.status, "ouvert");
  assert.equal(repair.checklist.find((c) => c.key === "batterie_chargee").answer, "oui");
  assert.ok(!repair.checklist.some((c) => c.key === "question_inventee"), "questions hors questionnaire ignorées");

  // L'instrument passe « à réparer » (visible dans le profil du membre)
  const me = (await agent.get(`/api/members/${await idOf("membre")}`)).body.profile;
  assert.ok(me.instruments.find((i) => i.id === instrument.id).needsRepair);

  // Notifications : élu et suppléant de la Com' Instru, pas le bureau
  const notified = async (persona) =>
    (
      await pool.query("SELECT COUNT(*)::int AS n FROM notifications WHERE user_id = $1 AND link = $2", [
        await idOf(persona),
        `/reparations/${repair.id}`,
      ])
    ).rows[0].n;
  assert.equal(await notified("elu_instru"), 1);
  assert.equal(await notified("suppleant_instru"), 1);
  assert.equal(await notified("bureau"), 0);
  assert.equal(await notified("membre"), 0, "l'auteur n'est pas notifié");

  // E-mails : préférence par défaut « si non lue sous 2 h » -> différés ; jamais envoyés en démo
  const { rows: mails } = await pool.query(
    "SELECT status, subject, body_text FROM outbox_emails WHERE body_text LIKE $1",
    [`%/reparations/${repair.id}`]
  );
  assert.equal(mails.length, 2);
  assert.ok(mails.every((m) => m.status === "differe"));
  assert.match(mails[0].body_text, /batterie est-elle chargée \? Oui/);

  // L'élu voit sa notification et l'e-mail dans la boîte de démonstration
  const elu = await loginAs("elu_instru");
  const notifs = (await elu.get("/api/notifications")).body;
  assert.ok(notifs.unread >= 1);
  const inbox = (await elu.get("/api/notifications/demo-emails")).body.emails;
  assert.ok(inbox.some((e) => e.body.includes(`/reparations/${repair.id}`)));
});

test("un membre ne peut pas signaler sur l'instrument d'un autre", async () => {
  const agent = await loginAs("membre");
  const other = await primaryOf("meneur");
  const res = await agent.post("/api/repairs").send({ instrumentId: other.id, type: "peau" });
  assert.equal(res.status, 403);
});

test("« autre problème » exige une précision ; réponse invalide refusée", async () => {
  const agent = await loginAs("membre");
  const instrument = await primaryOf("membre");
  assert.equal((await agent.post("/api/repairs").send({ instrumentId: instrument.id, type: "autre" })).status, 400);
  const bad = await agent
    .post("/api/repairs")
    .send({ instrumentId: instrument.id, type: "lumieres", checklist: { batterie_chargee: "peut-être" } });
  assert.equal(bad.status, 400);
});

test("la liste des réparations est réservée aux responsables", async () => {
  assert.equal((await (await loginAs("membre")).get("/api/repairs")).status, 403);
  const meneur = await loginAs("meneur");
  const res = await meneur.get("/api/repairs?view=en_cours");
  assert.equal(res.status, 200);
  assert.ok(res.body.repairs.length > 0);
  assert.equal((await meneur.post(`/api/repairs/${res.body.repairs[0].id}/assign`).send({})).status, 403);
});

test("prise en charge, affectation à un autre, résolution : la tâche sort de la liste", async () => {
  const elu = await loginAs("elu_instru");
  const { body } = await elu.get("/api/repairs?view=a_prendre");
  const repair = body.repairs[0];

  const taken = await elu.post(`/api/repairs/${repair.id}/assign`).send({});
  assert.equal(taken.body.repair.status, "pris_en_charge");
  assert.equal(taken.body.repair.assignee.id, await idOf("elu_instru"));

  // Confier au suppléant : il est notifié
  const suppleantId = await idOf("suppleant_instru");
  const given = await elu.post(`/api/repairs/${repair.id}/assign`).send({ userId: suppleantId });
  assert.equal(given.body.repair.assignee.id, suppleantId);
  const { rows } = await pool.query(
    "SELECT COUNT(*)::int AS n FROM notifications WHERE user_id = $1 AND type = 'repair.assigned'",
    [suppleantId]
  );
  assert.equal(rows[0].n, 1);

  // On ne confie pas une réparation à quelqu'un hors Com' Instru
  const outsider = await elu.post(`/api/repairs/${repair.id}/assign`).send({ userId: await idOf("bureau") });
  assert.equal(outsider.status, 400);

  const suppleant = await loginAs("suppleant_instru");
  const mine = (await suppleant.get("/api/repairs?view=miennes")).body.repairs;
  assert.ok(mine.some((r) => r.id === repair.id));

  const done = await suppleant.post(`/api/repairs/${repair.id}/resolve`).send({ note: "Peau changée" });
  assert.equal(done.body.repair.status, "resolu");
  assert.equal(done.body.repair.resolutionNote, "Peau changée");
  assert.ok(!(await suppleant.get("/api/repairs?view=miennes")).body.repairs.some((r) => r.id === repair.id));
  assert.equal((await suppleant.post(`/api/repairs/${repair.id}/resolve`).send({})).status, 409);

  // Journal
  const { rows: log } = await pool.query(
    "SELECT action FROM audit_log WHERE target_type = 'repair' AND target_id = $1 ORDER BY id",
    [repair.id]
  );
  assert.deepEqual(log.map((l) => l.action), ["repair.assign", "repair.assign", "repair.resolve"]);
});

test("l'auteur suit son signalement ; un autre membre ne peut pas l'ouvrir", async () => {
  const agent = await loginAs("membre");
  const mine = (await agent.get("/api/repairs/mine")).body.repairs;
  assert.ok(mine.length >= 1);
  assert.equal((await agent.get(`/api/repairs/${mine[0].id}`)).status, 200);
  const { rows } = await pool.query("SELECT id FROM repair_requests WHERE reported_by <> $1 LIMIT 1", [
    await idOf("membre"),
  ]);
  assert.equal((await agent.get(`/api/repairs/${rows[0].id}`)).status, 403);
});

test("notifications : marquer comme lues", async () => {
  const agent = await loginAs("elu_instru");
  await agent.post("/api/notifications/read-all");
  assert.equal((await agent.get("/api/notifications/unread-count")).body.unread, 0);
});

// ------------------------------------------------------------------ Préférences de notification
const { releaseDeferred } = require("../src/notifications/service");

const reportBy = async (persona) => {
  const agent = await loginAs(persona);
  const instrument = await primaryOf(persona);
  return (await agent.post("/api/repairs").send({ instrumentId: instrument.id, type: "peau" })).body.repair;
};
const emailsFor = async (persona, repairId) =>
  (
    await pool.query("SELECT status FROM outbox_emails WHERE user_id = $1 AND body_text LIKE $2", [
      await idOf(persona),
      `%/reparations/${repairId}`,
    ])
  ).rows.map((r) => r.status);

test("préférences : visibles et modifiables seulement par le membre lui-même", async () => {
  const agent = await loginAs("suppleant_instru");
  const me = await idOf("suppleant_instru");
  assert.equal((await agent.get(`/api/members/${me}`)).body.profile.preferences.notifyEmail, "si_non_lu");
  assert.equal((await agent.patch("/api/members/me").send({ notifyEmail: "pigeon" })).status, 400);
  const other = await loginAs("membre");
  assert.equal((await other.get(`/api/members/${me}`)).body.profile.preferences, undefined);
});

test("préférence « toujours » : e-mail immédiat ; « jamais » : aucun e-mail", async () => {
  await (await loginAs("elu_instru")).patch("/api/members/me").send({ notifyEmail: "toujours" });
  await (await loginAs("suppleant_instru")).patch("/api/members/me").send({ notifyEmail: "jamais" });
  const repair = await reportBy("membre");
  assert.deepEqual(await emailsFor("elu_instru", repair.id), ["demo"]);
  assert.deepEqual(await emailsFor("suppleant_instru", repair.id), []);
  // la notification dans l'application arrive quand même
  const { rows } = await pool.query("SELECT COUNT(*)::int AS n FROM notifications WHERE user_id = $1 AND link = $2", [
    await idOf("suppleant_instru"),
    `/reparations/${repair.id}`,
  ]);
  assert.equal(rows[0].n, 1);
});

test("préférence « si non lue » : e-mail annulé si lue à temps, sinon libéré à l'échéance", async () => {
  await (await loginAs("elu_instru")).patch("/api/members/me").send({ notifyEmail: "si_non_lu" });
  await (await loginAs("suppleant_instru")).patch("/api/members/me").send({ notifyEmail: "si_non_lu" });
  const repair = await reportBy("membre");
  assert.deepEqual(await emailsFor("elu_instru", repair.id), ["differe"]);

  // L'élu lit sa notification ; le suppléant non. Puis l'échéance passe.
  const elu = await loginAs("elu_instru");
  const notif = (await elu.get("/api/notifications")).body.notifications.find((n) => n.link === `/reparations/${repair.id}`);
  await elu.post(`/api/notifications/${notif.id}/read`);
  await pool.query("UPDATE outbox_emails SET scheduled_at = now() - interval '1 minute' WHERE status = 'differe'");
  await releaseDeferred();

  assert.deepEqual(await emailsFor("elu_instru", repair.id), ["annule"]);
  assert.deepEqual(await emailsFor("suppleant_instru", repair.id), ["demo"], "en démo : prêt mais jamais envoyé");
});

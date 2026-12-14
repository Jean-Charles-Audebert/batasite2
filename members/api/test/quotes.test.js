/**
 * Tests des devis du Tour : lignes, numérotation, statuts, relances, droits.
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

test("un devis : brouillon modifiable, numéro de l'année, total des lignes ; contact et prestation du même client", async () => {
  const tour = await loginAs("elu_tour");
  const clients = (await tour.get("/api/tour/clients")).body.clients;
  const agence = clients.find((c) => c.name.startsWith("Agence"));
  const mairie = clients.find((c) => c.name.startsWith("Mairie"));
  const lines = [
    { label: "Déambulation (1 h)", quantity: 1, unitPrice: 250 },
    { label: "Kilomètres", quantity: 80, unitPrice: 0.4 },
  ];
  let res = await tour.post("/api/tour/devis").send({ clientId: agence.id, title: "Salon Exemple", lines, place: "" });
  assert.equal(res.status, 201);
  const quote = res.body;
  assert.match(quote.number, new RegExp(`^D-${new Date().getFullYear()}-\\d{4}$`));
  assert.deepEqual([quote.status, quote.total, quote.lines[1].amount, quote.place], ["brouillon", 282, 32, null]);
  assert.equal(
    (await tour.post("/api/tour/devis").send({ clientId: agence.id, title: "X", contactId: mairie.contact.id })).status,
    400,
  );

  res = await tour.patch(`/api/tour/devis/${quote.id}`).send({ lines: [lines[0]], clientId: mairie.id });
  assert.deepEqual([res.body.total, res.body.client.id, res.body.contact], [250, mairie.id, null]);
  const other = (await tour.post("/api/tour/devis").send({ clientId: agence.id, title: "Autre" })).body;
  assert.notEqual(other.number, quote.number);
  assert.equal((await tour.put(`/api/tour/devis/${other.id}/statut`).send({ status: "envoye" })).status, 400, "sans ligne");
  assert.equal((await tour.delete(`/api/tour/devis/${other.id}`)).status, 204);
  const third = (await tour.post("/api/tour/devis").send({ clientId: agence.id, title: "Encore" })).body;
  assert.notEqual(third.number, quote.number, "un numéro supprimé ne fait pas reprendre un numéro existant");
  await tour.delete(`/api/tour/devis/${quote.id}`);
  const fourth = (await tour.post("/api/tour/devis").send({ clientId: agence.id, title: "Dernier" })).body;
  assert.notEqual(fourth.number, third.number);
});

test("envoi, relances, acceptation ; un devis envoyé est figé ; le bureau consulte sans modifier", async () => {
  const tour = await loginAs("elu_tour");
  const agence = (await tour.get("/api/tour/clients?q=agence")).body.clients[0];
  const quote = (
    await tour
      .post("/api/tour/devis")
      .send({
        clientId: agence.id,
        title: "Gala",
        eventDay: "2027-06-12",
        lines: [{ label: "Show", quantity: 1, unitPrice: 400 }],
      })
  ).body;
  assert.equal(
    (await tour.put(`/api/tour/devis/${quote.id}/statut`).send({ status: "accepte" })).status,
    409,
    "brouillon -> accepté",
  );
  let res = await tour.put(`/api/tour/devis/${quote.id}/statut`).send({ status: "envoye" });
  assert.equal(res.body.status, "envoye");
  assert.equal(res.body.issuedOn, new Date().toISOString().slice(0, 10));
  assert.ok(res.body.validUntil > res.body.issuedOn);
  assert.equal(res.body.reminders.length, 1, "relance prévue à l'envoi");
  assert.equal((await tour.patch(`/api/tour/devis/${quote.id}`).send({ title: "Gala 2" })).status, 409);
  assert.equal((await tour.delete(`/api/tour/devis/${quote.id}`)).status, 409);

  res = await tour.post(`/api/tour/devis/${quote.id}/relances`).send({ dueOn: "2020-01-01", note: "Appeler la régie" });
  const late = res.body.reminders.find((r) => r.note === "Appeler la régie");
  const list = (await tour.get("/api/tour/devis")).body;
  assert.ok(list.dueReminders.some((r) => r.id === late.id && r.quote.id === quote.id));
  assert.ok(list.quotes.some((q) => q.id === quote.id && q.total === 400));
  res = await tour.put(`/api/tour/devis/${quote.id}/relances/${late.id}`).send({ done: true });
  assert.ok(res.body.reminders.find((r) => r.id === late.id).doneAt);

  const bureau = await loginAs("bureau");
  assert.equal((await bureau.get(`/api/tour/devis/${quote.id}`)).status, 200);
  assert.equal((await bureau.put(`/api/tour/devis/${quote.id}/statut`).send({ status: "accepte" })).status, 403);

  res = await tour.put(`/api/tour/devis/${quote.id}/statut`).send({ status: "brouillon" });
  assert.deepEqual(
    [res.body.issuedOn, res.body.reminders.filter((r) => !r.doneAt).length],
    [null, 0],
    "brouillon : plus de relance en attente",
  );
  res = await tour.put(`/api/tour/devis/${quote.id}/statut`).send({ status: "envoye" });
  assert.equal(res.body.reminders.filter((r) => !r.doneAt).length, 1);
  res = await tour.put(`/api/tour/devis/${quote.id}/statut`).send({ status: "accepte" });
  assert.equal(res.body.decidedOn, new Date().toISOString().slice(0, 10));
  assert.ok(
    res.body.reminders.every((r) => r.doneAt),
    "plus de relance après la décision",
  );
  assert.equal((await (await loginAs("membre")).get("/api/tour/devis")).status, 403);

  // Démo : un devis par statut, dont un envoyé à relancer
  const demo = (await tour.get("/api/tour/devis")).body;
  for (const s of ["brouillon", "envoye", "accepte", "refuse"])
    assert.ok(
      demo.quotes.some((q) => q.status === s),
      s,
    );
});

test("devis en PDF avec les coordonnées de l'association ; coordonnées modifiables par la Com' Tour seulement", async () => {
  const tour = await loginAs("elu_tour");
  const [sent] = (await tour.get("/api/tour/devis?statut=envoye")).body.quotes;
  const res = await tour
    .get(`/api/tour/devis/${sent.id}/pdf`)
    .buffer(true)
    .parse((r, done) => {
      const chunks = [];
      r.on("data", (c) => chunks.push(c));
      r.on("end", () => done(null, Buffer.concat(chunks)));
    });
  assert.equal(res.status, 200);
  assert.match(res.headers["content-type"], /application\/pdf/);
  assert.match(res.headers["content-disposition"], new RegExp(`${sent.number}\\.pdf`));
  assert.equal(res.body.subarray(0, 5).toString(), "%PDF-");

  const org = (await tour.get("/api/tour/association")).body;
  assert.equal(org.name, "Batala Démo");
  const bureau = await loginAs("bureau");
  assert.equal((await bureau.patch("/api/tour/association").send({ phone: "05 11 11 11 11" })).status, 403);
  assert.equal((await tour.patch("/api/tour/association").send({ siret: "abc" })).status, 400);
  const saved = (await tour.patch("/api/tour/association").send({ phone: "05 11 11 11 11", website: "" })).body;
  assert.deepEqual([saved.phone, saved.website, saved.name], ["05 11 11 11 11", null, "Batala Démo"]);
  assert.equal((await (await loginAs("membre")).get(`/api/tour/devis/${sent.id}/pdf`)).status, 403);
});

test("décision reportée dans l'agenda : confirmée, créée, sans suite ; annuler la décision rétablit la prestation", async () => {
  const tour = await loginAs("elu_tour");
  const eventOf = async (id) => (await tour.get(`/api/events/${id}`)).body.event;

  // Devis envoyé rattaché à une prestation « à confirmer » : l'accepter la confirme et reporte le cachet
  const sent = (await tour.get("/api/tour/devis?statut=envoye")).body.quotes.find((q) => q.event);
  assert.equal((await eventOf(sent.event.id)).status, "a_confirmer");
  let res = await tour.put(`/api/tour/devis/${sent.id}/statut`).send({ status: "accepte" });
  assert.equal(res.body.event.status, "confirme");
  assert.equal((await eventOf(sent.event.id)).feeAmount, sent.total);
  res = await tour.put(`/api/tour/devis/${sent.id}/statut`).send({ status: "envoye" });
  assert.equal(res.body.event.status, "a_confirmer", "annuler l'acceptation");

  // Refusé : la prestation encore à confirmer passe sans suite, et revient si on annule le refus
  res = await tour.put(`/api/tour/devis/${sent.id}/statut`).send({ status: "refuse" });
  assert.equal(res.body.event.status, "sans_suite");
  res = await tour.put(`/api/tour/devis/${sent.id}/statut`).send({ status: "envoye" });
  assert.equal(res.body.event.status, "a_confirmer");

  // Sans prestation : il faut une date ; l'acceptation crée la prestation confirmée et prévient les membres
  const mairie = (await tour.get("/api/tour/clients?q=mairie")).body.clients[0];
  const line = { label: "Déambulation", quantity: 1, unitPrice: 300 };
  const quote = (
    await tour
      .post("/api/tour/devis")
      .send({ clientId: mairie.id, contactId: mairie.contact.id, title: "Fête du port", lines: [line] })
  ).body;
  await tour.put(`/api/tour/devis/${quote.id}/statut`).send({ status: "envoye" });
  assert.equal(
    (await tour.put(`/api/tour/devis/${quote.id}/statut`).send({ status: "accepte" })).status,
    400,
    "date prévue manquante",
  );
  await tour.put(`/api/tour/devis/${quote.id}/statut`).send({ status: "brouillon" });
  await tour.patch(`/api/tour/devis/${quote.id}`).send({ eventDay: "2027-07-14", place: "Quai Exemple" });
  await tour.put(`/api/tour/devis/${quote.id}/statut`).send({ status: "envoye" });
  res = await tour.put(`/api/tour/devis/${quote.id}/statut`).send({ status: "accepte" });
  assert.equal(res.status, 200);
  const event = await eventOf(res.body.event.id);
  assert.deepEqual(
    [event.kind, event.title, event.status, event.place, event.client.id, event.organizer.id, event.feeAmount],
    ["prestation", "Fête du port", "confirme", "Quai Exemple", mairie.id, mairie.contact.id, 300],
  );
  const { rows } = await pool.query("SELECT count(*)::int AS n FROM notifications WHERE type = 'event.new' AND link = $1", [
    `/agenda/${event.id}`,
  ]);
  assert.ok(rows[0].n > 0, "membres prévenus");
  res = await tour.put(`/api/tour/devis/${quote.id}/statut`).send({ status: "envoye" });
  assert.deepEqual([res.body.event.id, res.body.event.status], [event.id, "a_confirmer"], "prestation gardée, à confirmer");
});

test("prestation créée depuis un devis : « à compléter » pour le bureau jusqu'à sa première modification", async () => {
  const tour = await loginAs("elu_tour");
  const mairie = (await tour.get("/api/tour/clients?q=mairie")).body.clients[0];
  const quote = (
    await tour.post("/api/tour/devis").send({
      clientId: mairie.id,
      contactId: mairie.contact.id,
      title: "Fête des voiles",
      eventDay: "2027-08-20",
      place: "Quai Exemple",
      lines: [{ label: "Déambulation", quantity: 1, unitPrice: 250 }],
    })
  ).body;
  await tour.put(`/api/tour/devis/${quote.id}/statut`).send({ status: "envoye" });
  const eventId = (await tour.put(`/api/tour/devis/${quote.id}/statut`).send({ status: "accepte" })).body.event.id;

  const bureau = await loginAs("bureau");
  assert.equal((await bureau.get(`/api/events/${eventId}`)).body.event.detailsPending, true);
  const details = async () => (await bureau.get("/api/admin/tableau-de-bord")).body.todo.find((t) => t.key === "details");
  const before = await details();
  assert.ok(before.count >= 2 && before.to === "/agenda", "celle de la démo et celle-ci : la liste de l'agenda");
  assert.equal((await bureau.patch(`/api/events/${eventId}`).send({ meetingTime: "13:30" })).status, 200);
  assert.equal((await bureau.get(`/api/events/${eventId}`)).body.event.detailsPending, false);
  assert.equal((await details()).count, before.count - 1);

  // Une seule restante : le lien ouvre sa fiche
  await pool.query("UPDATE events SET details_pending = (title = 'Fête du nautisme')");
  const id = (await pool.query("SELECT id FROM events WHERE title = 'Fête du nautisme'")).rows[0].id;
  assert.equal((await details()).to, `/agenda/${id}`);
});

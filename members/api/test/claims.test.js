/**
 * Tests des défraiements : demandes des membres présents, barème kilométrique, justificatifs, droits.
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

const prestation = async (when) => {
  const { rows } = await pool.query(
    `SELECT id FROM events WHERE kind = 'prestation' AND status = 'confirme' AND starts_at ${when} now() ORDER BY starts_at LIMIT 1`,
  );
  return rows[0].id;
};

test("un membre présent demande un trajet (barème du véhicule) ou un frais, et ne voit que ses demandes", async () => {
  const membre = await loginAs("membre");
  let res = await membre.get("/api/defraiements");
  assert.equal(res.status, 200);
  const mine = res.body.claims;
  assert.ok(mine.length >= 2 && mine.every((c) => c.member.name === mine[0].member.name));
  const car = res.body.vehicleTypes.find((v) => v.minPassengers === 3);
  const eventId = mine[0].event.id;

  const trip = { eventId, kind: "trajet", vehicleTypeId: car.id, distanceKm: 50 };
  assert.equal((await membre.post("/api/defraiements").send({ ...trip, passengers: 2 })).status, 400);
  res = await membre.post("/api/defraiements").send({ ...trip, passengers: 3, amount: 999 });
  assert.equal(res.status, 400, "le montant d'un trajet est calculé, jamais saisi");
  res = await membre.post("/api/defraiements").send({ ...trip, passengers: 3 });
  assert.equal(res.status, 201);
  assert.deepEqual([res.body.amount, res.body.ratePerKm, res.body.status], [12.5, car.ratePerKm, "demandee"]);
  const claim = res.body;

  assert.equal((await membre.post("/api/defraiements").send({ eventId, kind: "frais", amount: 5 })).status, 400);
  assert.equal(
    (await membre.post("/api/defraiements").send({ eventId: await prestation(">"), kind: "frais", label: "Péage", amount: 5 }))
      .status,
    409,
  );

  // Modification, justificatif, retrait ; personne d'autre n'y touche
  res = await membre.put(`/api/defraiements/${claim.id}`).send({ kind: "frais", label: "Essence", amount: 30.5 });
  assert.deepEqual([res.body.kind, res.body.amount, res.body.vehicle], ["frais", 30.5, null]);
  const pdf = Buffer.from("%PDF-1.4\n%fictif\n");
  res = await membre
    .post(`/api/defraiements/${claim.id}/justificatifs`)
    .attach("fichier", pdf, { filename: "ticket.pdf", contentType: "application/pdf" });
  assert.equal(res.status, 201);
  const file = res.body.attachments[0];
  const bureau = await loginAs("bureau");
  assert.equal((await bureau.get(`/api/defraiements/${claim.id}/justificatifs/${file.id}`)).status, 200);
  assert.equal((await bureau.delete(`/api/defraiements/${claim.id}`)).status, 404);
  const all = (await bureau.get(`/api/defraiements?evenement=${eventId}`)).body.claims;
  assert.ok(all.length > mine.length && all.some((c) => c.id === claim.id));
  const other = all.find((c) => c.member.name !== claim.member.name);
  assert.equal((await membre.get(`/api/defraiements/${other.id}/justificatifs/1`)).status, 404);

  assert.equal((await membre.delete(`/api/defraiements/${claim.id}`)).status, 204);
  assert.equal((await membre.get(`/api/defraiements/${claim.id}/justificatifs/${file.id}`)).status, 404);
});

test("seuls les présents demandent ; une demande traitée ne se modifie plus ; la trésorerie règle le barème", async () => {
  const eventId = await prestation("<");
  const { rows } = await pool.query("SELECT id FROM users WHERE demo_persona = 'meneur'");
  await pool.query("DELETE FROM event_responses WHERE event_id = $1 AND user_id = $2", [eventId, rows[0].id]);
  const meneur = await loginAs("meneur");
  assert.equal(
    (await meneur.post("/api/defraiements").send({ eventId, kind: "frais", label: "Parking", amount: 4 })).status,
    403,
  );

  const membre = await loginAs("membre");
  const claim = (await membre.get("/api/defraiements")).body.claims[0];
  await pool.query("UPDATE expense_claims SET status = 'validee' WHERE id = $1", [claim.id]);
  assert.equal((await membre.delete(`/api/defraiements/${claim.id}`)).status, 409);
  await pool.query("UPDATE expense_claims SET status = 'demandee' WHERE id = $1", [claim.id]);

  const tresorerie = await loginAs("elu_tresorerie");
  let res = await tresorerie.post("/api/tresorerie/vehicules").send({ label: "Minibus", ratePerKm: 0.3, minPassengers: 6 });
  assert.equal(res.status, 201);
  const minibus = res.body.vehicleTypes.find((v) => v.label === "Minibus");
  res = await tresorerie.patch(`/api/tresorerie/vehicules/${minibus.id}`).send({ archived: true });
  assert.equal(res.body.vehicleTypes.find((v) => v.id === minibus.id).archived, true);
  assert.equal(
    (await (await loginAs("bureau")).post("/api/tresorerie/vehicules").send({ label: "Vélo", ratePerKm: 0.1 })).status,
    403,
  );
  res = await membre
    .post("/api/defraiements")
    .send({ eventId, kind: "trajet", vehicleTypeId: minibus.id, distanceKm: 10, passengers: 6 });
  assert.equal(res.status, 400, "véhicule archivé");
});

test("la trésorerie valide (dépense prévue avec les justificatifs), refuse avec un motif ou rouvre ; solde par prestation", async () => {
  const membre = await loginAs("membre");
  const toll = (await membre.get("/api/defraiements")).body.claims.find((c) => c.attachments.length);
  const eventId = toll.event.id;
  const tresorerie = await loginAs("elu_tresorerie");
  const year = (await tresorerie.get("/api/tresorerie/referentiel")).body.fiscalYear.current;
  const balance = async () =>
    (await tresorerie.get(`/api/tresorerie/prestations?exercice=${year}`)).body.prestations.find((p) => p.id === eventId);
  const before = await balance();

  assert.equal((await (await loginAs("bureau")).post(`/api/defraiements/${toll.id}/validation`).send({})).status, 403);
  let res = await tresorerie.post(`/api/defraiements/${toll.id}/validation`).send({});
  assert.equal(res.status, 200);
  assert.equal(res.body.status, "validee");
  const entry = (await tresorerie.get(`/api/tresorerie/ecritures/${res.body.entryId}`)).body;
  assert.deepEqual(
    [entry.kind, entry.status, entry.amount, entry.event.id, entry.claimId, entry.attachments.length],
    ["depense", "prevue", toll.amount, eventId, toll.id, 1],
  );
  const filtered = (await tresorerie.get(`/api/tresorerie/ecritures?exercice=${year}&prestation=${eventId}`)).body.entries;
  assert.ok(filtered.some((e) => e.id === entry.id));
  assert.equal((await tresorerie.delete(`/api/tresorerie/ecritures/${entry.id}`)).status, 409);
  assert.equal((await membre.delete(`/api/defraiements/${toll.id}`)).status, 409);
  const after = await balance();
  assert.equal(after.depenses.prevue, Math.round((before.depenses.prevue + toll.amount) * 100) / 100);
  assert.equal(after.pendingClaims.count, before.pendingClaims.count - 1);
  const { rows } = await pool.query("SELECT count(*)::int AS n FROM notifications WHERE type = 'expense_claim.decision'");
  assert.ok(rows[0].n >= 1);

  // Une dépense réglée bloque la réouverture ; une fois le règlement annulé, la dépense disparaît
  const ref = (await tresorerie.get("/api/tresorerie/referentiel")).body;
  await tresorerie
    .put(`/api/tresorerie/ecritures/${entry.id}/reglement`)
    .send({ paidOn: entry.dueOn, paymentMethodId: ref.paymentMethods[0].id });
  assert.equal((await tresorerie.delete(`/api/defraiements/${toll.id}/decision`)).status, 409);
  assert.equal((await tresorerie.delete(`/api/tresorerie/ecritures/${entry.id}/reglement`)).status, 200);
  res = await tresorerie.delete(`/api/defraiements/${toll.id}/decision`);
  assert.deepEqual([res.body.status, res.body.entryId, res.body.attachments.length], ["demandee", null, 1]);
  assert.equal((await tresorerie.get(`/api/tresorerie/ecritures/${entry.id}`)).status, 404);

  assert.equal((await tresorerie.post(`/api/defraiements/${toll.id}/refus`).send({})).status, 400);
  res = await tresorerie.post(`/api/defraiements/${toll.id}/refus`).send({ note: "Ticket illisible" });
  assert.deepEqual([res.body.status, res.body.decisionNote], ["refusee", "Ticket illisible"]);
  assert.equal((await tresorerie.post(`/api/defraiements/${toll.id}/validation`).send({})).status, 409);
  await tresorerie.delete(`/api/defraiements/${toll.id}/decision`);

  // Une écriture se rattache à une prestation, pas à un autre événement
  const { rows: other } = await pool.query("SELECT id FROM events WHERE kind <> 'prestation' LIMIT 1");
  const entryBody = { kind: "recette", label: "Buvette", amount: 50, dueOn: entry.dueOn };
  assert.equal((await tresorerie.post("/api/tresorerie/ecritures").send({ ...entryBody, eventId: other[0].id })).status, 400);
  res = await tresorerie.post("/api/tresorerie/ecritures").send({ ...entryBody, eventId });
  assert.equal(res.body.event.id, eventId);
  await tresorerie.delete(`/api/tresorerie/ecritures/${res.body.id}`);
});

/**
 * Tests des réponses aux événements : présent ou absent, pupitre joué, comptes par pupitre.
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

// Prestation dont les réponses ne sont pas encore closes (J-14)
const unlocked = (e) => !e.locksAt || new Date(e.locksAt) > new Date();

const upcoming = async (agent, pred = () => true) =>
  (await agent.get("/api/events")).body.events.filter((e) => e.status === "confirme" && pred(e));

test("aucune réponse par défaut ; le membre répond présent avec son pupitre habituel", async () => {
  const agent = await loginAs("membre");
  const [event] = await upcoming(agent, (e) => e.kind === "repetition");
  assert.equal(event.responses.mine, null);

  const before = (await agent.get(`/api/events/${event.id}`)).body;
  assert.equal(before.responses.mine, null);
  const res = await agent.put(`/api/events/${event.id}/reponse`).send({ answer: "present" });
  assert.equal(res.status, 200);
  assert.equal(res.body.responses.mine.answer, "present");
  assert.equal(res.body.responses.mine.pupitre, before.responses.myPupitre);
  assert.equal(res.body.responses.present.length, before.responses.present.length + 1);
  const pupitre = before.responses.myPupitre;
  if (pupitre) assert.equal(res.body.responses.byPupitre[pupitre], before.responses.byPupitre[pupitre] + 1);

  const listed = (await upcoming(agent)).find((e) => e.id === event.id);
  assert.equal(listed.responses.mine, "present");
});

test("changer de pupitre pour un événement, répondre absent, retirer sa réponse", async () => {
  const agent = await loginAs("membre");
  const [event] = await upcoming(agent, (e) => e.kind === "prestation" && unlocked(e));
  let r = (await agent.put(`/api/events/${event.id}/reponse`).send({ answer: "present", pupitre: "dobra", comment: "En retard de 10 min" })).body.responses;
  assert.equal(r.mine.pupitre, "dobra");
  assert.equal(r.mine.comment, "En retard de 10 min");

  r = (await agent.put(`/api/events/${event.id}/reponse`).send({ answer: "absent", pupitre: "dobra" })).body.responses;
  assert.equal(r.mine.answer, "absent");
  assert.equal(r.mine.pupitre, null, "pas de pupitre pour une absence");

  r = (await agent.delete(`/api/events/${event.id}/reponse`)).body.responses;
  assert.equal(r.mine, null);
});

test("pas de réponse à un événement annulé ou passé ; validation", async () => {
  const agent = await loginAs("membre");
  const all = (await agent.get("/api/events")).body.events;
  const cancelled = all.find((e) => e.status === "annule");
  assert.equal((await agent.put(`/api/events/${cancelled.id}/reponse`).send({ answer: "present" })).status, 409);
  const past = (await agent.get("/api/events?passes=1")).body.events[0];
  assert.equal((await agent.put(`/api/events/${past.id}/reponse`).send({ answer: "absent" })).status, 409);
  const id = all.find((e) => e.status === "confirme").id;
  assert.equal((await agent.put(`/api/events/${id}/reponse`).send({ answer: "peut-être" })).status, 400);
  assert.equal((await agent.put(`/api/events/${id}/reponse`).send({ answer: "present", pupitre: "triangle" })).status, 400);
  assert.equal((await agent.put("/api/events/999999/reponse").send({ answer: "present" })).status, 404);
});

test("tout le monde voit qui vient et les comptes par pupitre", async () => {
  const agent = await loginAs("meneur");
  const [event] = await upcoming(agent, (e) => e.responses.present > 0);
  const { responses } = (await agent.get(`/api/events/${event.id}`)).body;
  // Le résumé de l'agenda compte tous les présents, accompagnants compris
  assert.equal(responses.present.length + responses.accompanists.length, event.responses.present);
  assert.equal(responses.absent.length, event.responses.absent);
  const counted = Object.values(responses.byPupitre).reduce((a, b) => a + b, 0);
  assert.equal(counted, responses.present.filter((p) => p.pupitre).length);
});

test("prestation : accompagner sans jouer ; pas d'accompagnant pour une répétition", async () => {
  const agent = await loginAs("membre");
  const [presta] = await upcoming(agent, (e) => e.kind === "prestation" && unlocked(e));
  assert.equal(presta.accompanistsWanted, 4);
  let r = (await agent.put(`/api/events/${presta.id}/reponse`).send({ answer: "present", accompanies: true, pupitre: "caixa" })).body.responses;
  assert.equal(r.mine.accompanies, true);
  assert.equal(r.mine.pupitre, null, "un accompagnant ne joue pas");
  const me = r.accompanists.find((p) => p.accompanies);
  assert.ok(me);
  assert.ok(!r.present.some((p) => p.userId === me.userId), "pas compté parmi les joueurs");

  const [repet] = await upcoming(agent, (e) => e.kind === "repetition");
  r = (await agent.put(`/api/events/${repet.id}/reponse`).send({ answer: "present", accompanies: true })).body.responses;
  assert.equal(r.mine.accompanies, false);
  await agent.delete(`/api/events/${repet.id}/reponse`);
  await agent.delete(`/api/events/${presta.id}/reponse`);
});

test("invités extérieurs : un membre en ajoute et retire les siens ; un meneur retire tout", async () => {
  const membre = await loginAs("membre");
  const [presta] = await upcoming(membre, (e) => e.kind === "prestation" && unlocked(e));
  let res = await membre.post(`/api/events/${presta.id}/invites`).send({ name: "Bob, ami d'Angèle" });
  assert.equal(res.status, 200);
  const bob = res.body.responses.guests.find((g) => g.name === "Bob, ami d'Angèle");
  assert.ok(bob.addedBy.displayName);

  const other = res.body.responses.guests.find((g) => g.id !== bob.id);
  assert.ok(other, "invité de démo ajouté par un autre membre");
  assert.equal((await membre.delete(`/api/events/${presta.id}/invites/${other.id}`)).status, 403);
  assert.equal((await membre.delete(`/api/events/${presta.id}/invites/${bob.id}`)).status, 200);
  assert.equal((await (await loginAs("meneur")).delete(`/api/events/${presta.id}/invites/${other.id}`)).status, 200);

  const [repet] = await upcoming(membre, (e) => e.kind === "repetition");
  assert.equal((await membre.post(`/api/events/${repet.id}/invites`).send({ name: "Zoé" })).status, 409);
  assert.equal((await membre.post(`/api/events/${presta.id}/invites`).send({ name: " " })).status, 400);
});

test("le nombre d'accompagnants souhaités se règle sur l'événement", async () => {
  const meneur = await loginAs("meneur");
  const [presta] = await upcoming(meneur, (e) => e.kind === "prestation" && unlocked(e));
  const res = await meneur.patch(`/api/events/${presta.id}`).send({ accompanistsWanted: 6 });
  assert.equal(res.body.event.accompanistsWanted, 6);
  assert.equal((await meneur.patch(`/api/events/${presta.id}`).send({ accompanistsWanted: -1 })).status, 400);
});

test("un meneur corrige les présences, même après l'événement ou le verrou, sans toucher au commentaire", async () => {
  const meneur = await loginAs("meneur");
  const membre = await loginAs("membre");
  const membreId = (await membre.get("/api/auth/me")).body.member.id;
  const past = (await meneur.get("/api/events?passes=1")).body.events.find((e) => e.status === "confirme" && e.kind === "repetition");

  let r = (await meneur.put(`/api/events/${past.id}/reponses/${membreId}`).send({ answer: "present", pupitre: "caixa" })).body.responses;
  assert.equal(r.present.find((p) => p.userId === membreId).pupitre, "caixa");
  r = (await meneur.put(`/api/events/${past.id}/reponses/${membreId}`).send({ answer: "absent" })).body.responses;
  assert.ok(r.absent.some((p) => p.userId === membreId));
  r = (await meneur.put(`/api/events/${past.id}/reponses/${membreId}`).send({ answer: null })).body.responses;
  assert.ok(![...r.present, ...r.absent].some((p) => p.userId === membreId), "réponse effacée");

  const [open] = await upcoming(membre, (e) => e.kind === "prestation" && unlocked(e));
  await membre.put(`/api/events/${open.id}/reponse`).send({ answer: "present", comment: "Je covoiture" });
  r = (await meneur.put(`/api/events/${open.id}/reponses/${membreId}`).send({ answer: "present", accompanies: true })).body.responses;
  const corrected = r.accompanists.find((p) => p.userId === membreId);
  assert.equal(corrected.comment, "Je covoiture", "commentaire du membre conservé");
  await membre.delete(`/api/events/${open.id}/reponse`);
});

test("correction des présences : réservée aux responsables ; membre et événement valides", async () => {
  const meneur = await loginAs("meneur");
  const membre = await loginAs("membre");
  const membreId = (await membre.get("/api/auth/me")).body.member.id;
  const all = (await meneur.get("/api/events")).body.events;
  const id = all.find((e) => e.status === "confirme").id;
  assert.equal((await membre.put(`/api/events/${id}/reponses/${membreId}`).send({ answer: "present" })).status, 403);
  assert.equal((await meneur.put(`/api/events/${id}/reponses/999999`).send({ answer: "present" })).status, 404);
  assert.equal((await meneur.put(`/api/events/${id}/reponses/${membreId}`).send({ answer: "peut-être" })).status, 400);
  const cancelled = all.find((e) => e.status === "annule");
  assert.equal((await meneur.put(`/api/events/${cancelled.id}/reponses/${membreId}`).send({ answer: "present" })).status, 409);
});

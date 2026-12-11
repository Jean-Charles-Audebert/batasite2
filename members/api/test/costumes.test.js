/**
 * Tests des costumes : collections, pièces et stock par taille.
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

const sizes = (piece) => piece.stock.map((s) => `${s.size}:${s.quantity}`).join(" ");

test("tout membre consulte les collections ; seule la commission Costume les modifie", async () => {
  const membre = await loginAs("membre");
  const list = (await membre.get("/api/costumes")).body;
  assert.ok(list.collections.length >= 3);
  const costume = list.collections.find((c) => c.name === "Costume 2026");
  assert.equal(costume.variants.length, 8, "4 groupes de pupitres, femmes et hommes");
  assert.ok(costume.variants.includes("Basses · Femmes"));
  assert.ok(costume.photoUrl && costume.total === 40, "20 costumes complets (haut et bas)");
  assert.equal((await membre.get(`/api/costumes/${costume.id}`)).body.collection.pieces.length, 16);
  assert.ok(list.collections.some((c) => c.name === "Costume 2020") && list.collections.some((c) => c.name === "Tenues communes"));
  assert.equal((await membre.post("/api/costumes").send({ name: "Pirate" })).status, 403);
  assert.equal((await membre.put(`/api/costumes/pieces/1/stock`).send({ sizes: [] })).status, 403);
});

test("la commission Costume crée une collection, ses pièces et leur stock", async () => {
  const costume = await loginAs("elu_costume");
  const created = await costume.post("/api/costumes").send({ name: "Pirate", description: "" });
  assert.equal(created.status, 201);
  const { id } = created.body.collection;
  assert.equal(created.body.collection.description, null);
  assert.equal((await costume.post("/api/costumes").send({ name: "Pirate" })).status, 409);

  let res = await costume.post(`/api/costumes/${id}/pieces`).send({ name: "Gilet", part: "haut", variant: "Filles" });
  assert.equal(res.status, 201);
  assert.equal((await costume.post(`/api/costumes/${id}/pieces`).send({ name: "gilet", part: "haut", variant: "filles" })).status, 409);
  res = await costume.post(`/api/costumes/${id}/pieces`).send({ name: "Gilet", part: "haut", variant: "Garçons" });
  const piece = res.body.collection.pieces.find((p) => p.variant === "Filles");

  res = await costume.put(`/api/costumes/pieces/${piece.id}/stock`).send({
    sizes: [
      { size: "xl", quantity: 2 },
      { size: "38", quantity: 1 },
      { size: "S", quantity: 3 },
      { size: "s", quantity: 1 },
      { size: "M", quantity: 0 },
    ],
  });
  const saved = res.body.collection.pieces.find((p) => p.id === piece.id);
  assert.equal(sizes(saved), "S:4 XL:2 38:1", "tailles fusionnées, triées, quantité nulle retirée");
  assert.equal(saved.total, 7);
  assert.deepEqual(res.body.collection.variants, ["Filles", "Garçons"]);

  res = await costume.patch(`/api/costumes/${id}`).send({ retired: true, description: "Pour le carnaval des enfants" });
  assert.equal(res.body.collection.retired, true);
  assert.equal(res.body.collection.description, "Pour le carnaval des enfants");
  res = await costume.delete(`/api/costumes/pieces/${piece.id}`);
  assert.equal(res.body.collection.pieces.length, 1);
  assert.equal((await costume.delete(`/api/costumes/${id}`)).status, 204);
  assert.equal((await costume.get(`/api/costumes/${id}`)).status, 404);
});

test("la commission habille un membre d'après son profil, dans la limite du stock, puis note le retour", async () => {
  const costume = await loginAs("elu_costume");
  const membre = await loginAs("membre");
  await membre.patch("/api/members/me").send({ costumeTopSize: "M" });
  const people = (await membre.get("/api/members")).body.members;
  const camille = people.find((m) => m.displayName === "Camille D.");
  const baguette = people.find((m) => m.displayName === "Baguette");

  const { id } = (await costume.post("/api/costumes").send({ name: "Samba" })).body.collection;
  await costume.post(`/api/costumes/${id}/pieces`).send({ name: "Veste", part: "haut" });
  let { collection } = (await costume.post(`/api/costumes/${id}/pieces`).send({ name: "Chapeau", part: "accessoire" })).body;
  const [veste, chapeau] = ["Veste", "Chapeau"].map((n) => collection.pieces.find((p) => p.name === n));
  await costume.put(`/api/costumes/pieces/${veste.id}/stock`).send({ sizes: [{ size: "M", quantity: 1 }, { size: "L", quantity: 2 }] });
  await costume.put(`/api/costumes/pieces/${chapeau.id}/stock`).send({ sizes: [{ size: "Unique", quantity: 3 }] });

  assert.equal((await membre.get(`/api/costumes/${id}/suggestion?userId=${camille.id}`)).status, 403);
  const suggestion = (await costume.get(`/api/costumes/${id}/suggestion?userId=${camille.id}`)).body;
  assert.deepEqual(
    suggestion.pieces.map((p) => `${p.name}:${p.suggestedSize}`),
    ["Veste:M", "Chapeau:UNIQUE"],
    "taille du profil, taille unique d'office"
  );

  const items = suggestion.pieces.map((p) => ({ pieceId: p.id, size: p.suggestedSize }));
  const res = await costume.post(`/api/costumes/${id}/attributions`).send({ userId: camille.id, items });
  assert.equal(res.status, 201);
  assert.equal(res.body.collection.pieces.find((p) => p.id === veste.id).stock.find((s) => s.size === "M").available, 0);
  const notes = (await membre.get("/api/notifications")).body.notifications;
  assert.ok(notes.some((n) => n.title.startsWith("Costume Samba")), "le membre est prévenu");

  const again = await costume.post(`/api/costumes/${id}/attributions`).send({ userId: baguette.id, items: [{ pieceId: veste.id, size: "M" }] });
  assert.equal(again.status, 409, "plus de M disponible");
  const twice = await costume.post(`/api/costumes/${id}/attributions`).send({ userId: camille.id, items: [{ pieceId: veste.id, size: "L" }] });
  assert.equal(twice.status, 409, "déjà une veste");

  const list = (await membre.get(`/api/costumes/${id}/attributions`)).body.assignments;
  assert.equal(list.length, 2);
  const vesteOut = list.find((a) => a.piece.id === veste.id);
  assert.equal((await costume.post(`/api/costumes/attributions/${vesteOut.id}/retour`)).status, 200);
  assert.equal((await costume.post(`/api/costumes/attributions/${vesteOut.id}/retour`)).status, 409);
  collection = (await costume.get(`/api/costumes/${id}`)).body.collection;
  assert.equal(collection.pieces.find((p) => p.id === veste.id).available, 3, "la veste rendue revient au stock");
  assert.equal((await costume.delete(`/api/costumes/${id}`)).status, 409, "collection déjà portée : on la retire");
});

test("un prêt ponctuel, même à l'extérieur, sort les pièces du stock jusqu'à leur retour", async () => {
  const costume = await loginAs("elu_costume");
  const membre = await loginAs("membre");
  const { id } = (await costume.post("/api/costumes").send({ name: "Pirates" })).body.collection;
  const { collection } = (await costume.post(`/api/costumes/${id}/pieces`).send({ name: "Bandeau", part: "accessoire" })).body;
  const bandeau = collection.pieces[0];
  await costume.put(`/api/costumes/pieces/${bandeau.id}/stock`).send({ sizes: [{ size: "Unique", quantity: 5 }] });
  const event = (await membre.get("/api/events")).body.events[0];
  const dueOn = new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10);
  const loan = { borrowerName: "École de cirque", eventId: event.id, reason: "Spectacle de fin d'année", dueOn };

  assert.equal((await membre.post("/api/costumes/prets").send({ ...loan, items: [{ pieceId: bandeau.id, size: "UNIQUE", quantity: 1 }] })).status, 403);
  assert.equal((await costume.post("/api/costumes/prets").send({ ...loan, borrowerName: "", items: [{ pieceId: bandeau.id, size: "UNIQUE", quantity: 1 }] })).status, 400);
  const tooMany = await costume.post("/api/costumes/prets").send({ ...loan, items: [{ pieceId: bandeau.id, size: "unique", quantity: 6 }] });
  assert.equal(tooMany.status, 409);
  assert.match(tooMany.body.error, /5 disponible/);

  const created = await costume.post("/api/costumes/prets").send({ ...loan, items: [{ pieceId: bandeau.id, size: "unique", quantity: 4 }] });
  assert.equal(created.status, 201);
  assert.equal(created.body.loan.borrower.displayName, "École de cirque");
  assert.equal(created.body.loan.event.id, event.id);
  assert.equal((await costume.get(`/api/costumes/${id}`)).body.collection.pieces[0].available, 1);

  const open = (await membre.get("/api/costumes/prets")).body.loans;
  assert.ok(open.some((l) => l.id === created.body.loan.id && !l.overdue));
  const back = await costume.post(`/api/costumes/prets/${created.body.loan.id}/retour`);
  assert.ok(back.body.loan.returnedOn);
  assert.equal((await costume.post(`/api/costumes/prets/${created.body.loan.id}/retour`)).status, 409);
  assert.equal((await costume.get(`/api/costumes/${id}`)).body.collection.pieces[0].available, 5);
  assert.ok(!(await membre.get("/api/costumes/prets")).body.loans.some((l) => l.id === created.body.loan.id));
  assert.ok((await membre.get("/api/costumes/prets?tous=1")).body.loans.some((l) => l.id === created.body.loan.id));
});

test("la fiche d'un membre montre ses costumes et ses prêts ; la commission a une vue d'ensemble", async () => {
  const membre = await loginAs("membre");
  const people = (await membre.get("/api/members")).body.members;
  const camille = people.find((m) => m.displayName === "Camille D.");
  const president = people.find((m) => m.displayName === "Président");

  const mine = (await membre.get(`/api/costumes/membres/${camille.id}`)).body;
  assert.ok(mine.assignments.some((a) => a.collection.name.startsWith("Costume ")), "tenue de la saison");
  const his = (await membre.get(`/api/costumes/membres/${president.id}`)).body;
  assert.equal(his.loans.length, 1);
  assert.equal(his.loans[0].overdue, true);

  assert.equal((await membre.get("/api/costumes/suivi")).status, 403);
  const overview = (await (await loginAs("elu_costume")).get("/api/costumes/suivi")).body;
  assert.ok(overview.collections.every((c) => !c.retired && Array.isArray(c.pieces)));
  assert.ok(overview.assignments.length > 50);
  assert.ok(overview.without.length > 0, "des membres sans costume cette saison");
  assert.ok(!overview.without.some((m) => m.id === camille.id));
});

test("le costume d'une prestation se choisit dans les collections, ou en clair", async () => {
  const meneur = await loginAs("meneur");
  const { collections } = (await meneur.get("/api/costumes")).body;
  const rougeNoir = collections.find((c) => c.name === "Costume 2026");
  const startsAt = new Date(Date.now() + 60 * 86400000).toISOString();
  const base = { kind: "prestation", title: "Fête de la musique", startsAt, place: "Vieux port" };

  assert.equal((await meneur.post("/api/events").send({ ...base, costumeTopCollectionId: 999999 })).status, 400);
  const created = await meneur
    .post("/api/events")
    .send({ ...base, costumeTopCollectionId: rougeNoir.id, costumeBottom: "Jean bleu" });
  assert.equal(created.status, 201);
  const event = created.body.event;
  assert.deepEqual(event.costumeTopCollection, { id: rougeNoir.id, name: "Costume 2026" });
  assert.equal(event.costumeBottomCollection, null);
  assert.equal(event.costumeBottom, "Jean bleu");

  const updated = await meneur.patch(`/api/events/${event.id}`).send({ costumeTopCollectionId: null, costumeTop: "T-shirt blanc" });
  assert.equal(updated.body.event.costumeTopCollection, null);
  assert.equal(updated.body.event.costumeTop, "T-shirt blanc");
  await meneur.delete(`/api/events/${event.id}`);
});

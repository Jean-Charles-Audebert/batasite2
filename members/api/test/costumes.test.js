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
  assert.deepEqual(
    list.slots.map((s) => `${s.part} ${s.cut}`),
    ["haut femme", "bas femme", "tunique femme", "haut homme", "bas homme"],
  );
  const costume = list.collections.find((c) => c.name === "Costume 2026");
  assert.ok(costume.photoUrl && costume.total === 35, "une vingtaine de costumes complets");
  const { pieces } = (await membre.get(`/api/costumes/${costume.id}`)).body.collection;
  assert.deepEqual(
    pieces.map((p) => p.name),
    ["Haut femme", "Bas femme", "Tunique femme", "Haut homme", "Bas homme"],
  );
  assert.ok(list.collections.some((c) => c.name === "Costume 2020") && list.collections.some((c) => c.name === "Tenue noire"));
  assert.equal((await membre.post("/api/costumes").send({ name: "Pirate" })).status, 403);
  assert.equal((await membre.put(`/api/costumes/pieces/1/stock`).send({ sizes: [] })).status, 403);
});

test("la commission Costume crée une collection, remplit ses emplacements et leur stock", async () => {
  const costume = await loginAs("elu_costume");
  const created = await costume.post("/api/costumes").send({ name: "Pirate", description: "" });
  assert.equal(created.status, 201);
  const { id } = created.body.collection;
  assert.equal(created.body.collection.description, null);
  assert.equal((await costume.post("/api/costumes").send({ name: "Pirate" })).status, 409);

  const add = (body) => costume.post(`/api/costumes/${id}/pieces`).send(body);
  assert.equal((await add({ cut: "femme", part: "haut" })).status, 201);
  assert.equal((await add({ cut: "femme", part: "haut" })).status, 409, "un seul haut femme par collection");
  assert.equal((await add({ cut: "homme", part: "tunique" })).status, 400, "pas de tunique homme");
  assert.equal((await add({ cut: "mixte", part: "haut" })).status, 400);
  let res = await add({ cut: "homme", part: "haut" });
  assert.deepEqual(
    res.body.collection.pieces.map((p) => p.name),
    ["Haut femme", "Haut homme"],
  );
  const piece = res.body.collection.pieces[0];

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

  res = await costume.patch(`/api/costumes/${id}`).send({ retired: true, description: "Pour le carnaval des enfants" });
  assert.equal(res.body.collection.retired, true);
  assert.equal(res.body.collection.description, "Pour le carnaval des enfants");
  res = await costume.delete(`/api/costumes/pieces/${piece.id}`);
  assert.equal(res.body.collection.pieces.length, 1);
  assert.equal((await costume.delete(`/api/costumes/${id}`)).status, 204);
  assert.equal((await costume.get(`/api/costumes/${id}`)).status, 404);
});

test("dotation de saison : un pupitre et une coupe, haut et bas de collections différentes, ou tunique", async () => {
  const membre = await loginAs("membre");
  const costume = await loginAs("elu_costume");
  const grid = (await membre.get("/api/costumes/dotations")).body;
  assert.equal(grid.season.current, true);
  assert.equal(grid.outfits.length, 10, "5 pupitres, femmes et hommes");
  const dobraF = grid.outfits.find((o) => o.pupitre === "dobra" && o.cut === "femme");
  assert.deepEqual([dobraF.single.name, dobraF.top, dobraF.bottom], ["Tunique femme", null, null]);
  const basseF = grid.outfits.find((o) => o.pupitre === "basse1" && o.cut === "femme");
  assert.notEqual(basseF.top.collection.name, basseF.bottom.collection.name, "pièces de plusieurs collections");
  assert.ok(grid.unknown > 0, "des membres sans coupe à compléter");
  assert.equal(grid.mine.cut, "femme");
  assert.ok(grid.seasons.length === 2);

  const { collections } = (await costume.get("/api/costumes/suivi")).body;
  const all = collections.flatMap((c) => c.pieces);
  const find = (collection, cut, part) =>
    all.find((p) => p.collectionId === collections.find((c) => c.name === collection).id && p.cut === cut && p.part === part);
  const url = `/api/costumes/dotations/${grid.season.id}/repinique/homme`;
  assert.equal((await membre.put(url).send({ topPieceId: null })).status, 403);
  assert.equal((await costume.put(url).send({ topPieceId: find("Costume 2026", "homme", "bas").id })).status, 400, "pas un haut");
  assert.equal(
    (await costume.put(url).send({ topPieceId: find("Costume 2026", "femme", "haut").id })).status,
    400,
    "pas en coupe homme",
  );
  const tunique = find("Costume 2026", "femme", "tunique");
  assert.equal(
    (
      await costume
        .put(`/api/costumes/dotations/${grid.season.id}/repinique/femme`)
        .send({ singlePieceId: tunique.id, topPieceId: find("Costume 2026", "femme", "haut").id })
    ).status,
    400,
  );
  const res = await costume
    .put(url)
    .send({ topPieceId: find("T-shirt des 25 ans", "homme", "haut").id, bottomPieceId: find("Tenue noire", "homme", "bas").id });
  assert.equal(res.status, 200);
  const updated = res.body.outfits.find((o) => o.pupitre === "repinique" && o.cut === "homme");
  assert.deepEqual([updated.top.collection.name, updated.bottom.collection.name], ["T-shirt des 25 ans", "Tenue noire"]);
  assert.equal((await costume.put(`/api/costumes/dotations/${grid.season.id}/tambour/homme`).send({})).status, 404);
});

test("habiller : un membre d'après sa dotation et son profil, puis tout un pupitre ; retour au stock", async () => {
  const costume = await loginAs("elu_costume");
  const membre = await loginAs("membre");
  const me = (await membre.get("/api/auth/me")).body.member;
  const proposal = (await costume.get(`/api/costumes/suggestion?userId=${me.id}`)).body;
  assert.equal((await membre.get(`/api/costumes/suggestion?userId=${me.id}`)).status, 403);
  assert.equal(proposal.member.cut, "femme");
  assert.equal(proposal.missing, null);
  assert.ok(proposal.pieces.length >= 1 && proposal.pieces.every((p) => p.currentSize), "déjà habillée par la démo");

  // Un membre sans coupe : pas de dotation à lui proposer
  const { rows } = await pool.query("SELECT id FROM users WHERE status = 'actif' AND costume_cut IS NULL LIMIT 1");
  assert.match((await costume.get(`/api/costumes/suggestion?userId=${rows[0].id}`)).body.missing, /Coupe/);

  // Rendre ses pièces, puis l'habiller à nouveau en ajustant une taille
  const worn = (await membre.get(`/api/costumes/membres/${me.id}`)).body.assignments;
  for (const a of worn) assert.equal((await costume.post(`/api/costumes/attributions/${a.id}/retour`)).status, 200);
  const again = (await costume.get(`/api/costumes/suggestion?userId=${me.id}`)).body;
  const piece = again.pieces[0];
  const size = piece.stock.find((s) => s.available > 0).size;
  const res = await costume.post("/api/costumes/attributions").send({ userId: me.id, items: [{ pieceId: piece.id, size }] });
  assert.equal(res.status, 201);
  assert.equal(
    (await costume.post("/api/costumes/attributions").send({ userId: me.id, items: [{ pieceId: piece.id, size }] })).status,
    409,
  );
  const notes = (await membre.get("/api/notifications")).body.notifications;
  assert.ok(
    notes.some((n) => n.title.startsWith("Costume de la saison")),
    "le membre est prévenu",
  );

  // Tout son pupitre d'un coup : les pièces manquantes, dans la taille de chacun
  const grid = (await costume.get("/api/costumes/dotations")).body;
  const group = grid.outfits.find((o) => o.pupitre === again.member.pupitre && o.cut === "femme");
  assert.ok(group.dressed < group.members);
  const report = (await costume.post("/api/costumes/dotations/habiller").send({ pupitre: group.pupitre, cut: "femme" })).body;
  assert.equal(report.members, group.members);
  assert.ok(
    report.dressed.some((d) => d.member === again.member.displayName),
    "ses pièces restantes",
  );
  const after = (await costume.get("/api/costumes/dotations")).body.outfits.find(
    (o) => o.pupitre === group.pupitre && o.cut === "femme",
  );
  assert.equal(after.dressed, group.members - report.incomplete.length);
});

test("un prêt ponctuel, même à l'extérieur, sort les pièces du stock jusqu'à leur retour", async () => {
  const costume = await loginAs("elu_costume");
  const membre = await loginAs("membre");
  const { id } = (await costume.post("/api/costumes").send({ name: "Pirates" })).body.collection;
  const { collection } = (await costume.post(`/api/costumes/${id}/pieces`).send({ cut: "homme", part: "haut" })).body;
  const bandeau = collection.pieces[0];
  await costume.put(`/api/costumes/pieces/${bandeau.id}/stock`).send({ sizes: [{ size: "Unique", quantity: 5 }] });
  const event = (await membre.get("/api/events")).body.events[0];
  const dueOn = new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10);
  const loan = { borrowerName: "École de cirque", eventId: event.id, reason: "Spectacle de fin d'année", dueOn };

  assert.equal(
    (await membre.post("/api/costumes/prets").send({ ...loan, items: [{ pieceId: bandeau.id, size: "UNIQUE", quantity: 1 }] }))
      .status,
    403,
  );
  assert.equal(
    (
      await costume
        .post("/api/costumes/prets")
        .send({ ...loan, borrowerName: "", items: [{ pieceId: bandeau.id, size: "UNIQUE", quantity: 1 }] })
    ).status,
    400,
  );
  const tooMany = await costume
    .post("/api/costumes/prets")
    .send({ ...loan, items: [{ pieceId: bandeau.id, size: "unique", quantity: 6 }] });
  assert.equal(tooMany.status, 409);
  assert.match(tooMany.body.error, /5 disponible/);

  const created = await costume
    .post("/api/costumes/prets")
    .send({ ...loan, items: [{ pieceId: bandeau.id, size: "unique", quantity: 4 }] });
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
  assert.ok(
    mine.assignments.some((a) => a.collection.name.startsWith("Costume ")),
    "tenue de la saison",
  );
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

test("le costume d'une prestation : costume de pupitre, ou en clair", async () => {
  const meneur = await loginAs("meneur");
  const startsAt = new Date(Date.now() + 60 * 86400000).toISOString();
  const base = { kind: "prestation", title: "Fête de la musique", startsAt, place: "Vieux port" };

  const created = await meneur.post("/api/events").send({ ...base, costumePupitre: true });
  assert.equal(created.status, 201);
  const event = created.body.event;
  assert.equal(event.costumePupitre, true);

  const updated = await meneur
    .patch(`/api/events/${event.id}`)
    .send({ costumePupitre: false, costumeTop: "T-shirt blanc", costumeBottom: "Jean bleu" });
  assert.equal(updated.body.event.costumePupitre, false);
  assert.equal(updated.body.event.costumeTop, "T-shirt blanc");
  await meneur.delete(`/api/events/${event.id}`);
});

test("suivi des costumes : consulté par tout le bureau et les meneurs, en lecture seule", async () => {
  for (const persona of ["elu_instru", "meneur", "bureau"]) {
    const agent = await loginAs(persona);
    assert.equal((await agent.get("/api/costumes/suivi")).status, 200, persona);
    assert.equal((await agent.post("/api/costumes").send({ name: "Essai" })).status, 403, `${persona} ne gère pas`);
  }
  assert.equal((await (await loginAs("membre")).get("/api/costumes/suivi")).status, 403);
});

/**
 * Tests de l'import et de l'export CSV des adhérents (bureau et admin du site seulement).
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
const CSV = [
  "Prénom;Nom;E-mail;Date de naissance;Année d'arrivée;Pupitre;Taille haut",
  "Lou;Nouvelle;lou.nouvelle@exemple.test;03/04/1998;2026;Basse 2;m",
  '"Jean; dit ""Jo""";Recrue;;;;Caixa;',
  "Sans;Email;pas-un-email;;;;",
].join("\n");

test("export CSV : bureau et admin du site seulement, au format des tableurs", async () => {
  assert.equal((await (await loginAs("membre")).get("/api/admin/members/export")).status, 403);
  assert.equal((await (await loginAs("meneur")).get("/api/admin/members/export")).status, 403);
  const res = await (await loginAs("bureau")).get("/api/admin/members/export").buffer(true);
  assert.equal(res.status, 200);
  assert.match(res.headers["content-type"], /text\/csv/);
  const text = res.text;
  assert.ok(text.startsWith("﻿Prénom;Nom;Surnom;E-mail"));
  assert.ok(text.trim().split("\r\n").length > 50);
});

test("import CSV : aperçu, lignes en erreur bloquantes, doublons ignorés, création d'un bloc", async () => {
  const bureau = await loginAs("bureau");
  const post = (body, apply) =>
    bureau
      .post(`/api/admin/members/import${apply ? "?appliquer=1" : ""}`)
      .set("content-type", "text/csv")
      .send(body);
  assert.equal(
    (await (await loginAs("meneur")).post("/api/admin/members/import").set("content-type", "text/csv").send(CSV)).status,
    403,
  );
  assert.equal((await post("Nom;Ville\nX;Y")).status, 400, "colonnes Prénom et Nom obligatoires");

  let res = await post(CSV);
  assert.deepEqual(
    res.body.rows.map((r) => r.action),
    ["create", "create", "error"],
  );
  assert.equal(res.body.rows[1].firstName, 'Jean; dit "Jo"');
  assert.equal((await post(CSV, true)).status, 400, "rien n'est créé tant qu'une ligne est en erreur");

  const valid = CSV.split("\n").slice(0, 3).join("\n");
  res = await post(valid, true);
  assert.equal(res.body.created, 2);
  const lou = (await bureau.get("/api/admin/members")).body.members.find((m) => m.email === "lou.nouvelle@exemple.test");
  assert.deepEqual(
    [lou.lastName, lou.birthDate, lou.joinedYear, lou.homePupitre, lou.costumeTopSize, lou.account],
    ["NOUVELLE", "1998-04-03", 2026, "basse2", "M", "a_inviter"],
  );
  assert.ok(lou.membership, "adhésion à la saison en cours");
  res = await post(valid, true);
  assert.deepEqual([res.body.created, res.body.rows.map((r) => r.action).join()], [0, "ignore,ignore"], "déjà membres");
});

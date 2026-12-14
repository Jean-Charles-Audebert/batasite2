/**
 * Tests du trombinoscope et des profils : filtrage par visibilité et par droits,
 * rôle secret (toutes permissions, jamais visible), modification de son profil.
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
let hidden; // membre fictif dont le téléphone et l'adresse sont masqués

before(async () => {
  await seedDemo({ log: () => {} });
  app = createApp();
  const { rows } = await pool.query(
    `UPDATE users SET phone_public = false, address_public = false, birth_year_public = false,
                      contact_email_public = true
      WHERE id = (SELECT id FROM users WHERE status = 'actif' AND demo_persona IS NULL ORDER BY id LIMIT 1)
      RETURNING id`
  );
  hidden = rows[0].id;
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

// Toute trace du rôle secret dans une réponse de l'API
const LEAK = /super|is_?secret|crown/i;

// Donne / retire le rôle secret (il n'existe pas de profil de démo pour lui)
const SECRET = "(SELECT id FROM roles WHERE key = 'super_admin')";
const grantSecret = (userId) =>
  pool.query(`INSERT INTO user_roles (user_id, role_id) VALUES ($1, ${SECRET}) ON CONFLICT DO NOTHING`, [userId]);
const revokeSecret = (userId) => pool.query(`DELETE FROM user_roles WHERE user_id = $1 AND role_id = ${SECRET}`, [userId]);
const personaId = async (persona) =>
  (await pool.query("SELECT id FROM users WHERE demo_persona = $1", [persona])).rows[0].id;

test("le trombinoscope exige une session", async () => {
  assert.equal((await request(app).get("/api/members")).status, 401);
});

test("le trombinoscope liste les membres actifs avec leur pupitre, sans coordonnées", async () => {
  const agent = await loginAs("membre");
  const res = await agent.get("/api/members");
  assert.equal(res.status, 200);
  assert.equal(res.body.pupitres.length, 5);
  const { rows } = await pool.query("SELECT COUNT(*)::int AS n FROM users WHERE status = 'actif'");
  assert.equal(res.body.members.length, rows[0].n);
  const sample = res.body.members[0];
  for (const forbidden of ["phone", "address", "fields", "membership", "email"]) {
    assert.equal(sample[forbidden], undefined, `${forbidden} ne doit pas être dans le trombinoscope`);
  }
  assert.ok(res.body.members.some((m) => m.pupitre === "dobra"));
});

test("un membre ne reçoit pas les champs masqués ni la cotisation d'un autre", async () => {
  const agent = await loginAs("membre");
  const { body } = await agent.get(`/api/members/${hidden}`);
  assert.equal(body.profile.fields.phone, undefined);
  assert.equal(body.profile.fields.address, undefined);
  assert.ok(body.profile.fields.contactEmail, "un champ public reste visible");
  assert.equal(body.profile.membership, undefined);
  assert.equal(body.profile.birthday.year, undefined, "année masquée");
  assert.ok(body.profile.birthday.day, "jour et mois visibles par tous");
});

for (const persona of ["meneur", "bureau", "admin_site"]) {
  test(`${persona} voit les champs masqués et la cotisation`, async () => {
    const agent = await loginAs(persona);
    const { body } = await agent.get(`/api/members/${hidden}`);
    assert.ok(body.profile.fields.phone, "téléphone masqué visible");
    assert.equal(body.profile.fields.phone.public, false);
    assert.ok(body.profile.membership);
    assert.ok(body.profile.birthday.year);
  });
}

test("la trésorerie voit la cotisation", async () => {
  const agent = await loginAs("elu_tresorerie");
  const { body } = await agent.get(`/api/members/${hidden}`);
  assert.ok(body.profile.membership);
});

test("un membre voit tout son propre profil, cotisation comprise", async () => {
  const agent = await loginAs("membre");
  const me = (await agent.get("/api/auth/me")).body.member;
  const { body } = await agent.get(`/api/members/${me.id}`);
  assert.equal(body.profile.isMe, true);
  assert.ok(body.profile.membership);
});

test("le rôle secret est invisible pour les autres membres", async () => {
  const id = hidden;
  await grantSecret(id);
  try {
    for (const persona of ["membre", "meneur", "bureau", "admin_site"]) {
      const agent = await loginAs(persona);
      const trombi = (await agent.get("/api/members")).body.members.find((m) => m.id === id);
      const profile = (await agent.get(`/api/members/${id}`)).body.profile;
      const serialized = JSON.stringify({ trombi, profile });
      assert.ok(!LEAK.test(serialized), `fuite vers ${persona} : ${serialized.match(LEAK)?.[0]}`);
    }
  } finally {
    await revokeSecret(id);
  }
});

test("le titulaire du rôle secret a tous les droits, sans que rien ne le signale", async () => {
  const id = await personaId("membre");
  await grantSecret(id);
  try {
    const agent = await loginAs("membre");
    const me = (await agent.get("/api/auth/me")).body.member;
    const { PERMISSIONS, hasPermission, loadMemberContext } = require("../src/auth/permissions");
    assert.deepEqual(me.permissions, [...PERMISSIONS].sort(), "toutes les permissions");
    assert.ok(!LEAK.test(JSON.stringify(me)), "aucune trace dans ses propres données");
    assert.ok(hasPermission(await loadMemberContext(id), "une.permission.future"), "y compris les futures");
    assert.equal((await agent.get("/api/instruments")).status, 200);
  } finally {
    await revokeSecret(id);
  }
});

test("aucun profil de démonstration ne donne le rôle secret", async () => {
  const { PERSONAS } = require("../src/demo/personas");
  assert.ok(!PERSONAS.some((p) => /super/i.test(`${p.key} ${p.label} ${p.description}`)));
  const res = await request(app).post("/api/demo/login").send({ code: config.demo.code, persona: "super_admin" });
  assert.equal(res.status, 400);
});

test("un rôle secret ne peut pas avoir de badge visible", async () => {
  await assert.rejects(pool.query("UPDATE roles SET badge_visible = true WHERE key = 'super_admin'"));
});

test("modifier son profil : visibilité et valeurs, avec validation", async () => {
  const agent = await loginAs("membre");
  const ok = await agent
    .patch("/api/members/me")
    .send({ nickname: "Testeur", phone: "06 11 22 33 44", phonePublic: false, costumeTopSize: "M" });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.profile.displayName, "Testeur");
  assert.equal(ok.body.profile.fields.phone.public, false);

  const bad = await agent.patch("/api/members/me").send({ costumeTopSize: "énorme" });
  assert.equal(bad.status, 400);
  const injection = await agent.patch("/api/members/me").send({ status: "supprime", email: "x@y.z" });
  assert.equal(injection.status, 400, "champs non modifiables refusés");
});

test("aperçu de sa fiche : ce que voit un membre sans responsabilité, et seulement pour soi", async () => {
  const bureau = await loginAs("bureau");
  const me = (await bureau.get("/api/auth/me")).body.member;
  const own = (await bureau.get(`/api/members/${me.id}`)).body.profile;
  const preview = (await bureau.get(`/api/members/${me.id}?apercu=1`)).body.profile;
  assert.deepEqual([own.isMe, own.membership !== undefined], [true, true]);
  assert.deepEqual([preview.preview, preview.isMe, "membership" in preview, "preferences" in preview], [true, false, false, false]);
  assert.ok(Object.values(preview.fields).every((f) => f.public), "aucun champ masqué");
  const other = (await bureau.get(`/api/members/${me.id + 1}?apercu=1`)).body.profile;
  assert.equal(other.preview, undefined, "pas d'aperçu sur la fiche d'un autre");
});

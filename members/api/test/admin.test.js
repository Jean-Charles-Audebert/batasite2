/**
 * Tests de l'administration du bureau : membres (création, invitation, activation, archivage, suppression),
 * cotisations, rôles et commissions, saisons.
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
const anyActive = async () =>
  (
    await pool.query(
      "SELECT id FROM users WHERE status = 'actif' AND demo_persona IS NULL ORDER BY id DESC LIMIT 1"
    )
  ).rows[0].id;

test("accès : membre refusé, meneur en lecture seule, bureau en gestion", async () => {
  assert.equal((await (await loginAs("membre")).get("/api/admin/members")).status, 403);
  const meneur = await loginAs("meneur");
  const list = await meneur.get("/api/admin/members?status=tous");
  assert.equal(list.status, 200);
  assert.ok(list.body.members.some((m) => m.status === "ancien"));
  assert.ok(!list.body.members.some((m) => m.status === "supprime"), "les supprimés n'apparaissent pas");
  assert.equal((await meneur.post("/api/admin/members").send({ firstName: "A", lastName: "B" })).status, 403);
  assert.equal((await (await loginAs("bureau")).get("/api/admin/members")).status, 200);
});

test("créer et inviter un membre, puis activation du compte par le lien", async () => {
  const bureau = await loginAs("bureau");
  const created = await bureau
    .post("/api/admin/members")
    .send({ firstName: "Nouvelle", lastName: "recrue", email: "Nouvelle.Recrue@Exemple.org", invite: true });
  assert.equal(created.status, 201);
  assert.equal(created.body.member.lastName, "RECRUE");
  assert.equal(created.body.member.email, "nouvelle.recrue@exemple.org");
  assert.equal(created.body.member.account, "invite");
  assert.ok(created.body.member.membership, "adhésion de la saison en cours créée");
  const link = created.body.demoActivationLink;
  assert.match(link, /^\/activer\?jeton=[a-f0-9]{64}$/);
  const token = link.split("=")[1];

  // E-mail d'invitation déposé (démo)
  const { rows: mails } = await pool.query("SELECT subject, status FROM outbox_emails WHERE user_id = $1", [created.body.member.id]);
  assert.equal(mails[0].status, "demo");

  const anon = request.agent(app);
  assert.equal((await anon.get(`/api/auth/token?jeton=${token}`)).body.firstName, "Nouvelle");
  assert.equal((await anon.post("/api/auth/activate").send({ token, password: "court" })).status, 400);
  const activated = await anon.post("/api/auth/activate").send({ token, password: "un-mot-de-passe-solide" });
  assert.equal(activated.status, 200);
  assert.equal((await anon.get("/api/auth/me")).status, 200, "connecté directement après activation");
  assert.equal((await anon.post("/api/auth/activate").send({ token, password: "un-autre-mot-de-passe" })).status, 400, "lien à usage unique");

  // Connexion classique avec le nouveau mot de passe
  const fresh = request.agent(app);
  const login = await fresh.post("/api/auth/login").send({ email: "nouvelle.recrue@exemple.org", password: "un-mot-de-passe-solide" });
  assert.equal(login.status, 200);
});

test("invitation groupée : seuls les membres « à inviter » ; pupitre de rattachement", async () => {
  const bureau = await loginAs("bureau");
  const a = await bureau.post("/api/admin/members").send({ firstName: "Groupe", lastName: "Un", email: "groupe.un@exemple.org", homePupitre: "caixa" });
  const b = await bureau.post("/api/admin/members").send({ firstName: "Groupe", lastName: "Deux", email: "groupe.deux@exemple.org" });
  assert.equal(a.body.member.account, "a_inviter");
  assert.equal(a.body.member.pupitre, "caixa", "pupitre de rattachement sans instrument");
  assert.equal(a.body.member.homePupitre, "caixa");
  assert.equal((await bureau.patch(`/api/admin/members/${b.body.member.id}`).send({ homePupitre: "trompette" })).status, 400);

  // Le trombinoscope et le profil utilisent le pupitre de rattachement
  const trombi = await bureau.get("/api/members");
  assert.equal(trombi.body.members.find((m) => m.id === a.body.member.id).pupitre, "caixa");
  assert.equal((await bureau.get(`/api/members/${a.body.member.id}`)).body.profile.pupitreLabel, "Caixa");

  assert.equal((await (await loginAs("meneur")).post("/api/admin/members/invite-all")).status, 403);
  const pending = (await pool.query(
    "SELECT count(*)::int AS n FROM users WHERE status = 'actif' AND email IS NOT NULL AND password_hash IS NULL AND (token_purpose IS NULL OR password_reset_expires < now())"
  )).rows[0].n;
  const res = await bureau.post("/api/admin/members/invite-all");
  assert.equal(res.status, 200);
  assert.equal(res.body.invited, pending);
  const after = (await bureau.get(`/api/admin/members/${a.body.member.id}`)).body.member;
  assert.equal(after.account, "invite");
  assert.equal((await bureau.post("/api/admin/members/invite-all")).body.invited, 0, "pas de second envoi");
});

test("mot de passe oublié : réponse identique, compte existant ou non", async () => {
  const anon = request(app);
  const a = await anon.post("/api/auth/forgot").send({ email: "nouvelle.recrue@exemple.org" });
  const b = await anon.post("/api/auth/forgot").send({ email: "personne@nulle-part.org" });
  assert.equal(a.status, 200);
  assert.deepEqual(a.body, b.body);
});

test("e-mail unique et validation des champs", async () => {
  const bureau = await loginAs("bureau");
  const dup = await bureau.post("/api/admin/members").send({ firstName: "X", lastName: "Y", email: "NOUVELLE.recrue@exemple.org" });
  assert.equal(dup.status, 409);
  assert.equal((await bureau.post("/api/admin/members").send({ firstName: "X" })).status, 400);
  assert.equal((await bureau.post("/api/admin/members").send({ firstName: "X", lastName: "Y", invite: true })).status, 400, "inviter sans e-mail");
});

test("archiver : accès coupé, instruments libérés, matériel récupéré ; réactiver", async () => {
  const bureau = await loginAs("bureau");
  const target = await idOf("membre");
  const { rows: before } = await pool.query(
    "SELECT COUNT(*)::int AS n FROM instrument_assignments WHERE user_id = $1 AND end_date IS NULL",
    [target]
  );
  assert.ok(before[0].n > 0);
  const victim = await loginAs("membre");

  const res = await bureau.post(`/api/admin/members/${target}/archive`);
  assert.equal(res.status, 200);
  assert.equal(res.body.member.status, "ancien");
  assert.equal(res.body.released.instruments, before[0].n);
  assert.equal((await victim.get("/api/auth/me")).status, 401, "session coupée immédiatement");
  assert.equal((await bureau.post(`/api/admin/members/${await idOf("bureau")}/archive`)).status, 400, "pas soi-même");

  const back = await bureau.post(`/api/admin/members/${target}/reactivate`);
  assert.equal(back.body.member.status, "actif");
});

test("supprimer : réservé à l'admin du site, anonymisation, compte protégé", async () => {
  const target = await anyActive();
  assert.equal((await (await loginAs("bureau")).delete(`/api/admin/members/${target}`)).status, 403);

  const admin = await loginAs("admin_site");
  assert.equal((await admin.delete(`/api/admin/members/${target}`)).status, 200);
  const { rows } = await pool.query("SELECT status, first_name, email, phone, nickname FROM users WHERE id = $1", [target]);
  assert.equal(rows[0].status, "supprime");
  assert.ok(rows[0].first_name);
  assert.equal(rows[0].email, null);
  assert.equal(rows[0].phone, null);

  // Un compte portant un rôle secret ne peut pas être supprimé depuis l'application
  const other = await anyActive();
  await pool.query(
    "INSERT INTO user_roles (user_id, role_id) VALUES ($1, (SELECT id FROM roles WHERE key = 'super_admin'))",
    [other]
  );
  const res = await admin.delete(`/api/admin/members/${other}`);
  assert.equal(res.status, 403);
  assert.ok(!/super|secret/i.test(JSON.stringify(res.body)));
  await pool.query("DELETE FROM user_roles WHERE user_id = $1", [other]);
});

test("cotisations : la trésorerie gère, le bureau non", async () => {
  const target = await anyActive();
  assert.equal((await (await loginAs("bureau")).patch(`/api/admin/members/${target}/membership`).send({ duesStatus: "payee" })).status, 403);
  const tresorerie = await loginAs("elu_tresorerie");
  const res = await tresorerie
    .patch(`/api/admin/members/${target}/membership`)
    .send({ duesStatus: "partielle", duesAmountPaid: 40, depositGiven: true });
  assert.equal(res.status, 200);
  assert.deepEqual(
    { s: res.body.member.membership.duesStatus, a: res.body.member.membership.duesAmountPaid, d: res.body.member.membership.depositGiven },
    { s: "partielle", a: 40, d: true }
  );
});

test("rôles : attribuer, protéger « Admin du site », rôle secret introuvable, rôle personnalisé", async () => {
  const bureau = await loginAs("bureau");
  const target = await anyActive();
  assert.equal((await bureau.post(`/api/admin/members/${target}/roles`).send({ role: "meneur" })).status, 200);
  assert.equal((await bureau.post(`/api/admin/members/${target}/roles`).send({ role: "admin_site" })).status, 403);
  assert.equal((await bureau.post(`/api/admin/members/${target}/roles`).send({ role: "super_admin" })).status, 404);

  const org = (await bureau.get("/api/admin/organisation")).body;
  assert.ok(!org.roles.some((r) => r.key === "super_admin"));
  assert.ok(org.roles.find((r) => r.key === "meneur").members.some((m) => m.id === target));

  const created = await bureau.post("/api/admin/roles").send({ label: "Porte-drapeau", color: "#123456" });
  assert.equal(created.status, 201);
  await bureau.post(`/api/admin/members/${target}/roles`).send({ role: created.body.key });
  assert.equal((await bureau.delete("/api/admin/roles/meneur")).status, 403, "rôle système protégé");
  assert.ok(!org.roles.some((r) => r.key === "bureau"), "le bureau vient des commissions, pas d'un rôle");
  assert.equal((await bureau.delete(`/api/admin/roles/${created.body.key}`)).status, 200);
});

test("commissions : y entrer donne les droits du bureau ; un nouvel élu rend l'ancien suppléant", async () => {
  const bureau = await loginAs("bureau");
  const member = await idOf("membre");
  const asMember = await loginAs("membre");
  assert.equal((await asMember.get("/api/admin/members")).status, 403);

  assert.equal((await bureau.put(`/api/admin/commissions/costume/members/${member}`).send({ level: "suppleant" })).status, 200);
  assert.equal((await asMember.get("/api/admin/members")).status, 200, "un suppléant est au bureau");
  assert.equal((await bureau.delete(`/api/admin/commissions/costume/members/${member}`)).status, 200);
  assert.equal((await asMember.get("/api/admin/members")).status, 403, "hors commission, plus de droits du bureau");

  const tresorier = await idOf("elu_tresorerie");
  assert.equal((await bureau.put(`/api/admin/commissions/instru/members/${tresorier}`).send({ level: "elu" })).status, 200);
  const instru = (await bureau.get("/api/admin/organisation")).body.commissions.find((c) => c.key === "instru");
  assert.equal(instru.members.find((m) => m.id === tresorier).level, "elu");
  const formerElu = instru.members.find((m) => m.level === "suppleant" && m.displayName === "Clé de 12");
  assert.ok(formerElu, "l'ancien élu devient suppléant");
  assert.equal((await bureau.delete(`/api/admin/commissions/instru/members/${tresorier}`)).status, 200);
});

test("ouvrir la saison suivante : adhésions créées, cautions et commissions reconduites", async () => {
  const bureau = await loginAs("bureau");
  const before = (await bureau.get("/api/admin/seasons")).body.seasons;
  assert.equal(before.find((s) => s.isCurrent).label, "2026-2027");

  const res = await bureau.post("/api/admin/seasons").send({ carryCommissions: true });
  assert.equal(res.status, 201);
  assert.equal(res.body.label, "2027-2028");
  assert.ok(res.body.memberships > 40);
  assert.ok(res.body.commissions > 0);

  const seasons = (await bureau.get("/api/admin/seasons")).body.seasons;
  const current = seasons.find((s) => s.isCurrent);
  assert.equal(current.label, "2027-2028");
  assert.equal(current.stats.paid, 0, "cotisations remises à « non payée »");
  assert.ok(current.stats.deposits > 0, "cautions reconduites");
  assert.equal((await (await loginAs("meneur")).post("/api/admin/seasons").send({})).status, 403);
});

test("tableau de bord : à chacun ce qui l'attend selon ses droits, et les chiffres de la saison", async () => {
  const keys = async (persona) => {
    const { body } = await (await loginAs(persona)).get("/api/admin/tableau-de-bord");
    return { todo: body.todo.map((t) => t.key), figures: body.figures.map((f) => f.key), body };
  };
  const treasurer = await keys("elu_tresorerie");
  assert.ok(treasurer.todo.includes("claims"), "défraiements à décider");
  // (un test précédent ouvre une nouvelle saison, encore sans présences : pas de moyenne affichée)
  assert.ok(treasurer.figures.includes("balance"));
  assert.ok(treasurer.body.figures.every((f) => f.value !== null));
  assert.ok(treasurer.body.todo.every((t) => t.count > 0 && t.to.startsWith("/")));

  const meneur = await keys("meneur");
  // Le meneur consulte la trésorerie (le solde) sans rien y décider
  assert.ok(!meneur.todo.includes("claims") && meneur.figures.includes("balance"), "trésorerie en lecture");
  assert.ok(!meneur.todo.includes("costumes") && !meneur.todo.includes("quotes"));
  const instru = await keys("elu_instru");
  assert.ok(instru.todo.includes("repairs") && !instru.todo.includes("claims"), "à traiter : son seul domaine");
  assert.ok((await keys("elu_costume")).todo.includes("costumes"));
  assert.equal((await (await loginAs("membre")).get("/api/admin/tableau-de-bord")).status, 403);
});

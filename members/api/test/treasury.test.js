/**
 * Tests de la trésorerie : exercice comptable, catégories et modes de paiement, droits.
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
const { fiscalYearOf, boundsOf } = require("../src/treasury/fiscalYear");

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

test("l'exercice comptable va du 1er octobre au 30 septembre", () => {
  assert.equal(fiscalYearOf("2026-10-01"), "2026-2027");
  assert.equal(fiscalYearOf("2026-09-30"), "2025-2026");
  assert.equal(fiscalYearOf("2027-01-15"), "2026-2027");
  assert.deepEqual(boundsOf("2026-2027"), { start: "2026-10-01", end: "2027-09-30" });
});

test("le bureau consulte le référentiel ; seule la Trésorerie le modifie ; un membre n'y a pas accès", async () => {
  assert.equal((await (await loginAs("membre")).get("/api/tresorerie/referentiel")).status, 403);
  const bureau = await loginAs("bureau");
  const ref = (await bureau.get("/api/tresorerie/referentiel")).body;
  assert.ok(ref.categories.some((c) => c.label === "Cotisations"));
  assert.ok(ref.paymentMethods.some((m) => m.label === "Chèque"));
  assert.match(ref.fiscalYear.current, /^\d{4}-\d{4}$/);
  assert.equal((await bureau.post("/api/tresorerie/categories").send({ label: "Divers", kind: "depense" })).status, 403);

  const tresorerie = await loginAs("elu_tresorerie");
  const costume = ref.commissions.find((c) => c.key === "costume");
  let res = await tresorerie
    .post("/api/tresorerie/categories")
    .send({ label: "Retouches", kind: "depense", commissionId: costume.id });
  assert.equal(res.status, 201);
  const created = res.body.categories.find((c) => c.label === "Retouches");
  assert.equal(created.commissionId, costume.id);
  res = await tresorerie
    .post("/api/tresorerie/categories")
    .send({ label: "retouches", kind: "depense", commissionId: costume.id });
  assert.equal(res.status, 409);
  res = await tresorerie.patch(`/api/tresorerie/categories/${created.id}`).send({ archived: true });
  assert.equal(res.body.categories.find((c) => c.id === created.id).archived, true);

  res = await tresorerie.post("/api/tresorerie/modes").send({ label: "Chèque vacances" });
  assert.equal(res.status, 201);
  assert.equal((await tresorerie.post("/api/tresorerie/modes").send({ label: "Chèque vacances" })).status, 409);
});

test("écritures : saisie prévue, règlement, filtres et totaux de l'exercice", async () => {
  const tresorerie = await loginAs("elu_tresorerie");
  const ref = (await tresorerie.get("/api/tresorerie/referentiel")).body;
  const repairs = ref.categories.find((c) => c.label === "Réparations");
  const cheque = ref.paymentMethods.find((m) => m.label === "Chèque");
  const year = ref.fiscalYear.current;
  const dueOn = `${year.slice(5)}-03-15`;

  // Une catégorie de dépense est refusée pour une recette ; la commission vient de la catégorie
  let res = await tresorerie
    .post("/api/tresorerie/ecritures")
    .send({ kind: "recette", label: "Erreur", amount: 10, categoryId: repairs.id, dueOn });
  assert.equal(res.status, 400);
  res = await tresorerie
    .post("/api/tresorerie/ecritures")
    .send({ kind: "depense", label: "Fût de surdo", amount: 120.5, categoryId: repairs.id, dueOn });
  assert.equal(res.status, 201);
  const entry = res.body;
  assert.equal(entry.status, "prevue");
  assert.equal(entry.commission.id, repairs.commissionId);

  const before = (await tresorerie.get(`/api/tresorerie/ecritures?exercice=${year}`)).body;
  assert.ok(before.entries.some((e) => e.id === entry.id));

  res = await tresorerie
    .put(`/api/tresorerie/ecritures/${entry.id}/reglement`)
    .send({ paidOn: dueOn, paymentMethodId: cheque.id, reference: "0001234" });
  assert.equal(res.body.status, "reglee");
  assert.equal(res.body.paymentMethod.label, "Chèque");
  const after = (await tresorerie.get(`/api/tresorerie/ecritures?exercice=${year}`)).body;
  assert.equal(after.totals.depenses.reglee, Math.round((before.totals.depenses.reglee + 120.5) * 100) / 100);
  assert.equal(after.totals.depenses.prevue, Math.round((before.totals.depenses.prevue - 120.5) * 100) / 100);

  const filtered = (await tresorerie.get(`/api/tresorerie/ecritures?exercice=${year}&categorie=${repairs.id}&statut=reglee`))
    .body;
  assert.ok(filtered.entries.every((e) => e.category.id === repairs.id && e.status === "reglee"));

  // Le bureau consulte sans pouvoir modifier ; annulation du règlement puis suppression
  const bureau = await loginAs("bureau");
  assert.equal((await bureau.get(`/api/tresorerie/ecritures/${entry.id}`)).status, 200);
  assert.equal((await bureau.delete(`/api/tresorerie/ecritures/${entry.id}`)).status, 403);
  res = await tresorerie.delete(`/api/tresorerie/ecritures/${entry.id}/reglement`);
  assert.equal(res.body.status, "prevue");
  assert.equal(res.body.paidOn, null);
  assert.equal((await tresorerie.delete(`/api/tresorerie/ecritures/${entry.id}`)).status, 204);
  assert.equal((await tresorerie.get(`/api/tresorerie/ecritures/${entry.id}`)).status, 404);
});

test("justificatifs : photo ré-encodée sans EXIF, PDF vérifié, consultation par le bureau, retrait", async () => {
  const sharp = require("sharp");
  const tresorerie = await loginAs("elu_tresorerie");
  const year = (await tresorerie.get("/api/tresorerie/referentiel")).body.fiscalYear.current;
  const entry = (
    await tresorerie
      .post("/api/tresorerie/ecritures")
      .send({ kind: "depense", label: "Ticket de test", amount: 12, dueOn: `${year.slice(0, 4)}-11-02` })
  ).body;
  const url = `/api/tresorerie/ecritures/${entry.id}/justificatifs`;

  const photo = await sharp({ create: { width: 3000, height: 1500, channels: 3, background: "#fff" } })
    .jpeg()
    .withMetadata({ exif: { IFD0: { Copyright: "secret" } } })
    .toBuffer();
  let res = await tresorerie
    .post(url)
    .attach("fichier", photo, { filename: "C:\\photos\\ticket.jpg", contentType: "image/jpeg" });
  assert.equal(res.status, 201);
  const image = res.body.attachments[0];
  assert.deepEqual([image.name, image.mime], ["ticket.webp", "image/webp"]);

  res = await tresorerie
    .post(url)
    .attach("fichier", Buffer.from("pas un pdf"), { filename: "faux.pdf", contentType: "application/pdf" });
  assert.equal(res.status, 400);
  res = await tresorerie.post(url).attach("fichier", Buffer.from("texte"), { filename: "note.txt", contentType: "text/plain" });
  assert.equal(res.status, 400);
  res = await tresorerie
    .post(url)
    .attach("fichier", Buffer.from("%PDF-1.4\n%%EOF\n"), { filename: "facture.pdf", contentType: "application/pdf" });
  assert.equal(res.body.attachments.length, 2);

  const bureau = await loginAs("bureau");
  res = await bureau.get(`${url}/${image.id}`).buffer(true);
  assert.equal(res.status, 200);
  assert.equal(res.headers["content-type"], "image/webp");
  const meta = await sharp(res.body).metadata();
  assert.equal(meta.width, 2000);
  assert.equal(meta.exif, undefined);
  assert.equal((await bureau.delete(`${url}/${image.id}`)).status, 403);
  assert.equal((await (await loginAs("membre")).get(`${url}/${image.id}`)).status, 403);

  res = await tresorerie.delete(`${url}/${image.id}`);
  assert.equal(res.body.attachments.length, 1);
  assert.equal((await tresorerie.get(`${url}/${image.id}`)).status, 404);
  assert.equal((await tresorerie.delete(`/api/tresorerie/ecritures/${entry.id}`)).status, 204);
});

test("cotisations : la recette suit l'adhésion et le montant de la saison, et ne se modifie pas dans la trésorerie", async () => {
  const tresorerie = await loginAs("elu_tresorerie");
  const seasons = (await tresorerie.get("/api/admin/seasons")).body.seasons;
  const current = seasons.find((s) => s.isCurrent);
  const target = (await tresorerie.get("/api/admin/members")).body.members.find((m) => m.membership?.duesStatus === "non_payee");
  const membership = (changes) => tresorerie.patch(`/api/admin/members/${target.id}/membership`).send(changes);
  // Recette encaissée aujourd'hui : dans l'exercice en cours
  const findEntry = async () =>
    (await tresorerie.get("/api/tresorerie/ecritures?type=recette")).body.entries.find(
      (e) => e.membership?.userId === target.id && e.membership.seasonId === current.id,
    );

  await membership({ duesStatus: "payee", duesAmountPaid: null });
  let entry = await findEntry();
  assert.equal(entry.amount, current.duesAmount);
  assert.equal(entry.status, "reglee");
  assert.equal(entry.category.label, "Cotisations");
  assert.match(entry.label, new RegExp(`^Cotisation ${current.label} : `));

  // Le montant saisi l'emporte ; un nouveau montant de saison ne touche que les cotisations sans montant
  await membership({ duesStatus: "partielle", duesAmountPaid: 30 });
  assert.equal((await findEntry()).amount, 30);
  await membership({ duesStatus: "payee", duesAmountPaid: null });
  assert.equal((await tresorerie.patch(`/api/admin/seasons/${current.id}`).send({ duesAmount: 95 })).status, 200);
  entry = await findEntry();
  assert.equal(entry.amount, 95);

  // Ni modification ni suppression dans la trésorerie ; le règlement peut être précisé
  assert.equal((await tresorerie.patch(`/api/tresorerie/ecritures/${entry.id}`).send({ amount: 1 })).status, 409);
  assert.equal((await tresorerie.delete(`/api/tresorerie/ecritures/${entry.id}`)).status, 409);
  assert.equal((await tresorerie.delete(`/api/tresorerie/ecritures/${entry.id}/reglement`)).status, 409);
  const ref = (await tresorerie.get("/api/tresorerie/referentiel")).body;
  const cheque = ref.paymentMethods.find((m) => m.label === "Chèque");
  const res = await tresorerie
    .put(`/api/tresorerie/ecritures/${entry.id}/reglement`)
    .send({ paidOn: entry.paidOn, paymentMethodId: cheque.id });
  assert.equal(res.body.paymentMethod.label, "Chèque");
  const dues = ref.categories.find((c) => c.system);
  assert.equal((await tresorerie.patch(`/api/tresorerie/categories/${dues.id}`).send({ archived: true })).status, 409);

  // Cotisation redevenue non payée : plus de recette ; les cautions n'en créent jamais
  await membership({ duesStatus: "non_payee", duesAmountPaid: null, depositGiven: true });
  assert.equal(await findEntry(), undefined);
  await tresorerie.patch(`/api/admin/seasons/${current.id}`).send({ duesAmount: current.duesAmount });
});

test("bilan de l'exercice : répartitions en % cohérentes et export CSV protégé contre les formules", async () => {
  const bureau = await loginAs("bureau");
  const year = (await bureau.get("/api/tresorerie/referentiel")).body.fiscalYear.current;
  const previous = `${Number(year.slice(0, 4)) - 1}-${year.slice(0, 4)}`;
  const report = (await bureau.get(`/api/tresorerie/ecritures/bilan?exercice=${previous}`)).body;
  const sum = (list) => Math.round(list.reduce((t, g) => t + g.amount, 0) * 100) / 100;
  assert.equal(sum(report.recettes.byCategory), report.totals.recettes.reglee);
  assert.equal(sum(report.depenses.byCommission), report.totals.depenses.reglee);
  const percents = report.depenses.byCategory.reduce((t, g) => t + g.percent, 0);
  assert.ok(Math.abs(percents - 100) < 1, `total des % : ${percents}`);
  assert.equal(report.months.length, 12);
  assert.equal(report.months[0].month, `${previous.slice(0, 4)}-10`);
  assert.equal(sum(report.months.map((m) => ({ amount: m.recettes }))), report.totals.recettes.reglee);

  const tresorerie = await loginAs("elu_tresorerie");
  const entry = (
    await tresorerie
      .post("/api/tresorerie/ecritures")
      .send({ kind: "depense", label: '=HYPERLINK("x");test', amount: 3.5, dueOn: `${year.slice(0, 4)}-12-01` })
  ).body;
  const res = await bureau.get(`/api/tresorerie/ecritures/export.csv?exercice=${year}&type=depense`).buffer(true);
  assert.equal(res.status, 200);
  assert.match(res.headers["content-type"], /^text\/csv/);
  // Le BOM (pour Excel) peut être retiré au décodage du texte
  const csv = res.text.replace(/^\uFEFF/, "");
  assert.ok(csv.startsWith("Date;Statut;Type;Libellé"));
  assert.ok(csv.includes(`"'=HYPERLINK(""x"");test"`));
  assert.ok(csv.includes(";-3,50;"));
  assert.ok(!csv.includes(";Recette;"));
  assert.equal((await (await loginAs("membre")).get("/api/tresorerie/ecritures/export.csv")).status, 403);
  await tresorerie.delete(`/api/tresorerie/ecritures/${entry.id}`);
});

test("comptes : solde d'ouverture, règlement sur un compte, soldes reportés d'un exercice à l'autre", async () => {
  const tresorerie = await loginAs("elu_tresorerie");
  const year = (await tresorerie.get("/api/tresorerie/referentiel")).body.fiscalYear.current;
  const first = Number(year.slice(0, 4));
  const previous = `${first - 1}-${first}`;

  let res = await tresorerie
    .post("/api/tresorerie/comptes")
    .send({ label: "Fonds projet", openingBalance: 500, openingOn: `${first}-10-01` });
  assert.equal(res.status, 201);
  const fund = res.body.accounts.find((a) => a.label === "Fonds projet");
  assert.equal(
    (
      await tresorerie
        .post("/api/tresorerie/comptes")
        .send({ label: "Fonds projet", openingBalance: 0, openingOn: `${first}-10-01` })
    ).status,
    409,
  );

  const ref = res.body;
  const entry = (
    await tresorerie
      .post("/api/tresorerie/ecritures")
      .send({ kind: "recette", label: "Don pour le projet", amount: 120, dueOn: `${first}-11-05` })
  ).body;
  res = await tresorerie
    .put(`/api/tresorerie/ecritures/${entry.id}/reglement`)
    .send({ paidOn: `${first}-11-05`, paymentMethodId: ref.paymentMethods[0].id, accountId: fund.id });
  assert.equal(res.body.account.label, "Fonds projet");

  const balances = (await tresorerie.get(`/api/tresorerie/comptes?exercice=${year}`)).body;
  const account = balances.accounts.find((a) => a.id === fund.id);
  assert.deepEqual([account.startBalance, account.recettes, account.endBalance], [500, 120, 620]);
  const filtered = (await tresorerie.get(`/api/tresorerie/ecritures?compte=${fund.id}`)).body.entries;
  assert.deepEqual(
    filtered.map((e) => e.id),
    [entry.id],
  );

  // Le solde de fin d'un exercice est le solde de départ du suivant
  const before = (await tresorerie.get(`/api/tresorerie/comptes?exercice=${previous}`)).body;
  for (const a of before.accounts.filter((x) => x.inYear)) {
    assert.equal(balances.accounts.find((x) => x.id === a.id).startBalance, a.endBalance, a.label);
  }
  assert.equal(before.accounts.find((a) => a.id === fund.id).inYear, false);

  // Compte par défaut : unique, jamais archivé ; le bureau consulte sans modifier
  res = await tresorerie.patch(`/api/tresorerie/comptes/${fund.id}`).send({ isDefault: true });
  assert.deepEqual(
    res.body.accounts.filter((a) => a.isDefault).map((a) => a.id),
    [fund.id],
  );
  assert.equal((await tresorerie.patch(`/api/tresorerie/comptes/${fund.id}`).send({ archived: true })).status, 409);
  const main = ref.accounts.find((a) => a.isDefault);
  await tresorerie.patch(`/api/tresorerie/comptes/${main.id}`).send({ isDefault: true });
  assert.equal((await (await loginAs("bureau")).get(`/api/tresorerie/comptes`)).status, 200);
  assert.equal(
    (await (await loginAs("bureau")).patch(`/api/tresorerie/comptes/${fund.id}`).send({ archived: true })).status,
    403,
  );

  await tresorerie.delete(`/api/tresorerie/ecritures/${entry.id}/reglement`);
  await tresorerie.delete(`/api/tresorerie/ecritures/${entry.id}`);
  assert.equal((await tresorerie.patch(`/api/tresorerie/comptes/${fund.id}`).send({ archived: true })).status, 200);
});

test("virements internes : déplacent l'argent entre comptes sans changer le total ni le bilan", async () => {
  const tresorerie = await loginAs("elu_tresorerie");
  const ref = (await tresorerie.get("/api/tresorerie/referentiel")).body;
  const year = ref.fiscalYear.current;
  const [from, to] = ref.accounts.filter((a) => !a.archived);
  const day = (await tresorerie.get(`/api/tresorerie/comptes?exercice=${year}`)).body.start;
  const before = (await tresorerie.get(`/api/tresorerie/comptes?exercice=${year}`)).body;
  const summary = (await tresorerie.get(`/api/tresorerie/ecritures/bilan?exercice=${year}`)).body.totals;

  const send = (body) =>
    tresorerie.post("/api/tresorerie/virements").send({ fromAccountId: from.id, toAccountId: to.id, amount: 150, day, ...body });
  assert.equal((await send({ toAccountId: from.id })).status, 400);
  assert.equal((await send({ day: "1990-01-01" })).status, 400);
  assert.equal(
    (
      await (
        await loginAs("bureau")
      )
        .post("/api/tresorerie/virements")
        .send({ fromAccountId: from.id, toAccountId: to.id, amount: 1, day })
    ).status,
    403,
  );
  assert.equal((await send({ label: "Mise de côté" })).status, 201);

  const after = (await tresorerie.get(`/api/tresorerie/comptes?exercice=${year}`)).body;
  const delta = (id) => after.accounts.find((a) => a.id === id).endBalance - before.accounts.find((a) => a.id === id).endBalance;
  assert.deepEqual([delta(from.id), delta(to.id)], [-150, 150]);
  assert.equal(after.totals.endBalance, before.totals.endBalance);
  assert.deepEqual((await tresorerie.get(`/api/tresorerie/ecritures/bilan?exercice=${year}`)).body.totals, summary);
  const transfer = after.transfers.find((t) => t.label === "Mise de côté");
  assert.deepEqual([transfer.from, transfer.to, transfer.amount], [from.label, to.label, 150]);

  assert.equal((await tresorerie.delete(`/api/tresorerie/virements/${transfer.id}`)).status, 204);
  assert.equal(
    (await tresorerie.get(`/api/tresorerie/comptes?exercice=${year}`)).body.totals.endBalance,
    before.totals.endBalance,
  );
  assert.equal((await tresorerie.delete(`/api/tresorerie/virements/${transfer.id}`)).status, 404);
});

const express = require("express");
const Joi = require("joi");
const { HttpError } = require("../../../../shared/http");
const { requireAuth } = require("../auth/middleware");
const { hasPermission } = require("../auth/permissions");
const members = require("../admin/members");
const membersCsv = require("../admin/membersCsv");
const { PUPITRE_KEYS } = require("../lib/pupitres");
const organisation = require("../admin/organisation");
const auditLog = require("../admin/auditLog");
const activityLog = require("../activity/read");
const { dashboard } = require("../admin/dashboard");

const router = express.Router();
router.use(requireAuth);

// Au moins une des permissions
const requireAny =
  (...permissions) =>
  (req, res, next) =>
    permissions.some((p) => hasPermission(req.member, p)) ? next() : next(new HttpError(403, "Accès non autorisé"));

const handle = (fn) => async (req, res, next) => {
  try {
    await fn(req, res);
  } catch (err) {
    next(err);
  }
};
const parseId = (value) => {
  const id = Number.parseInt(value, 10);
  if (!Number.isInteger(id) || String(id) !== value) throw new HttpError(404, "Membre introuvable");
  return id;
};
const validate = (schema, body) => {
  const { error, value } = schema.validate(body || {}, { stripUnknown: true });
  if (error) throw new HttpError(400, error.details[0].message);
  return value;
};

const SIZES = ["XS", "S", "M", "L", "XL", "XXL", "XXXL"];
const today = () => new Date().toISOString().slice(0, 10);
const memberFields = {
  firstName: Joi.string().trim().min(1).max(60),
  lastName: Joi.string().trim().min(1).max(60),
  nickname: Joi.string().trim().max(40).allow("", null),
  email: Joi.string().trim().email({ tlds: { allow: false } }).max(254).allow("", null),
  phone: Joi.string().trim().max(30).pattern(/^[0-9+().\s-]*$/).allow("", null),
  contactEmail: Joi.string().trim().email({ tlds: { allow: false } }).max(254).allow("", null),
  address: Joi.string().trim().max(200).allow("", null),
  costumeTopSize: Joi.string().valid(...SIZES).allow("", null),
  costumeBottomSize: Joi.string().valid(...SIZES).allow("", null),
  costumeCut: Joi.string().valid("femme", "homme").allow("", null),
  birthDate: Joi.date().iso().min("1920-01-01").max(today()).allow(null, ""),
  joinedYear: Joi.number().integer().min(1990).max(2100).allow(null),
  homePupitre: Joi.string().valid(...PUPITRE_KEYS).allow("", null),
};

const canRead = requireAny("members.read_private", "dues.manage");

// ------------------------------------------------------------------ Membres
// Tableau de bord : ce qui attend le membre selon ses droits, et les chiffres de la saison
router.get(
  "/tableau-de-bord",
  requireAny("members.read_private", "dues.manage", "roles.manage", "seasons.manage", "instruments.read", "costumes.manage"),
  handle(async (req, res) => res.json(await dashboard(req.member))),
);

router.get(
  "/members",
  canRead,
  handle(async (req, res) => {
    const status = ["actif", "ancien", "tous"].includes(req.query.status) ? req.query.status : "actif";
    res.json({ members: await members.listMembers(status) });
  })
);

// Import et export CSV des adhérents, pour le bureau et l'admin du site (déclarés avant /members/:id)
const canImport = requireAny("members.manage");
const newMemberSchema = Joi.object({
  ...memberFields,
  firstName: memberFields.firstName.required(),
  lastName: memberFields.lastName.required(),
});

router.get(
  "/members/export",
  canImport,
  handle(async (req, res) => {
    const status = req.query.status === "tous" ? "tous" : "actif";
    res.type("text/csv; charset=utf-8");
    res.attachment(`adherents-${new Date().toISOString().slice(0, 10)}.csv`);
    res.send(await membersCsv.exportMembers(status));
  })
);

// Corps : le fichier CSV tel quel ; ?appliquer=1 crée les membres, sinon simple vérification
router.post(
  "/members/import",
  canImport,
  express.text({ type: "text/csv", limit: "1mb" }),
  handle(async (req, res) => {
    if (typeof req.body !== "string" || !req.body.trim()) throw new HttpError(400, "Fichier CSV vide");
    const apply = req.query.appliquer === "1";
    res.json(await membersCsv.importMembers(req.body, { apply, validate: (data) => validate(newMemberSchema, data) }, req.member));
  })
);

router.get(
  "/members/:id",
  canRead,
  handle(async (req, res) => {
    res.json({ member: await members.getMember(parseId(req.params.id)) });
  })
);

router.post(
  "/members",
  requireAny("members.manage"),
  handle(async (req, res) => {
    const schema = Joi.object({
      ...memberFields,
      firstName: memberFields.firstName.required(),
      lastName: memberFields.lastName.required(),
      invite: Joi.boolean().default(false),
    });
    const { invite, ...data } = validate(schema, req.body);
    res.status(201).json(await members.createMember(data, { invite }, req.member));
  })
);

router.patch(
  "/members/:id",
  requireAny("members.manage"),
  handle(async (req, res) => {
    const changes = validate(Joi.object(memberFields).min(1).messages({ "object.min": "Aucune modification" }), req.body);
    res.json({ member: await members.updateMember(parseId(req.params.id), changes, req.member) });
  })
);

// Avant /members/:id/invite : « invite-all » n'est pas un identifiant
router.post(
  "/members/invite-all",
  requireAny("members.manage"),
  handle(async (req, res) => {
    res.json(await members.inviteAllPending(req.member));
  })
);

router.post(
  "/members/:id/invite",
  requireAny("members.manage"),
  handle(async (req, res) => {
    res.json(await members.inviteMember(parseId(req.params.id), req.member));
  })
);

router.post(
  "/members/:id/archive",
  requireAny("members.manage"),
  handle(async (req, res) => {
    res.json(await members.archiveMember(parseId(req.params.id), req.member));
  })
);

router.post(
  "/members/:id/reactivate",
  requireAny("members.manage"),
  handle(async (req, res) => {
    res.json({ member: await members.reactivateMember(parseId(req.params.id), req.member) });
  })
);

router.delete(
  "/members/:id",
  requireAny("members.delete"),
  handle(async (req, res) => {
    await members.deleteMember(parseId(req.params.id), req.member);
    res.json({ ok: true });
  })
);

// Cotisation et caution de la saison en cours (trésorerie)
router.patch(
  "/members/:id/membership",
  requireAny("dues.manage"),
  handle(async (req, res) => {
    const changes = validate(
      Joi.object({
        duesStatus: Joi.string().valid("payee", "non_payee", "partielle"),
        duesAmountPaid: Joi.number().min(0).max(10000).precision(2).allow(null),
        depositGiven: Joi.boolean(),
      }).min(1),
      req.body
    );
    res.json({ member: await members.updateMembership(parseId(req.params.id), changes, req.member) });
  })
);

// ------------------------------------------------------------------ Saisons
router.get(
  "/seasons",
  requireAny("members.read_private", "seasons.manage", "dues.manage"),
  handle(async (req, res) => {
    res.json({ seasons: await organisation.listSeasons() });
  })
);

router.post(
  "/seasons",
  requireAny("seasons.manage"),
  handle(async (req, res) => {
    const { carryCommissions } = validate(Joi.object({ carryCommissions: Joi.boolean().default(true) }), req.body);
    res.status(201).json(await organisation.openNextSeason({ carryCommissions }, req.member));
  })
);

// Montant de la cotisation d'une saison (null : non fixé)
router.patch(
  "/seasons/:id",
  requireAny("seasons.manage", "dues.manage"),
  handle(async (req, res) => {
    const { duesAmount } = validate(
      Joi.object({ duesAmount: Joi.number().positive().max(10000).precision(2).allow(null).required() }),
      req.body
    );
    await organisation.setSeasonDuesAmount(parseId(req.params.id, "Saison introuvable"), duesAmount, req.member);
    res.json({ seasons: await organisation.listSeasons() });
  })
);

// ------------------------------------------------------------------ Rôles et commissions
router.get(
  "/organisation",
  requireAny("members.read_private", "roles.manage"),
  handle(async (req, res) => {
    res.json(await organisation.getOrganisation());
  })
);

const canRoles = requireAny("roles.manage");
const roleKey = Joi.string().max(60).required();

router.post(
  "/members/:id/roles",
  canRoles,
  handle(async (req, res) => {
    const { role } = validate(Joi.object({ role: roleKey }), req.body);
    await organisation.grantRole(parseId(req.params.id), role, req.member);
    res.json({ member: await members.getMember(parseId(req.params.id)) });
  })
);

router.delete(
  "/members/:id/roles/:role",
  canRoles,
  handle(async (req, res) => {
    await organisation.revokeRole(parseId(req.params.id), req.params.role, req.member);
    res.json({ member: await members.getMember(parseId(req.params.id)) });
  })
);

router.post(
  "/roles",
  canRoles,
  handle(async (req, res) => {
    const { label, color } = validate(
      Joi.object({
        label: Joi.string().trim().min(2).max(40).required(),
        color: Joi.string().pattern(/^#[0-9a-fA-F]{6}$/).default("#555555"),
      }),
      req.body
    );
    res.status(201).json({ key: await organisation.createRole(label, color, req.member) });
  })
);

router.patch(
  "/roles/:key",
  canRoles,
  handle(async (req, res) => {
    const data = validate(
      Joi.object({ label: Joi.string().trim().min(2).max(40), color: Joi.string().pattern(/^#[0-9a-fA-F]{6}$/) }).min(1),
      req.body
    );
    await organisation.updateRole(req.params.key, data, req.member);
    res.json({ ok: true });
  })
);

router.delete(
  "/roles/:key",
  canRoles,
  handle(async (req, res) => {
    await organisation.deleteRole(req.params.key, req.member);
    res.json({ ok: true });
  })
);

router.put(
  "/commissions/:key/members/:userId",
  canRoles,
  handle(async (req, res) => {
    const { level } = validate(Joi.object({ level: Joi.string().valid("elu", "suppleant").required() }), req.body);
    await organisation.setCommissionMember(req.params.key, parseId(req.params.userId), level, req.member);
    res.json({ ok: true });
  })
);

router.delete(
  "/commissions/:key/members/:userId",
  canRoles,
  handle(async (req, res) => {
    await organisation.removeCommissionMember(req.params.key, parseId(req.params.userId), req.member);
    res.json({ ok: true });
  })
);

// Journal des modifications : qui a fait quoi, quand (admin du site)
const auditSchema = Joi.object({
  domaine: Joi.string().pattern(/^[a-z_]+$/),
  membre: Joi.number().integer().positive(),
  avant: Joi.number().integer().positive(),
});
router.get(
  "/journal",
  requireAny("audit.read"),
  handle(async (req, res) => {
    const q = validate(auditSchema, req.query);
    const [page, domains] = await Promise.all([
      auditLog.listAudit({ domain: q.domaine, actorId: q.membre, before: q.avant }),
      auditLog.listDomains(),
    ]);
    res.json({ ...page, domains });
  }),
);

// Journal d'activité : connexions, parcours (pages vues) ou erreurs (admin du site)
const activitySchema = Joi.object({
  vue: Joi.string().valid(...activityLog.VIEWS).required(),
  membre: Joi.number().integer().positive(),
  avant: Joi.number().integer().positive(),
});
router.get(
  "/activite",
  requireAny("audit.read"),
  handle(async (req, res) => {
    const q = validate(activitySchema, req.query);
    res.json(await activityLog.listActivity({ view: q.vue, userId: q.membre, before: q.avant }));
  }),
);

module.exports = { router };

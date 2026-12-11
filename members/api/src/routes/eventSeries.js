const express = require("express");
const Joi = require("joi");
const { HttpError } = require("../../../../shared/http");
const { requireAuth, requirePermission } = require("../auth/middleware");
const { handle, validate, parseId } = require("../lib/route");
const series = require("../events/series");

/**
 * Répétitions régulières : modèles qui génèrent une séance par semaine.
 */
const router = express.Router();
router.use(requireAuth);
const canManage = requirePermission("events.manage");

const day = Joi.string().pattern(/^\d{4}-\d{2}-\d{2}$/).messages({ "string.pattern.base": "Date invalide" });
const time = Joi.string().pattern(/^([01]\d|2[0-3]):[0-5]\d$/).messages({ "string.pattern.base": "Heure invalide" });
const seriesFields = {
  title: Joi.string().trim().min(1).max(120),
  startTime: time,
  endTime: time,
  venueId: Joi.number().integer().positive().allow(null),
  endsOn: day,
};
const seriesCreate = Joi.object({
  ...seriesFields,
  title: seriesFields.title.required(),
  weekday: Joi.number().integer().min(1).max(7).required(),
  startTime: time.required(),
  endTime: time.required(),
  startsOn: day.required(),
  endsOn: seriesFields.endsOn.required(),
});

router.get(
  "/",
  handle(async (req, res) => {
    res.json({ series: await series.listSeries() });
  })
);

router.post(
  "/",
  canManage,
  handle(async (req, res) => {
    const data = validate(seriesCreate, req.body);
    if (data.endTime <= data.startTime) throw new HttpError(400, "La fin doit suivre le début");
    if (data.endsOn < data.startsOn) throw new HttpError(400, "La période est inversée");
    res.status(201).json(await series.createSeries({ venueId: null, ...data }, req.member));
  })
);

router.patch(
  "/:id",
  canManage,
  handle(async (req, res) => {
    const changes = validate(Joi.object(seriesFields).min(1), req.body);
    res.json({ series: await series.updateSeries(parseId(req.params.id, "Série introuvable"), changes, req.member) });
  })
);

module.exports = { router };

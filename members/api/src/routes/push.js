const express = require("express");
const Joi = require("joi");
const { requireAuth } = require("../auth/middleware");
const { handle, validate } = require("../lib/route");
const push = require("../notifications/push");

/**
 * Notifications push du membre connecté, par appareil : clé publique, abonnement, désabonnement, essai.
 */
const router = express.Router();
router.use(requireAuth);

const subscriptionSchema = Joi.object({
  endpoint: Joi.string().uri({ scheme: ["https"] }).max(1000).required(),
  keys: Joi.object({ p256dh: Joi.string().max(200).required(), auth: Joi.string().max(100).required() }).required(),
  device: Joi.string().trim().max(120).allow("", null),
});

router.get(
  "/",
  handle(async (req, res) => res.json({ publicKey: await push.publicKey(), devices: await push.devicesOf(req.member.id) }))
);

router.post(
  "/abonnements",
  handle(async (req, res) => {
    const { device, ...subscription } = validate(subscriptionSchema, req.body);
    await push.subscribe(req.member.id, subscription, device || null);
    res.status(201).json({ devices: await push.devicesOf(req.member.id) });
  })
);

router.delete(
  "/abonnements",
  handle(async (req, res) => {
    const { endpoint } = validate(Joi.object({ endpoint: Joi.string().max(1000).required() }), req.body);
    await push.unsubscribe(req.member.id, endpoint);
    res.json({ devices: await push.devicesOf(req.member.id) });
  })
);

// Notification d'essai sur tous les appareils du membre
router.post(
  "/essai",
  handle(async (req, res) => {
    const sent = await push.sendToUser(req.member.id, {
      title: "Notifications activées",
      body: "Vous serez prévenu ici des nouveaux événements et des relances.",
      link: "/agenda",
      tag: "essai",
    });
    res.json({ sent });
  })
);

module.exports = { router };

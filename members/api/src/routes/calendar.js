const express = require("express");
const { requireAuth } = require("../auth/middleware");
const { handle, parseId } = require("../lib/route");
const { HttpError } = require("../../../../shared/http");
const { createToken, hashToken } = require("../../../../shared/tokens");
const { pool } = require("../db/pool");
const { audit } = require("../lib/audit");
const { config } = require("../config");
const events = require("../events/service");
const { toICalendar } = require("../events/ical");

/**
 * Agenda dans les applications de calendrier :
 *  - GET /api/calendrier/evenements/:id.ics : un événement, à ajouter à son agenda ;
 *  - /api/calendrier/abonnement : lien d'abonnement personnel (créé, remplacé ou supprimé par le membre) ;
 *  - GET /api/calendrier/:token.ics : le flux, sans session (les applications de calendrier n'en ont pas).
 * Le lien n'est montré qu'à sa création : seule son empreinte est stockée. En créer un nouveau désactive l'ancien.
 */
const router = express.Router();
const CALENDAR_NAME = "Agenda de l'association";

const sendCalendar = (res, filename, body) => {
  res.set("Content-Type", "text/calendar; charset=utf-8");
  res.set("Content-Disposition", `attachment; filename="${filename}"`);
  res.send(body);
};

router.get(
  "/evenements/:id.ics",
  requireAuth,
  handle(async (req, res) => {
    const event = await events.getEvent(parseId(req.params.id, "Événement introuvable"));
    sendCalendar(res, `evenement-${event.id}.ics`, toICalendar([event], CALENDAR_NAME));
  })
);

router.get(
  "/abonnement",
  requireAuth,
  handle(async (req, res) => {
    const { rows } = await pool.query("SELECT calendar_token_hash IS NOT NULL AS active FROM users WHERE id = $1", [req.member.id]);
    res.json({ active: rows[0].active });
  })
);

router.post(
  "/abonnement",
  requireAuth,
  handle(async (req, res) => {
    const { token, tokenHash } = createToken();
    await pool.query("UPDATE users SET calendar_token_hash = $2 WHERE id = $1", [req.member.id, tokenHash]);
    await audit(pool, { actorId: req.member.id, action: "calendar.link", targetType: "user", targetId: req.member.id });
    res.status(201).json({ active: true, url: `${config.frontendUrl}/api/calendrier/${token}.ics` });
  })
);

router.delete(
  "/abonnement",
  requireAuth,
  handle(async (req, res) => {
    await pool.query("UPDATE users SET calendar_token_hash = NULL WHERE id = $1", [req.member.id]);
    await audit(pool, { actorId: req.member.id, action: "calendar.unlink", targetType: "user", targetId: req.member.id });
    res.json({ active: false });
  })
);

router.get(
  "/:token.ics",
  handle(async (req, res) => {
    const { rows } = await pool.query("SELECT 1 FROM users WHERE calendar_token_hash = $1 AND status = 'actif'", [
      hashToken(req.params.token),
    ]);
    if (!rows.length) throw new HttpError(404, "Lien d'agenda inconnu ou désactivé");
    sendCalendar(res, "agenda.ics", toICalendar(await events.listForCalendar(), CALENDAR_NAME));
  })
);

module.exports = { router };

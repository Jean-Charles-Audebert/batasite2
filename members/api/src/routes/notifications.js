const express = require("express");
const { HttpError } = require("../../../../shared/http");
const { config } = require("../config");
const { pool } = require("../db/pool");
const { requireAuth } = require("../auth/middleware");
const { releaseDeferred } = require("../notifications/service");

const router = express.Router();
router.use(requireAuth);

const handle = (fn) => async (req, res, next) => {
  try {
    await fn(req, res);
  } catch (err) {
    next(err);
  }
};

// GET /api/notifications : mes 50 dernières notifications + nombre de non lues
router.get(
  "/",
  handle(async (req, res) => {
    const { rows } = await pool.query(
      `SELECT id, type, title, body, link, read_at, created_at
         FROM notifications WHERE user_id = $1 ORDER BY created_at DESC LIMIT 50`,
      [req.member.id]
    );
    const { rows: c } = await pool.query(
      "SELECT COUNT(*)::int AS n FROM notifications WHERE user_id = $1 AND read_at IS NULL",
      [req.member.id]
    );
    res.json({
      unread: c[0].n,
      notifications: rows.map((n) => ({
        id: n.id,
        type: n.type,
        title: n.title,
        body: n.body,
        link: n.link,
        read: Boolean(n.read_at),
        createdAt: n.created_at,
      })),
    });
  })
);

// GET /api/notifications/unread-count : pour la pastille de la cloche
router.get(
  "/unread-count",
  handle(async (req, res) => {
    const { rows } = await pool.query(
      "SELECT COUNT(*)::int AS n FROM notifications WHERE user_id = $1 AND read_at IS NULL",
      [req.member.id]
    );
    res.json({ unread: rows[0].n });
  })
);

// POST /api/notifications/read-all
router.post(
  "/read-all",
  handle(async (req, res) => {
    await pool.query("UPDATE notifications SET read_at = now() WHERE user_id = $1 AND read_at IS NULL", [req.member.id]);
    res.json({ ok: true });
  })
);

// POST /api/notifications/:id/read
router.post(
  "/:id/read",
  handle(async (req, res) => {
    const id = Number.parseInt(req.params.id, 10);
    if (!Number.isInteger(id)) throw new HttpError(404, "Notification introuvable");
    await pool.query("UPDATE notifications SET read_at = now() WHERE id = $1 AND user_id = $2 AND read_at IS NULL", [
      id,
      req.member.id,
    ]);
    res.json({ ok: true });
  })
);

// GET /api/notifications/demo-emails : e-mails qui auraient été envoyés (mode démo uniquement)
router.get(
  "/demo-emails",
  handle(async (req, res) => {
    if (!config.demo.enabled) throw new HttpError(404, "Ressource introuvable");
    await releaseDeferred(); // état à jour même entre deux passages de la tâche périodique
    const { rows } = await pool.query(
      `SELECT id, subject, body_text, status, scheduled_at, created_at FROM outbox_emails
        WHERE user_id = $1 ORDER BY created_at DESC LIMIT 30`,
      [req.member.id]
    );
    res.json({
      emails: rows.map((e) => ({
        id: e.id,
        subject: e.subject,
        body: e.body_text,
        // differe : partira si la notification n'est pas lue avant scheduledAt ; annule : lue à temps
        status: e.status,
        scheduledAt: e.scheduled_at,
        createdAt: e.created_at,
      })),
    });
  })
);

module.exports = { router };

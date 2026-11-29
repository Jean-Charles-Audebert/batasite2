/**
 * Journal des modifications sensibles : qui a fait quoi, quand.
 * Toutes les actions y sont inscrites, y compris celles des administrateurs.
 */
const audit = (db, { actorId, action, targetType, targetId, details }) =>
  db.query(
    "INSERT INTO audit_log (actor_id, action, target_type, target_id, details) VALUES ($1, $2, $3, $4, $5)",
    [actorId, action, targetType, targetId, details ? JSON.stringify(details) : null]
  );

module.exports = { audit };

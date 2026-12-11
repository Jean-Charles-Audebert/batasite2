/**
 * Petits utilitaires communs aux routes : erreurs asynchrones, validation Joi, identifiants.
 */
const { HttpError } = require("../../../../shared/http");

// Transmet les erreurs d'un gestionnaire asynchrone à Express
const handle = (fn) => async (req, res, next) => {
  try {
    await fn(req, res);
  } catch (err) {
    next(err);
  }
};

const validate = (schema, body) => {
  const { error, value } = schema.validate(body || {}, { stripUnknown: true });
  if (error) throw new HttpError(400, error.details[0].message);
  return value;
};

// Identifiant numérique d'URL ; sinon 404 avec le message donné
const parseId = (value, notFound) => {
  const id = Number.parseInt(value, 10);
  if (!Number.isInteger(id) || String(id) !== value) throw new HttpError(404, notFound);
  return id;
};

module.exports = { handle, validate, parseId };

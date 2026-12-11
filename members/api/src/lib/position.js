/**
 * Position sur la carte d'un lieu : { lat, lon } en degrés décimaux, ou null.
 * En base, deux colonnes latitude et longitude, toutes deux remplies ou toutes deux vides.
 */
const Joi = require("joi");

const positionSchema = Joi.object({
  lat: Joi.number().min(-90).max(90).required(),
  lon: Joi.number().min(-180).max(180).required(),
}).allow(null);

// Remplace data.position par les colonnes latitude / longitude (sans effet si position est absente)
const expandPosition = (data) => {
  if (!("position" in data)) return data;
  const { position, ...rest } = data;
  return { ...rest, latitude: position?.lat ?? null, longitude: position?.lon ?? null };
};

const positionOf = (latitude, longitude) => (latitude == null ? null : { lat: latitude, lon: longitude });

module.exports = { positionSchema, expandPosition, positionOf };

/**
 * Logo par défaut de l'organisation : initiales sur un tambour stylisé, aux couleurs du thème.
 * Généré à partir de config/organisation.js (aucun fichier image propre à un client dans le code).
 */
const { organisation } = require("../config/organisation");

const escapeXml = (s) => String(s).replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`);

const initials = (name) =>
  name
    .split(/[\s-]+/)
    .filter((w) => w.length > 2 || /^[A-Z]/.test(w))
    .slice(-2)
    .map((w) => w[0].toUpperCase())
    .join("") || name.slice(0, 2).toUpperCase();

const brandLogoSvg = () => {
  const { primary = "#0f766e", primaryDark = "#115e59" } = organisation.theme || {};
  const text = escapeXml(initials(organisation.name));
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96" role="img" aria-label="${escapeXml(organisation.name)}">
  <circle cx="48" cy="48" r="46" fill="${escapeXml(primary)}"/>
  <ellipse cx="48" cy="30" rx="30" ry="9" fill="none" stroke="#fff" stroke-width="3" opacity=".55"/>
  <path d="M18 30v34c0 5 13 10 30 10s30-5 30-10V30" fill="none" stroke="#fff" stroke-width="3" opacity=".55"/>
  <circle cx="48" cy="48" r="46" fill="none" stroke="${escapeXml(primaryDark)}" stroke-width="4"/>
  <text x="48" y="60" text-anchor="middle" font-family="system-ui, sans-serif" font-size="30" font-weight="700" fill="#fff">${text}</text>
</svg>`;
};

module.exports = { brandLogoSvg, initials };

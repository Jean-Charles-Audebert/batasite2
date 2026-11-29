// Échappe un texte avant insertion dans du HTML (e-mails notamment)
const escapeHtml = (value) =>
  String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

// Retire les retours à la ligne (en-têtes d'e-mail comme le sujet)
const singleLine = (value) => String(value).replace(/[\r\n]+/g, " ").trim();

module.exports = { escapeHtml, singleLine };

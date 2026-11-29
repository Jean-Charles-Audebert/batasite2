const nodemailer = require("nodemailer");

// Transport SMTP partagé
const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST,
  port: Number(process.env.SMTP_PORT) || 587,
  secure: Number(process.env.SMTP_PORT) === 465,
  auth: {
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
  },
});

// Échappe le texte saisi par un visiteur avant de l'insérer dans un e-mail HTML
const escapeHtml = (value) =>
  String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

// Retire les retours à la ligne (en-têtes comme le sujet)
const singleLine = (value) => String(value).replace(/[\r\n]+/g, " ").trim();

module.exports = { transporter, escapeHtml, singleLine };

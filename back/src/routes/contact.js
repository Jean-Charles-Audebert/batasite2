const express = require("express");
const { transporter, escapeHtml, singleLine } = require("../utils/mail");
const { contactLimiter } = require("../middlewares/rateLimit");
const router = express.Router();

const LIMITS = { name: 100, email: 254, message: 5000 };
const emailRegex = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/;

const SUCCESS = {
  success: true,
  message: "Votre message a été envoyé avec succès",
};

// POST /api/contact - Envoyer un email de contact
router.post("/", contactLimiter, async (req, res) => {
  try {
    const { name, email, message, website } = req.body || {};

    // Pot de miel : champ caché que seuls les robots remplissent
    if (website) {
      return res.status(200).json(SUCCESS);
    }

    if (typeof name !== "string" || typeof email !== "string" || typeof message !== "string") {
      return res.status(400).json({ error: "Tous les champs sont requis" });
    }

    const cleanName = singleLine(name);
    const cleanEmail = email.trim();
    const cleanMessage = message.trim();

    if (!cleanName || !cleanEmail || !cleanMessage) {
      return res.status(400).json({ error: "Tous les champs sont requis" });
    }

    if (
      cleanName.length > LIMITS.name ||
      cleanEmail.length > LIMITS.email ||
      cleanMessage.length > LIMITS.message
    ) {
      return res.status(400).json({ error: "Un des champs est trop long" });
    }

    if (!emailRegex.test(cleanEmail)) {
      return res.status(400).json({ error: "Email invalide" });
    }

    const safeName = escapeHtml(cleanName);
    const safeEmail = escapeHtml(cleanEmail);
    const safeMessage = escapeHtml(cleanMessage).replace(/\n/g, "<br>");

    // Envoi de l'email au CLIENT_EMAIL
    await transporter.sendMail({
      from: process.env.SMTP_FROM_NOREPLY,
      to: process.env.CLIENT_EMAIL,
      subject: `Contact site Batala ${cleanName}`,
      text: `De : ${cleanName}\nEmail : ${cleanEmail}\n\n${cleanMessage}`,
      html: `
        <h2>Nouveau message de contact</h2>
        <p><strong>De :</strong> ${safeName}</p>
        <p><strong>Email :</strong> ${safeEmail}</p>
        <p><strong>Message :</strong></p>
        <p>${safeMessage}</p>
      `,
      replyTo: cleanEmail,
    });

    // Accusé de réception : texte fixe uniquement (aucun contenu saisi par le visiteur),
    // pour que le formulaire ne puisse pas servir à envoyer des messages à des tiers
    await transporter.sendMail({
      from: process.env.SMTP_FROM_NOREPLY,
      to: cleanEmail,
      subject: "Votre message a bien été reçu",
      replyTo: process.env.CLIENT_EMAIL,
      text: "Bonjour,\n\nNous avons bien reçu votre message. Notre équipe vous répondra dans les meilleurs délais.\n\nCordialement,\nL'équipe Batala La Rochelle",
      html: `
        <h2>Merci pour votre message</h2>
        <p>Bonjour,</p>
        <p>Nous avons bien reçu votre message. Notre équipe vous répondra dans les meilleurs délais.</p>
        <p>Cordialement,</p>
        <p>L'équipe Batala La Rochelle</p>
      `,
    });

    res.status(200).json(SUCCESS);
  } catch (error) {
    console.error("Erreur lors de l'envoi du message:", error);
    res.status(500).json({
      error: "Erreur lors de l'envoi du message",
    });
  }
});

module.exports = router;

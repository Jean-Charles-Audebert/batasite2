import { useState, useEffect, useRef } from "react";
import { contactService } from "../services/api";

const EMPTY_FORM = { name: "", email: "", message: "", website: "", rgpdConsent: false };

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([tabindex="-1"]), textarea:not([disabled])';

/**
 * Fenêtre de contact accessible :
 * focus placé dans la fenêtre à l'ouverture, Échap pour fermer, Tab qui reste dans la fenêtre,
 * focus rendu à l'élément d'origine à la fermeture, messages annoncés aux lecteurs d'écran.
 */
export const ContactModal = ({ open, onClose }) => {
  const [form, setForm] = useState(EMPTY_FORM);
  const [sending, setSending] = useState(false);
  const [status, setStatus] = useState(null); // { type: "success" | "error", text }
  const dialogRef = useRef(null);
  const firstFieldRef = useRef(null);
  const openerRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;

    openerRef.current = document.activeElement;
    firstFieldRef.current?.focus();

    const onKeyDown = (e) => {
      if (e.key === "Escape") {
        onClose();
        return;
      }
      if (e.key !== "Tab" || !dialogRef.current) return;
      const items = [...dialogRef.current.querySelectorAll(FOCUSABLE)];
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      openerRef.current?.focus?.();
    };
  }, [open, onClose]);

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;
    setForm((prev) => ({ ...prev, [name]: type === "checkbox" ? checked : value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSending(true);
    setStatus(null);

    try {
      await contactService.sendContactMessage(form.name, form.email, form.message, form.website);
      setStatus({ type: "success", text: "Message envoyé avec succès !" });
      setForm(EMPTY_FORM);
      setTimeout(() => {
        onClose();
        setStatus(null);
      }, 2000);
    } catch (error) {
      setStatus({ type: "error", text: error.message });
    } finally {
      setSending(false);
    }
  };

  return (
    <div
      className="contact-modal"
      id="contact-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="contact-modal-title"
      aria-hidden={open ? "false" : "true"}
      inert={!open}
      style={{ visibility: open ? "visible" : "hidden" }}
      data-state={open ? "open" : "closed"}
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="contact-modal-content" ref={dialogRef}>
        <button type="button" className="close-contact-modal" onClick={onClose} aria-label="Fermer la fenêtre de contact">
          &times;
        </button>

        <h2 id="contact-modal-title">Contactez Batala La Rochelle</h2>

        <form onSubmit={handleSubmit}>
          <label htmlFor="name">Nom</label>
          <input
            ref={firstFieldRef}
            id="name"
            name="name"
            autoComplete="name"
            value={form.name}
            onChange={handleChange}
            maxLength={100}
            required
          />

          <label htmlFor="email">Email</label>
          <input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            value={form.email}
            onChange={handleChange}
            maxLength={254}
            required
          />

          <label htmlFor="message">Message</label>
          <textarea
            id="message"
            name="message"
            rows="4"
            value={form.message}
            onChange={handleChange}
            maxLength={5000}
            required
          />

          {/* Pot de miel : invisible pour les humains, rempli par les robots */}
          <input
            name="website"
            value={form.website}
            onChange={handleChange}
            tabIndex={-1}
            autoComplete="off"
            aria-hidden="true"
            style={{ position: "absolute", left: "-10000px", width: 1, height: 1, overflow: "hidden" }}
          />

          <div className="contact-consent">
            <input
              type="checkbox"
              id="rgpdConsent"
              name="rgpdConsent"
              checked={form.rgpdConsent}
              onChange={handleChange}
              required
            />
            <label htmlFor="rgpdConsent">
              J'accepte que mes données soient collectées et traitées pour répondre à ma demande
            </label>
          </div>

          <div className="contact-message" role="status" aria-live="polite">
            {status && `${status.type === "success" ? "✅" : "❌"} ${status.text}`}
          </div>

          <button type="submit" disabled={sending || !form.rgpdConsent}>
            {sending ? "Envoi..." : "Envoyer"}
          </button>
        </form>
      </div>
    </div>
  );
};

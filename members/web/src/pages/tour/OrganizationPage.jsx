import { useEffect, useState } from "react";
import { tourApi } from "../../lib/api";
import { useSession } from "../../lib/session";
import { AdminNav } from "../admin/AdminNav";
import { TourNav } from "./TourNav";

const FIELDS = [
  ["name", "Nom de l'association", 120],
  ["address", "Adresse", 200],
  ["postalCode", "Code postal", 10],
  ["city", "Ville", 80],
  ["email", "E-mail", 160],
  ["phone", "Téléphone", 30],
  ["website", "Site web", 160],
  ["siret", "SIRET", 17],
  ["rna", "Numéro RNA (W…)", 20],
  ["paymentDays", "Délai de paiement des factures (jours)", 3],
];
const TEXTS = [
  ["legalNotes", "Mentions légales (pied de page)", 500, "Association loi 1901 — TVA non applicable, article 293 B du CGI."],
  ["quoteTerms", "Conditions imprimées sur chaque devis", 1000, "Acompte, repas des musiciens, « Bon pour accord »…"],
  ["invoiceTerms", "Règlement des factures", 1000, "Virement (IBAN…), chèque à l'ordre de…, pénalités de retard…"],
];

/**
 * Coordonnées de l'association imprimées sur les devis et les factures : la Com' Tour les tient à jour.
 */
export const OrganizationPage = () => {
  const { can } = useSession();
  const canManage = can("tour.manage");
  const [form, setForm] = useState(null);
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    tourApi
      .organization()
      .then((org) => setForm(Object.fromEntries(Object.entries(org).map(([k, v]) => [k, v ?? ""]))))
      .catch((err) => setMessage({ error: true, text: err.message }));
  }, []);

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await tourApi.saveOrganization({ ...form, paymentDays: Number(form.paymentDays) });
      setMessage({ text: "Coordonnées enregistrées." });
    } catch (err) {
      setMessage({ error: true, text: err.message });
    }
    setBusy(false);
  };

  return (
    <section className="admin">
      <h1>Gestion</h1>
      <AdminNav />
      <TourNav />
      {!form ? (
        <p className="muted" role="status">
          {message?.text || "Chargement…"}
        </p>
      ) : (
        <form onSubmit={submit} className="card client-form">
          <p className="muted small">Ces informations figurent en en-tête et en pied de page des devis et des factures.</p>
          <fieldset disabled={!canManage} className="plain-fieldset">
            {FIELDS.map(([key, label, max]) => (
              <div key={key}>
                <label htmlFor={`org-${key}`}>{label}</label>
                <input
                  id={`org-${key}`}
                  type={{ email: "email", paymentDays: "number" }[key] || "text"}
                  value={form[key]}
                  onChange={set(key)}
                  maxLength={max}
                  required={key === "name"}
                />
              </div>
            ))}
            {TEXTS.map(([key, label, max, placeholder]) => (
              <div key={key}>
                <label htmlFor={`org-${key}`}>{label}</label>
                <textarea
                  id={`org-${key}`}
                  value={form[key]}
                  onChange={set(key)}
                  rows={3}
                  maxLength={max}
                  placeholder={placeholder}
                />
              </div>
            ))}
          </fieldset>
          {message && (
            <p className={message.error ? "form-error" : "muted"} role="status">
              {message.text}
            </p>
          )}
          {canManage && (
            <div className="form-actions">
              <button type="submit" className="btn btn-primary btn-small" disabled={busy}>
                Enregistrer
              </button>
            </div>
          )}
        </form>
      )}
    </section>
  );
};

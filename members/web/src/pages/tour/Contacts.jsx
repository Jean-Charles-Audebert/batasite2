import { useState } from "react";
import { tourApi } from "../../lib/api";

// Saisie d'un contact : nom, rôle, téléphone, e-mail
const ContactForm = ({ contact, onCancel, onSave }) => {
  const key = contact?.id ?? "new";
  const [form, setForm] = useState({
    name: contact?.name || "",
    role: contact?.role || "",
    phone: contact?.phone || "",
    email: contact?.email || "",
  });
  const set = (field) => (e) => setForm((f) => ({ ...f, [field]: e.target.value }));
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSave(form);
      }}
      className="account-form"
    >
      <div className="entry-form-row">
        <div>
          <label htmlFor={`ct-name-${key}`}>Nom</label>
          <input id={`ct-name-${key}`} value={form.name} onChange={set("name")} required maxLength={120} />
        </div>
        <div>
          <label htmlFor={`ct-role-${key}`}>Rôle</label>
          <input
            id={`ct-role-${key}`}
            value={form.role}
            onChange={set("role")}
            maxLength={120}
            placeholder="Service animation…"
          />
        </div>
      </div>
      <div className="entry-form-row">
        <div>
          <label htmlFor={`ct-phone-${key}`}>Téléphone</label>
          <input id={`ct-phone-${key}`} type="tel" value={form.phone} onChange={set("phone")} maxLength={30} />
        </div>
        <div>
          <label htmlFor={`ct-email-${key}`}>E-mail</label>
          <input id={`ct-email-${key}`} type="email" value={form.email} onChange={set("email")} maxLength={160} />
        </div>
      </div>
      <div className="form-actions">
        <button type="button" className="btn btn-ghost btn-small" onClick={onCancel}>
          Annuler
        </button>
        <button type="submit" className="btn btn-primary btn-small">
          Enregistrer
        </button>
      </div>
    </form>
  );
};

/**
 * Contacts d'un client : le principal en premier (proposé comme organisateur), appel et e-mail en un geste.
 */
export const Contacts = ({ client, canManage, onChange }) => {
  const [editing, setEditing] = useState(null); // id du contact, « new » ou null
  const [error, setError] = useState(null);
  const run = async (action) => {
    setError(null);
    try {
      onChange(await action());
      setEditing(null);
    } catch (err) {
      setError(err.message);
    }
  };
  const save = (id) => (data) => run(() => tourApi.saveContact(client.id, id, data));

  return (
    <div className="card">
      <h2>Contacts</h2>
      <ul className="reference-list">
        {client.contacts.map((c) =>
          editing === c.id ? (
            <li key={c.id}>
              <ContactForm contact={c} onCancel={() => setEditing(null)} onSave={save(c.id)} />
            </li>
          ) : (
            <li key={c.id} className="reference-row">
              <span>
                {c.name}
                {c.role && <span className="muted small"> · {c.role}</span>}
                {c.isPrimary && <span className="chip chip-free contact-primary">Principal</span>}
                <br />
                <span className="small">
                  {c.phone && <a href={`tel:${c.phone.replace(/\s/g, "")}`}>{c.phone}</a>}
                  {c.phone && c.email && " · "}
                  {c.email && <a href={`mailto:${c.email}`}>{c.email}</a>}
                </span>
              </span>
              {canManage && (
                <span className="row-actions">
                  <button type="button" className="btn btn-ghost btn-small" onClick={() => setEditing(c.id)}>
                    Modifier
                  </button>
                  {!c.isPrimary && (
                    <button type="button" className="btn btn-ghost btn-small" onClick={() => save(c.id)({ isPrimary: true })}>
                      Principal
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn-ghost btn-small"
                    onClick={() => window.confirm(`Retirer ${c.name} ?`) && run(() => tourApi.removeContact(client.id, c.id))}
                  >
                    Retirer
                  </button>
                </span>
              )}
            </li>
          ),
        )}
      </ul>
      {!client.contacts.length && <p className="muted small">Aucun contact.</p>}
      {error && <p className="form-error">{error}</p>}
      {canManage &&
        (editing === "new" ? (
          <ContactForm onCancel={() => setEditing(null)} onSave={save(null)} />
        ) : (
          <button type="button" className="btn btn-secondary btn-small" onClick={() => setEditing("new")}>
            + Ajouter un contact
          </button>
        ))}
    </div>
  );
};

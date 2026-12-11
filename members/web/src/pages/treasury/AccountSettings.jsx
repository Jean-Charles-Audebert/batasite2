import { useState } from "react";
import { treasuryApi } from "../../lib/api";
import { euros, shortDay, todayIso } from "./money";

// Saisie d'un compte : libellé, solde d'ouverture et sa date (relevé de référence)
const AccountForm = ({ account, onCancel, onSave }) => {
  const [form, setForm] = useState({
    label: account?.label || "",
    openingBalance: account ? String(account.openingBalance) : "",
    openingOn: account?.openingOn || todayIso(),
  });
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const submit = async (e) => {
    e.preventDefault();
    const ok = await onSave({ ...form, openingBalance: Number(form.openingBalance.replace(",", ".")) });
    if (ok) onCancel();
  };
  return (
    <form onSubmit={submit} className="account-form">
      <label htmlFor={`af-label-${account?.id ?? "new"}`}>Nom du compte</label>
      <input
        id={`af-label-${account?.id ?? "new"}`}
        value={form.label}
        onChange={set("label")}
        required
        maxLength={80}
        placeholder="Compte courant, livret, caisse…"
      />
      <div className="entry-form-row">
        <div>
          <label htmlFor={`af-balance-${account?.id ?? "new"}`}>Solde (€)</label>
          <input
            id={`af-balance-${account?.id ?? "new"}`}
            value={form.openingBalance}
            onChange={set("openingBalance")}
            required
            inputMode="decimal"
            pattern="-?\d+([.,]\d{1,2})?"
          />
        </div>
        <div>
          <label htmlFor={`af-day-${account?.id ?? "new"}`}>au</label>
          <input id={`af-day-${account?.id ?? "new"}`} type="date" value={form.openingOn} onChange={set("openingOn")} required />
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
 * Comptes de l'association dans les réglages : solde d'ouverture (d'après un relevé), compte par défaut, archivage.
 */
export const AccountSettings = ({ accounts, canManage, run }) => {
  const [editing, setEditing] = useState(null); // id du compte, « new » ou null
  const save = (id) => (data) => run(() => treasuryApi.saveAccount(id, data));

  return (
    <div className="card">
      <h2>Comptes</h2>
      <p className="muted small">
        Chaque compte part d'un solde relevé à une date ; les écritures réglées sur ce compte à partir de cette date font évoluer
        son solde.
      </p>
      <ul className="reference-list">
        {accounts.map((a) =>
          editing === a.id ? (
            <li key={a.id}>
              <AccountForm account={a} onCancel={() => setEditing(null)} onSave={save(a.id)} />
            </li>
          ) : (
            <li key={a.id} className={`reference-row ${a.archived ? "is-archived" : ""}`}>
              <span>
                {a.label}{" "}
                <span className="muted small">
                  {euros(a.openingBalance)} au {shortDay(a.openingOn)}
                  {a.isDefault && " · par défaut"}
                  {a.archived && " · archivé"}
                </span>
              </span>
              {canManage && (
                <span className="row-actions">
                  <button type="button" className="btn btn-ghost btn-small" onClick={() => setEditing(a.id)}>
                    Modifier
                  </button>
                  {!a.isDefault && !a.archived && (
                    <button type="button" className="btn btn-ghost btn-small" onClick={() => save(a.id)({ isDefault: true })}>
                      Par défaut
                    </button>
                  )}
                  {!a.isDefault && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-small"
                      onClick={() => save(a.id)({ archived: !a.archived })}
                    >
                      {a.archived ? "Réactiver" : "Archiver"}
                    </button>
                  )}
                </span>
              )}
            </li>
          ),
        )}
      </ul>
      {canManage &&
        (editing === "new" ? (
          <AccountForm onCancel={() => setEditing(null)} onSave={save(null)} />
        ) : (
          <button type="button" className="btn btn-secondary btn-small" onClick={() => setEditing("new")}>
            + Ajouter un compte
          </button>
        ))}
    </div>
  );
};

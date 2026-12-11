import { useState } from "react";
import { treasuryApi } from "../../lib/api";
import { euros, shortDay, todayIso } from "./money";

// Saisie d'un virement interne : de quel compte vers quel compte, combien, quel jour
const TransferForm = ({ accounts, onCancel, onSaved }) => {
  const [form, setForm] = useState({
    fromAccountId: String(accounts[0]?.id || ""),
    toAccountId: String(accounts[1]?.id || ""),
    amount: "",
    day: todayIso(),
    label: "",
  });
  const [error, setError] = useState(null);
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const submit = async (e) => {
    e.preventDefault();
    setError(null);
    try {
      await treasuryApi.addTransfer({
        ...form,
        fromAccountId: Number(form.fromAccountId),
        toAccountId: Number(form.toAccountId),
        amount: Number(form.amount.replace(",", ".")),
      });
      onSaved();
    } catch (err) {
      setError(err.message);
    }
  };
  const select = (key, label) => (
    <div>
      <label htmlFor={`tf-${key}`}>{label}</label>
      <select id={`tf-${key}`} value={form[key]} onChange={set(key)} required>
        {accounts.map((a) => (
          <option key={a.id} value={a.id}>
            {a.label}
          </option>
        ))}
      </select>
    </div>
  );
  return (
    <form onSubmit={submit} className="account-form">
      <div className="entry-form-row">
        {select("fromAccountId", "Du compte")}
        {select("toAccountId", "Vers")}
      </div>
      <div className="entry-form-row">
        <div>
          <label htmlFor="tf-amount">Montant (€)</label>
          <input
            id="tf-amount"
            value={form.amount}
            onChange={set("amount")}
            required
            inputMode="decimal"
            pattern="\d+([.,]\d{1,2})?"
          />
        </div>
        <div>
          <label htmlFor="tf-day">Le</label>
          <input id="tf-day" type="date" value={form.day} onChange={set("day")} required />
        </div>
      </div>
      <label htmlFor="tf-label">Libellé (facultatif)</label>
      <input id="tf-label" value={form.label} onChange={set("label")} maxLength={160} placeholder="Dépôt de la caisse…" />
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <div className="form-actions">
        <button type="button" className="btn btn-ghost btn-small" onClick={onCancel}>
          Annuler
        </button>
        <button type="submit" className="btn btn-primary btn-small">
          Enregistrer le virement
        </button>
      </div>
    </form>
  );
};

/**
 * Virements internes de l'exercice : ils déplacent l'argent d'un compte à l'autre sans être ni recette ni dépense.
 */
export const Transfers = ({ transfers, accounts, canManage, onChange }) => {
  const [adding, setAdding] = useState(false);
  const remove = async (t) => {
    if (!window.confirm(`Supprimer le virement « ${t.label} » de ${euros(t.amount)} ?`)) return;
    await treasuryApi.removeTransfer(t.id);
    onChange();
  };
  const active = accounts.filter((a) => !a.archived);

  return (
    <div className="card">
      <h2>Virements internes</h2>
      {canManage &&
        active.length > 1 &&
        (adding ? (
          <TransferForm
            accounts={active}
            onCancel={() => setAdding(false)}
            onSaved={() => {
              setAdding(false);
              onChange();
            }}
          />
        ) : (
          <button type="button" className="btn btn-secondary btn-small" onClick={() => setAdding(true)}>
            + Virement entre comptes
          </button>
        ))}
      <ul className="reference-list transfer-list">
        {transfers.map((t) => (
          <li key={t.id} className="reference-row">
            <span>
              {t.label} · <strong>{euros(t.amount)}</strong>
              <br />
              <span className="muted small">
                {shortDay(t.day)} · {t.from} → {t.to}
              </span>
            </span>
            {canManage && (
              <span className="row-actions">
                <button
                  type="button"
                  className="btn btn-ghost btn-small"
                  onClick={() => remove(t)}
                  aria-label="Supprimer le virement"
                >
                  ×
                </button>
              </span>
            )}
          </li>
        ))}
      </ul>
      {!transfers.length && <p className="muted small">Aucun virement sur cet exercice.</p>}
    </div>
  );
};

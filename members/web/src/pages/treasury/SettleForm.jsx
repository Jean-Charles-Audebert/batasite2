import { useState } from "react";
import { treasuryApi } from "../../lib/api";
import { todayIso } from "./money";

/**
 * Règlement d'une écriture prévue : date, compte, mode de paiement et référence (n° de chèque, de virement…).
 * Avec `amount` et `save`, il sert aussi à encaisser un paiement (montant modifiable) ailleurs, comme sur une facture.
 */
export const SettleForm = ({
  entry,
  references,
  onCancel,
  onSaved,
  amount,
  save = (data) => treasuryApi.settle(entry.id, data),
}) => {
  const active = references.paymentMethods.filter((m) => !m.archived);
  const accounts = references.accounts.filter((a) => !a.archived || a.id === entry.account?.id);
  const [form, setForm] = useState({
    paidOn: entry.paidOn || todayIso(),
    accountId: String(entry.account?.id || accounts.find((a) => a.isDefault)?.id || ""),
    paymentMethodId: String(entry.paymentMethod?.id || active[0]?.id || ""),
    reference: entry.reference || "",
    ...(amount !== undefined && { amount: String(amount) }),
  });
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await onSaved(
        await save({
          ...form,
          accountId: Number(form.accountId),
          paymentMethodId: Number(form.paymentMethodId),
          ...(amount !== undefined && { amount: Number(form.amount.replace(",", ".")) }),
        }),
      );
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="settle-form">
      {amount !== undefined && (
        <>
          <label htmlFor={`sf-amount-${entry.id}`}>Montant (€)</label>
          <input id={`sf-amount-${entry.id}`} value={form.amount} onChange={set("amount")} inputMode="decimal" required />
        </>
      )}
      <div className="entry-form-row">
        <div>
          <label htmlFor={`sf-day-${entry.id}`}>Réglée le</label>
          <input id={`sf-day-${entry.id}`} type="date" value={form.paidOn} onChange={set("paidOn")} required />
        </div>
        <div>
          <label htmlFor={`sf-method-${entry.id}`}>Mode</label>
          <select id={`sf-method-${entry.id}`} value={form.paymentMethodId} onChange={set("paymentMethodId")} required>
            {active.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </select>
        </div>
      </div>
      <label htmlFor={`sf-account-${entry.id}`}>Compte</label>
      <select id={`sf-account-${entry.id}`} value={form.accountId} onChange={set("accountId")} required>
        {accounts.map((a) => (
          <option key={a.id} value={a.id}>
            {a.label}
          </option>
        ))}
      </select>
      <label htmlFor={`sf-ref-${entry.id}`}>Référence (facultatif)</label>
      <input
        id={`sf-ref-${entry.id}`}
        value={form.reference}
        onChange={set("reference")}
        maxLength={80}
        placeholder="N° de chèque…"
      />
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <div className="form-actions">
        <button type="button" className="btn btn-ghost btn-small" onClick={onCancel}>
          Annuler
        </button>
        <button type="submit" className="btn btn-primary btn-small" disabled={busy}>
          Enregistrer le règlement
        </button>
      </div>
    </form>
  );
};

import { useState } from "react";
import { treasuryApi } from "../../lib/api";
import { todayIso } from "./money";

/**
 * Règlement d'une écriture prévue : date, mode de paiement et référence (n° de chèque, de virement…).
 */
export const SettleForm = ({ entry, methods, onCancel, onSaved }) => {
  const active = methods.filter((m) => !m.archived);
  const [form, setForm] = useState({
    paidOn: entry.paidOn || todayIso(),
    paymentMethodId: String(entry.paymentMethod?.id || active[0]?.id || ""),
    reference: entry.reference || "",
  });
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await onSaved(await treasuryApi.settle(entry.id, { ...form, paymentMethodId: Number(form.paymentMethodId) }));
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="settle-form">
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

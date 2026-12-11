import { useState } from "react";
import { treasuryApi } from "../../lib/api";
import { shortDay, todayIso } from "./money";

const toForm = (entry) => ({
  kind: entry?.kind || "depense",
  label: entry?.label || "",
  amount: entry ? String(entry.amount) : "",
  categoryId: entry?.category ? String(entry.category.id) : "",
  commissionId: entry?.commission ? String(entry.commission.id) : "",
  dueOn: entry?.dueOn || todayIso(),
  eventId: entry?.event ? String(entry.event.id) : "",
  notes: entry?.notes || "",
});

const toPayload = (form) => ({
  kind: form.kind,
  label: form.label,
  amount: Number(form.amount.replace(",", ".")),
  categoryId: form.categoryId ? Number(form.categoryId) : null,
  commissionId: form.commissionId ? Number(form.commissionId) : null,
  dueOn: form.dueOn,
  eventId: form.eventId ? Number(form.eventId) : null,
  notes: form.notes,
});

/**
 * Saisie ou modification d'une écriture : type, libellé, montant, catégorie (rangée par commission), date prévue.
 * Choisir une catégorie reprend sa commission ; sans catégorie, la commission se choisit à part.
 */
export const EntryForm = ({ entry, references, onCancel, onSaved }) => {
  const [form, setForm] = useState(() => toForm(entry));
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const usable = references.categories.filter(
    (c) => (!c.archived || String(c.id) === form.categoryId) && (c.kind === "les_deux" || c.kind === form.kind),
  );
  const groups = [{ id: null, label: "Générales" }, ...references.commissions]
    .map((g) => ({ ...g, categories: usable.filter((c) => c.commissionId === g.id) }))
    .filter((g) => g.categories.length);

  const pickKind = (kind) => setForm((f) => ({ ...f, kind, categoryId: "" }));
  const pickCategory = (e) => {
    const category = references.categories.find((c) => String(c.id) === e.target.value);
    setForm((f) => ({
      ...f,
      categoryId: e.target.value,
      commissionId: category?.commissionId ? String(category.commissionId) : f.commissionId,
    }));
  };

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const payload = toPayload(form);
      await onSaved(entry ? await treasuryApi.updateEntry(entry.id, payload) : await treasuryApi.createEntry(payload));
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="card entry-form">
      <div className="segmented" role="group" aria-label="Type d'écriture">
        <button type="button" className={form.kind === "depense" ? "active" : ""} onClick={() => pickKind("depense")}>
          Dépense
        </button>
        <button type="button" className={form.kind === "recette" ? "active" : ""} onClick={() => pickKind("recette")}>
          Recette
        </button>
      </div>
      <label htmlFor="ef-label">Libellé</label>
      <input
        id="ef-label"
        value={form.label}
        onChange={set("label")}
        required
        maxLength={160}
        placeholder="Achat de peaux, cachet…"
      />
      <div className="entry-form-row">
        <div>
          <label htmlFor="ef-amount">Montant (€)</label>
          <input
            id="ef-amount"
            value={form.amount}
            onChange={set("amount")}
            required
            inputMode="decimal"
            pattern="\d+([.,]\d{1,2})?"
          />
        </div>
        <div>
          <label htmlFor="ef-due">Date prévue</label>
          <input id="ef-due" type="date" value={form.dueOn} onChange={set("dueOn")} required />
        </div>
      </div>
      <label htmlFor="ef-category">Catégorie</label>
      <select id="ef-category" value={form.categoryId} onChange={pickCategory}>
        <option value="">Sans catégorie</option>
        {groups.map((g) => (
          <optgroup key={g.id ?? "general"} label={g.label}>
            {g.categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
      <label htmlFor="ef-commission">Commission</label>
      <select id="ef-commission" value={form.commissionId} onChange={set("commissionId")}>
        <option value="">Aucune (association)</option>
        {references.commissions.map((c) => (
          <option key={c.id} value={c.id}>
            {c.label}
          </option>
        ))}
      </select>
      <label htmlFor="ef-event">Prestation (facultatif)</label>
      <select id="ef-event" value={form.eventId} onChange={set("eventId")}>
        <option value="">Aucune</option>
        {references.prestations.map((p) => (
          <option key={p.id} value={p.id}>
            {p.title} · {shortDay(p.day)}
          </option>
        ))}
      </select>
      <label htmlFor="ef-notes">Notes (facultatif)</label>
      <textarea id="ef-notes" value={form.notes} onChange={set("notes")} rows={2} maxLength={2000} />
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <div className="form-actions">
        <button type="button" className="btn btn-ghost" onClick={onCancel}>
          Annuler
        </button>
        <button type="submit" className="btn btn-primary" disabled={busy}>
          Enregistrer
        </button>
      </div>
    </form>
  );
};

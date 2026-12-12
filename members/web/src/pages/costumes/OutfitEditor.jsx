import { useState } from "react";
import { costumesApi } from "../../lib/api";

// Rôle de chaque pièce dans la dotation : clé envoyée à l'API, partie de costume attendue, libellé
const SLOTS = [
  ["top", "haut", "Haut"],
  ["bottom", "bas", "Bas"],
  ["single", "tunique", "Ou tunique (remplace haut et bas)"],
];

/**
 * Choix de la dotation d'un pupitre pour une coupe : le haut et le bas (ou la tunique, pour les femmes), chacun pris
 * dans l'une des collections en service.
 */
export const OutfitEditor = ({ season, outfit, collections, onCancel, onSaved }) => {
  const [form, setForm] = useState(Object.fromEntries(SLOTS.map(([key]) => [key, String(outfit[key]?.id ?? "")])));
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const choose = (key) => (e) =>
    setForm((f) => ({
      ...f,
      [key]: e.target.value,
      // Une pièce unique remplace haut et bas, et inversement
      ...(key === "single" && e.target.value ? { top: "", bottom: "" } : {}),
      ...(key !== "single" && e.target.value ? { single: "" } : {}),
    }));

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const pieces = Object.fromEntries(SLOTS.map(([key]) => [`${key}PieceId`, form[key] ? Number(form[key]) : null]));
      onSaved(await costumesApi.setOutfit(season.id, outfit.pupitre, outfit.cut, pieces));
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <form className="outfit-form" onSubmit={submit}>
      {SLOTS.map(([key, part, label]) => {
        const id = `of-${outfit.pupitre}-${outfit.cut}-${key}`;
        const choices = collections.flatMap((c) =>
          c.pieces.filter((p) => p.part === part && p.cut === outfit.cut).map((p) => ({ ...p, c })),
        );
        return (
          choices.length > 0 && (
            <div key={key}>
              <label htmlFor={id}>{label}</label>
              <select id={id} value={form[key]} onChange={choose(key)}>
                <option value="">—</option>
                {choices.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.c.name} ({p.available} dispo)
                  </option>
                ))}
              </select>
            </div>
          )
        );
      })}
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

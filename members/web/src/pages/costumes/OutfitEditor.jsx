import { useState } from "react";
import { costumesApi } from "../../lib/api";
import { pieceLabel } from "./costumeLabels";

// Rôle de chaque pièce dans la dotation : clé envoyée à l'API, partie de costume attendue, libellé
const SLOTS = [
  ["top", "haut", "Haut"],
  ["bottom", "bas", "Bas"],
  ["single", "unique", "Ou pièce unique (remplace haut et bas)"],
];

/**
 * Choix de la dotation d'un pupitre pour une coupe : haut et bas, ou pièce unique, parmi les pièces de toutes les
 * collections en service, de la bonne coupe ou mixtes.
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
        return (
          <div key={key}>
            <label htmlFor={id}>{label}</label>
            <select id={id} value={form[key]} onChange={choose(key)}>
              <option value="">—</option>
              {collections.map((c) => {
                const pieces = c.pieces.filter((p) => p.part === part && [outfit.cut, "mixte"].includes(p.cut));
                return (
                  pieces.length > 0 && (
                    <optgroup key={c.id} label={c.name}>
                      {pieces.map((p) => (
                        <option key={p.id} value={p.id}>
                          {pieceLabel(p)} ({p.available} dispo)
                        </option>
                      ))}
                    </optgroup>
                  )
                );
              })}
            </select>
          </div>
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

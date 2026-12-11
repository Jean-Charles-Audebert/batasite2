import { useState } from "react";
import { MemberPicker } from "../../components/MemberPicker";
import { costumesApi } from "../../lib/api";

// Choix initial pour une pièce : la taille proposée, sauf si le membre l'a déjà
const initialChoice = (p) => ({ take: Boolean(p.suggestedSize) && !p.currentSize, size: p.suggestedSize || "" });

/**
 * Habiller un membre pour la saison : choix du membre et de la variante, puis une taille par pièce
 * (proposée d'après son profil et le stock disponible).
 */
export const DressMember = ({ collection, onDone, onCancel }) => {
  const [member, setMember] = useState(null);
  const [variant, setVariant] = useState(collection.variants[0] || "");
  const [proposal, setProposal] = useState(null);
  const [choices, setChoices] = useState({});
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = async (m, v) => {
    setError(null);
    try {
      const data = await costumesApi.suggestion(collection.id, m.id, v);
      setProposal(data);
      setChoices(Object.fromEntries(data.pieces.map((p) => [p.id, initialChoice(p)])));
    } catch (err) {
      setError(err.message);
    }
  };
  const pick = (m) => {
    setMember(m);
    load(m, variant);
  };
  const changeVariant = (e) => {
    setVariant(e.target.value);
    load(member, e.target.value);
  };
  const choose = (id, change) => setChoices((c) => ({ ...c, [id]: { ...c[id], ...change } }));

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const items = proposal.pieces.filter((p) => choices[p.id].take).map((p) => ({ pieceId: p.id, size: choices[p.id].size }));
      const { collection: updated } = await costumesApi.assign(collection.id, member.id, items);
      onDone(updated);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  if (!member) {
    return (
      <>
        <MemberPicker onPick={pick} />
        <div className="form-actions">
          <button type="button" className="btn btn-ghost" onClick={onCancel}>
            Annuler
          </button>
        </div>
      </>
    );
  }

  const profile = proposal?.member;
  return (
    <form onSubmit={submit}>
      <p>
        <strong>{member.displayName}</strong>
        {profile && (
          <span className="muted small">
            {" "}
            · profil : haut {profile.topSize || "?"}, bas {profile.bottomSize || "?"}
          </span>
        )}
      </p>
      {collection.variants.length > 0 && (
        <>
          <label htmlFor="dm-variant">Variante</label>
          <select id="dm-variant" value={variant} onChange={changeVariant}>
            {collection.variants.map((v) => (
              <option key={v} value={v}>
                {v}
              </option>
            ))}
          </select>
        </>
      )}
      {proposal && (
        <ul className="dress-list">
          {proposal.pieces.map((p) => (
            <li key={p.id}>
              <label className="check">
                <input
                  type="checkbox"
                  checked={choices[p.id].take}
                  disabled={Boolean(p.currentSize)}
                  onChange={(e) => choose(p.id, { take: e.target.checked })}
                />
                {p.name}
              </label>
              {p.currentSize ? (
                <span className="muted small">a déjà la taille {p.currentSize}</span>
              ) : (
                <select
                  value={choices[p.id].size}
                  aria-label={`Taille : ${p.name}`}
                  onChange={(e) => choose(p.id, { size: e.target.value, take: Boolean(e.target.value) })}
                >
                  <option value="">Taille…</option>
                  {p.stock.map((s) => (
                    <option key={s.size} value={s.size} disabled={!s.available}>
                      {s.size} ({s.available} dispo)
                    </option>
                  ))}
                </select>
              )}
            </li>
          ))}
        </ul>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <div className="form-actions">
        <button type="button" className="btn btn-ghost" onClick={onCancel}>
          Annuler
        </button>
        <button type="submit" className="btn btn-primary" disabled={busy || !proposal || !proposal.pieces.some((p) => choices[p.id]?.take)}>
          Attribuer
        </button>
      </div>
    </form>
  );
};

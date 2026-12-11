import { useRef, useState } from "react";
import { treasuryApi } from "../../lib/api";

const attachmentUrl = (entryId, file) => `/api/tresorerie/ecritures/${entryId}/justificatifs/${file.id}`;
const sizeLabel = (bytes) =>
  bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} Ko` : `${(bytes / 1048576).toFixed(1)} Mo`;

/**
 * Justificatifs d'une écriture : ouverts dans un nouvel onglet ; la Trésorerie en joint (photo prise
 * sur le moment ou PDF) et en retire.
 */
export const EntryAttachments = ({ entry, canManage, onChanged }) => {
  const input = useRef(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const run = async (action) => {
    setBusy(true);
    setError(null);
    try {
      await action();
      await onChanged();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const upload = (e) => {
    const file = e.target.files[0];
    e.target.value = "";
    if (file) run(() => treasuryApi.addAttachment(entry.id, file));
  };
  const remove = (file) => {
    if (window.confirm(`Retirer le justificatif « ${file.name} » ?`)) run(() => treasuryApi.removeAttachment(entry.id, file.id));
  };

  if (!entry.attachments.length && !canManage) return null;
  return (
    <div className="entry-attachments">
      {entry.attachments.map((file) => (
        <span key={file.id} className="attachment-chip">
          <a href={attachmentUrl(entry.id, file)} target="_blank" rel="noopener">
            {file.mime === "application/pdf" ? "📄" : "🧾"} {file.name}
          </a>
          <span className="muted small"> {sizeLabel(file.size)}</span>
          {canManage && (
            <button type="button" className="attachment-remove" onClick={() => remove(file)} aria-label={`Retirer ${file.name}`}>
              ×
            </button>
          )}
        </span>
      ))}
      {canManage && (
        <>
          <input
            ref={input}
            type="file"
            accept="image/jpeg,image/png,image/webp,application/pdf"
            onChange={upload}
            hidden
            aria-label="Fichier du justificatif"
          />
          <button type="button" className="btn btn-ghost btn-small" onClick={() => input.current.click()} disabled={busy}>
            {busy ? "Envoi…" : "📎 Joindre un justificatif"}
          </button>
        </>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
};

import { useRef, useState } from "react";
import { FileLink } from "../../components/FileLink";

const sizeLabel = (bytes) =>
  bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} Ko` : `${(bytes / 1048576).toFixed(1)} Mo`;

/**
 * Justificatifs d'une écriture ou d'une demande de défraiement : ouverts dans un nouvel onglet ; qui en a le droit
 * en joint (photo prise sur le moment ou PDF) et en retire. « api » donne l'adresse, l'ajout et le retrait.
 */
export const Attachments = ({ files, api, canManage, onChanged }) => {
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
    if (file) run(() => api.add(file));
  };
  const remove = (file) => {
    if (window.confirm(`Retirer le justificatif « ${file.name} » ?`)) run(() => api.remove(file.id));
  };

  if (!files.length && !canManage) return null;
  return (
    <div className="entry-attachments">
      {files.map((file) => (
        <span key={file.id} className="attachment-chip">
          <FileLink href={api.url(file.id)}>
            {file.mime === "application/pdf" ? "📄" : "🧾"} {file.name}
          </FileLink>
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

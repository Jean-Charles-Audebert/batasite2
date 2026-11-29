import { useState } from "react";
import { createPortal } from "react-dom";
import { MediaManager } from "./MediaManager";
import "./MediaManager.css";

/**
 * Emplacement d'image dans l'éditeur : aperçu + choix dans la médiathèque.
 * Remplacer une image ne supprime plus l'ancienne : elle reste dans la médiathèque.
 *
 * - fallback : média affiché quand l'emplacement est vide (ex. « À venir » pour un événement)
 */
export const MediaField = ({
  mediaId,
  medias,
  onChange,
  fallback = null,
  emptyLabel = "Aucune image",
  removeLabel = "Retirer l'image",
  pendingUsages,
  onLibraryChange,
}) => {
  const [open, setOpen] = useState(false);
  const media = mediaId ? medias[mediaId] : null;
  const missing = Boolean(mediaId) && Object.keys(medias).length > 0 && !media;
  const shown = media || fallback;

  return (
    <div className="media-field">
      <div className="media-field-preview">
        {shown ? <img src={shown.url} alt="" /> : <span>{emptyLabel}</span>}
      </div>

      <div className="media-field-info">
        <span className={`media-field-name ${missing ? "warning" : ""}`}>
          {media
            ? media.original_name || media.filename
            : missing
              ? "Image introuvable (supprimée) : choisissez-en une autre"
              : fallback
                ? "Image par défaut (À venir)"
                : emptyLabel}
        </span>
        <div className="media-field-actions">
          <button type="button" className="mm-btn" onClick={() => setOpen(true)}>
            {mediaId ? "Changer l'image" : "Choisir une image"}
          </button>
          {mediaId && (
            <button type="button" className="mm-btn secondary" onClick={() => onChange(null)}>
              {removeLabel}
            </button>
          )}
        </div>
      </div>

      {open &&
        createPortal(
          <MediaManager
            mode="select"
            currentId={media ? mediaId : null}
            pendingUsages={pendingUsages}
            onLibraryChange={onLibraryChange}
            onClose={() => setOpen(false)}
            onSelect={(m) => {
              onChange(m.id);
              setOpen(false);
            }}
          />,
          document.body
        )}
    </div>
  );
};

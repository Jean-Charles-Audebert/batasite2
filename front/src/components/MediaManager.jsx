import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { mediaService } from "../services/api";
import "./MediaManager.css";

const formatSize = (bytes) => {
  if (!bytes) return "";
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} Mo`;
};

const displayName = (m) => m.original_name || m.filename;

/**
 * Médiathèque : affiche les médias en base, permet d'en importer, d'en supprimer
 * et, en mode "select", d'en choisir un.
 *
 * Props :
 * - mode : "manage" (page Médiathèque) ou "select" (choix d'une image pour un emplacement)
 * - currentId : média actuellement utilisé par l'emplacement (mode select)
 * - onSelect(media) : appelé quand l'éditeur valide son choix (mode select)
 * - onClose() : ferme la fenêtre (mode select)
 * - pendingUsages : Map id -> [libellés] des usages non encore sauvegardés dans l'éditeur
 * - onLibraryChange() : appelé après un import ou une suppression
 */
export const MediaManager = ({
  mode = "manage",
  currentId = null,
  onSelect,
  onClose,
  pendingUsages,
  onLibraryChange,
}) => {
  const isSelect = mode === "select";
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);
  const [selectedId, setSelectedId] = useState(currentId);
  const [search, setSearch] = useState("");
  const [onlyUnused, setOnlyUnused] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const fileInputRef = useRef(null);

  const load = useCallback(async () => {
    try {
      setItems(await mediaService.getLibrary());
    } catch (err) {
      setMessage({ type: "error", text: err.message });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // Fermeture au clavier (Échap) en mode fenêtre
  useEffect(() => {
    if (!isSelect) return undefined;
    const onKey = (e) => e.key === "Escape" && onClose?.();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isSelect, onClose]);

  // Usages enregistrés + usages en cours d'édition (non sauvegardés)
  const usagesOf = useCallback(
    (m) => [...new Set([...(m.usages || []), ...((pendingUsages && pendingUsages.get(m.id)) || [])])],
    [pendingUsages]
  );

  const visibleItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items
      .filter((m) => !isSelect || m.type === "image")
      .filter((m) => !q || displayName(m).toLowerCase().includes(q))
      .filter((m) => !onlyUnused || (usagesOf(m).length === 0 && !m.is_system))
      .sort((a, b) => Number(b.is_system) - Number(a.is_system));
  }, [items, search, onlyUnused, isSelect, usagesOf]);

  const handleFiles = async (fileList) => {
    const files = Array.from(fileList || []);
    if (!files.length) return;

    setBusy(true);
    setMessage(null);
    const added = [];
    const reused = [];
    const errors = [];
    let last = null;

    for (const file of files) {
      try {
        const media = await mediaService.uploadMedia(file);
        last = media;
        (media.duplicate ? reused : added).push(displayName(media));
      } catch (err) {
        errors.push(`${file.name} : ${err.message}`);
      }
    }

    await load();
    onLibraryChange?.();
    if (last && isSelect) setSelectedId(last.id);

    const parts = [];
    if (added.length) parts.push(`${added.length} média(s) ajouté(s)`);
    if (reused.length) parts.push(`déjà présent(s) dans la médiathèque, réutilisé(s) : ${reused.join(", ")}`);
    if (errors.length) parts.push(`échec : ${errors.join(" ; ")}`);
    setMessage({ type: errors.length ? "error" : "success", text: parts.join(" — ") });
    setBusy(false);
  };

  const handleDelete = async (media) => {
    const usages = usagesOf(media);
    if (media.is_system) return;
    if (usages.length) {
      setMessage({
        type: "error",
        text: `« ${displayName(media)} » est utilisé (${usages.join(", ")}). Remplacez-le avant de le supprimer.`,
      });
      return;
    }
    if (!window.confirm(`Supprimer définitivement « ${displayName(media)} » ?`)) return;

    setBusy(true);
    setMessage(null);
    try {
      await mediaService.deleteMedia(media.id);
      if (selectedId === media.id) setSelectedId(null);
      await load();
      onLibraryChange?.();
      setMessage({ type: "success", text: "Média supprimé" });
    } catch (err) {
      setMessage({ type: "error", text: err.message });
    } finally {
      setBusy(false);
    }
  };

  const selected = items.find((m) => m.id === selectedId);

  const content = (
    <div className={`media-manager ${isSelect ? "is-select" : ""}`}>
      <header className="mm-header">
        <h2>{isSelect ? "Choisir une image" : "Médiathèque"}</h2>
        {isSelect && (
          <button type="button" className="mm-close" onClick={onClose} aria-label="Fermer">
            ×
          </button>
        )}
      </header>

      <div
        className={`mm-dropzone ${dragOver ? "is-over" : ""}`}
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          handleFiles(e.dataTransfer.files);
        }}
      >
        <p>Glissez des images ici ou</p>
        <button type="button" className="mm-btn" onClick={() => fileInputRef.current?.click()} disabled={busy}>
          {busy ? "Envoi en cours…" : "Importer depuis l'ordinateur"}
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept={isSelect ? "image/*" : "image/*,video/mp4,video/webm"}
          multiple
          hidden
          onChange={(e) => {
            handleFiles(e.target.files);
            e.target.value = "";
          }}
        />
      </div>

      <div className="mm-toolbar">
        <input
          type="search"
          placeholder="Rechercher par nom…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <label>
          <input type="checkbox" checked={onlyUnused} onChange={(e) => setOnlyUnused(e.target.checked)} />
          Non utilisés uniquement
        </label>
        <span className="mm-count">{visibleItems.length} média(s)</span>
      </div>

      {message && <div className={`message ${message.type}`}>{message.text}</div>}

      {loading ? (
        <p className="mm-empty">Chargement…</p>
      ) : visibleItems.length === 0 ? (
        <p className="mm-empty">Aucun média</p>
      ) : (
        <ul className="mm-grid">
          {visibleItems.map((m) => {
            const usages = usagesOf(m);
            const isSelected = isSelect && m.id === selectedId;
            return (
              <li
                key={m.id}
                className={`mm-card ${isSelected ? "is-selected" : ""} ${m.id === currentId ? "is-current" : ""}`}
              >
                <button
                  type="button"
                  className="mm-thumb"
                  onClick={() => (isSelect ? setSelectedId(m.id) : window.open(m.url, "_blank", "noopener"))}
                  onDoubleClick={() => isSelect && onSelect?.(m)}
                  title={isSelect ? "Cliquer pour sélectionner" : "Ouvrir en grand"}
                >
                  {m.type === "video" ? (
                    <video src={m.url} muted preload="metadata" />
                  ) : m.type === "font" ? (
                    <span className="mm-font">Aa</span>
                  ) : (
                    <img src={m.url} alt={displayName(m)} loading="lazy" />
                  )}
                </button>
                <div className="mm-meta">
                  <span className="mm-name" title={displayName(m)}>
                    {displayName(m)}
                  </span>
                  <span className="mm-size">{formatSize(m.size)}</span>
                  <div className="mm-badges">
                    {m.is_system && <span className="mm-badge system">Image par défaut</span>}
                    {m.id === currentId && <span className="mm-badge current">Actuelle</span>}
                    {usages.length > 0 && (
                      <span className="mm-badge used" title={usages.join("\n")}>
                        Utilisé ({usages.length})
                      </span>
                    )}
                  </div>
                </div>
                {!m.is_system && (
                  <button
                    type="button"
                    className="mm-delete"
                    onClick={() => handleDelete(m)}
                    disabled={busy}
                    title={usages.length ? `Utilisé : ${usages.join(", ")}` : "Supprimer"}
                    aria-label={`Supprimer ${displayName(m)}`}
                  >
                    <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="currentColor">
                      <path d="M9 3h6l1 2h4v2H4V5h4l1-2zm-3 6h12l-1 12H7L6 9zm4 2v8h2v-8h-2zm4 0v8h2v-8h-2z" />
                    </svg>
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {isSelect && (
        <footer className="mm-footer">
          <span className="mm-selection">
            {selected ? `Sélection : ${displayName(selected)}` : "Aucune image sélectionnée"}
          </span>
          <button type="button" className="mm-btn secondary" onClick={onClose}>
            Annuler
          </button>
          <button
            type="button"
            className="mm-btn"
            disabled={!selected || busy}
            onClick={() => selected && onSelect?.(selected)}
          >
            Utiliser cette image
          </button>
        </footer>
      )}
    </div>
  );

  if (!isSelect) return content;

  return (
    <div className="mm-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <div className="mm-dialog" role="dialog" aria-modal="true" aria-label="Choisir une image">
        {content}
      </div>
    </div>
  );
};

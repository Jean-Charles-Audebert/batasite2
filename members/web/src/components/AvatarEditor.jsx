import { useEffect, useRef, useState } from "react";

const SIZE = 512;

/**
 * Recadrage d'avatar : la photo choisie est affichée dans un cercle, on la déplace
 * (glisser au doigt ou à la souris) et on zoome, puis un carré de 512 px est envoyé.
 * Le recadrage se fait dans le navigateur : la photo d'origine n'est jamais envoyée.
 */
export const AvatarEditor = ({ file, onCancel, onSave }) => {
  const canvasRef = useRef(null);
  const [image, setImage] = useState(null);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [saving, setSaving] = useState(false);
  const drag = useRef(null);

  useEffect(() => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => setImage(img);
    img.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file]);

  // Dessin : l'image couvre le carré au zoom 1, puis zoom et décalage
  useEffect(() => {
    if (!image || !canvasRef.current) return;
    const ctx = canvasRef.current.getContext("2d");
    const base = Math.max(SIZE / image.width, SIZE / image.height);
    const scale = base * zoom;
    const w = image.width * scale;
    const h = image.height * scale;
    // Le décalage est limité pour que l'image couvre toujours le carré
    const maxX = (w - SIZE) / 2;
    const maxY = (h - SIZE) / 2;
    const x = Math.max(-maxX, Math.min(maxX, offset.x));
    const y = Math.max(-maxY, Math.min(maxY, offset.y));
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, SIZE, SIZE);
    ctx.drawImage(image, (SIZE - w) / 2 + x, (SIZE - h) / 2 + y, w, h);
  }, [image, zoom, offset]);

  const onPointerDown = (e) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, start: offset };
  };
  const onPointerMove = (e) => {
    if (!drag.current) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = SIZE / rect.width;
    setOffset({
      x: drag.current.start.x + (e.clientX - drag.current.x) * ratio,
      y: drag.current.start.y + (e.clientY - drag.current.y) * ratio,
    });
  };
  const onPointerUp = () => {
    drag.current = null;
  };

  const save = () => {
    setSaving(true);
    canvasRef.current.toBlob(
      async (blob) => {
        try {
          await onSave(blob);
        } finally {
          setSaving(false);
        }
      },
      "image/jpeg",
      0.9
    );
  };

  return (
    <div className="avatar-editor">
      {!image ? (
        <p className="muted">Chargement de l'image…</p>
      ) : (
        <>
          <canvas
            ref={canvasRef}
            width={SIZE}
            height={SIZE}
            className="avatar-canvas"
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            aria-label="Aperçu de l'avatar : faites glisser pour cadrer"
            role="img"
          />
          <label htmlFor="avatar-zoom">Zoom</label>
          <input
            id="avatar-zoom"
            type="range"
            min="1"
            max="3"
            step="0.01"
            value={zoom}
            onChange={(e) => setZoom(Number(e.target.value))}
          />
          <div className="form-actions">
            <button type="button" className="btn btn-ghost" onClick={onCancel} disabled={saving}>
              Annuler
            </button>
            <button type="button" className="btn btn-primary" onClick={save} disabled={saving}>
              {saving ? "Envoi…" : "Utiliser cette photo"}
            </button>
          </div>
        </>
      )}
    </div>
  );
};

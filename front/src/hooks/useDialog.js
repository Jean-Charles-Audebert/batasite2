import { useEffect } from "react";

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([tabindex="-1"]), textarea:not([disabled]), [tabindex="0"]';

/**
 * Comportement accessible d'une fenêtre (dialog) ouverte :
 * focus placé dans la fenêtre, Échap pour fermer, Tab qui reste dans la fenêtre,
 * focus rendu à l'élément d'origine à la fermeture.
 *
 * - containerRef : contenu de la fenêtre
 * - initialFocusRef : élément à focaliser à l'ouverture (sinon le premier focusable)
 */
export const useDialog = (open, onClose, containerRef, initialFocusRef) => {
  useEffect(() => {
    if (!open) return undefined;

    const opener = document.activeElement;
    const target = initialFocusRef?.current || containerRef.current?.querySelector(FOCUSABLE);
    target?.focus();

    const onKeyDown = (e) => {
      if (e.key === "Escape") {
        onClose();
        return;
      }
      if (e.key !== "Tab" || !containerRef.current) return;
      const items = [...containerRef.current.querySelectorAll(FOCUSABLE)];
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      opener?.focus?.();
    };
  }, [open, onClose, containerRef, initialFocusRef]);
};

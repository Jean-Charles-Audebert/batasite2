import { useSyncExternalStore } from "react";

// Réglage système « réduire les animations » (accessibilité)
const QUERY = "(prefers-reduced-motion: reduce)";

const subscribe = (callback) => {
  const mql = window.matchMedia(QUERY);
  mql.addEventListener("change", callback);
  return () => mql.removeEventListener("change", callback);
};

export const usePrefersReducedMotion = () =>
  useSyncExternalStore(
    subscribe,
    () => window.matchMedia(QUERY).matches,
    () => false
  );

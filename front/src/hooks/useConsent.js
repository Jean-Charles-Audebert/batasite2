import { useState, useEffect, useCallback } from "react";

/**
 * Consentement aux services tiers (RGPD).
 * Seul YouTube dépose des traceurs : sans accord, aucune vidéo n'est chargée.
 * Le choix est conservé 6 mois dans le navigateur, puis redemandé.
 */
const STORAGE_KEY = "batala-consent";
const CHANGE_EVENT = "batala-consent-change";
const MAX_AGE_MS = 182 * 24 * 60 * 60 * 1000; // ~6 mois

const readConsent = () => {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    if (!data?.date || Date.now() - data.date > MAX_AGE_MS) return null;
    return data;
  } catch {
    return null;
  }
};

const writeConsent = (value) => {
  try {
    if (value) {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(value));
    } else {
      window.localStorage.removeItem(STORAGE_KEY);
    }
  } catch {
    // Stockage indisponible (navigation privée stricte) : le choix vaut pour la page
  }
  window.dispatchEvent(new CustomEvent(CHANGE_EVENT, { detail: value }));
};

export const useConsent = () => {
  const [consent, setConsent] = useState(readConsent);

  // Synchronise toutes les instances (bannière, vidéos) et les autres onglets
  useEffect(() => {
    const onChange = (e) => setConsent(e.detail ?? readConsent());
    const onStorage = (e) => e.key === STORAGE_KEY && setConsent(readConsent());
    window.addEventListener(CHANGE_EVENT, onChange);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(CHANGE_EVENT, onChange);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  const setYoutube = useCallback((allowed) => writeConsent({ youtube: allowed, date: Date.now() }), []);
  const reset = useCallback(() => writeConsent(null), []);

  return {
    decided: consent !== null,
    youtubeAllowed: consent?.youtube === true,
    acceptYoutube: () => setYoutube(true),
    refuseYoutube: () => setYoutube(false),
    reset,
  };
};

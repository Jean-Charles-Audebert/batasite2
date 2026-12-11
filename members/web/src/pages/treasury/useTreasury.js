import { useEffect, useState } from "react";
import { useSearchParams } from "react-router";
import { treasuryApi } from "../../lib/api";

const FILTER_KEYS = ["type", "commission", "categorie", "statut"];

// Référentiel de la trésorerie (catégories, commissions, modes, exercice en cours)
export const useTreasuryReferences = () => {
  const [references, setReferences] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => {
    treasuryApi
      .references()
      .then(setReferences)
      .catch((err) => setError(err.message));
  }, []);
  return { references, error };
};

/**
 * Exercice et filtres de la trésorerie, gardés dans l'adresse : ils suivent d'Écritures à Bilan
 * et se partagent par lien. « key » change à chaque modification (dépendance des chargements).
 */
export const useTreasuryQuery = (references) => {
  const [params, setParams] = useSearchParams();
  const year = params.get("exercice") || references?.fiscalYear.current || null;
  const filters = Object.fromEntries(FILTER_KEYS.map((k) => [k, params.get(k) || ""]));
  const change = (updates) =>
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        for (const [key, value] of Object.entries(updates)) {
          if (value) next.set(key, value);
          else next.delete(key);
        }
        return next;
      },
      { replace: true },
    );
  return {
    year,
    filters,
    query: { exercice: year, ...filters },
    key: `${year}?${params}`,
    setYear: (value) => change({ exercice: value }),
    // Changer de commission ou de type peut rendre la catégorie choisie hors sujet : on la retire
    setFilter: (key, value) =>
      change(key === "commission" || key === "type" ? { [key]: value, categorie: "" } : { [key]: value }),
    reset: () => change(Object.fromEntries(FILTER_KEYS.map((k) => [k, ""]))),
  };
};

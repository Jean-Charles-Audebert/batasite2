import { NavLink, useLocation } from "react-router";

// Sous-navigation de la trésorerie : l'exercice et les filtres suivent d'Écritures à Bilan
export const TreasuryNav = () => {
  const { search } = useLocation();
  return (
    <nav className="tabs tabs-small" aria-label="Trésorerie">
      <NavLink to={`/gestion/tresorerie${search}`} end>
        Écritures
      </NavLink>
      <NavLink to={`/gestion/tresorerie/bilan${search}`}>Bilan</NavLink>
      <NavLink to={`/gestion/tresorerie/comptes${search}`}>Comptes</NavLink>
      <NavLink to={`/gestion/tresorerie/prestations${search}`}>Par prestation</NavLink>
      <NavLink to="/gestion/tresorerie/defraiements">Défraiements</NavLink>
      <NavLink to="/gestion/tresorerie/reglages">Réglages</NavLink>
    </nav>
  );
};

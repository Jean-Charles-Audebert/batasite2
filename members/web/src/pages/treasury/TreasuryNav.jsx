import { NavLink } from "react-router";

// Sous-navigation de la trésorerie
export const TreasuryNav = () => (
  <nav className="tabs tabs-small" aria-label="Trésorerie">
    <NavLink to="/gestion/tresorerie" end>
      Écritures
    </NavLink>
    <NavLink to="/gestion/tresorerie/reglages">Réglages</NavLink>
  </nav>
);

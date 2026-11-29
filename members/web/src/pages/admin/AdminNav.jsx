import { NavLink } from "react-router";

// Sous-navigation de l'espace de gestion
export const AdminNav = () => (
  <nav className="tabs" aria-label="Gestion">
    <NavLink to="/gestion" end>
      Membres
    </NavLink>
    <NavLink to="/gestion/saisons">Saisons</NavLink>
    <NavLink to="/gestion/roles">Rôles et commissions</NavLink>
  </nav>
);

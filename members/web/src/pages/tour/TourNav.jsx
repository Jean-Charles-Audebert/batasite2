import { NavLink } from "react-router";

// Sous-navigation du Tour : clients et devis
export const TourNav = () => (
  <nav className="tabs tabs-small" aria-label="Tour">
    <NavLink to="/gestion/tour" end>
      Clients
    </NavLink>
    <NavLink to="/gestion/tour/devis">Devis</NavLink>
  </nav>
);

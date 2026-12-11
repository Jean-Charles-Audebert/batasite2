import { NavLink } from "react-router";

// Sous-navigation du Tour : clients, devis, factures, coordonnées de l'association
export const TourNav = () => (
  <nav className="tabs tabs-small" aria-label="Tour">
    <NavLink to="/gestion/tour" end>
      Clients
    </NavLink>
    <NavLink to="/gestion/tour/devis">Devis</NavLink>
    <NavLink to="/gestion/tour/factures">Factures</NavLink>
    <NavLink to="/gestion/tour/association">Association</NavLink>
  </nav>
);

import { NavLink } from "react-router";
import { useSession } from "../../lib/session";

// Sous-navigation de l'espace de gestion
export const AdminNav = () => {
  const { can } = useSession();
  return (
    <nav className="tabs" aria-label="Gestion">
      <NavLink to="/gestion" end>
        Membres
      </NavLink>
      {can("seasons.manage") && <NavLink to="/gestion/saisons">Saisons</NavLink>}
      {can("roles.manage") && <NavLink to="/gestion/roles">Rôles et commissions</NavLink>}
      {can("treasury.read") && <NavLink to="/gestion/tresorerie">Trésorerie</NavLink>}
      {can("tour.read") && <NavLink to="/gestion/tour">Tour</NavLink>}
      {can("audit.read") && <NavLink to="/gestion/journal">Journal</NavLink>}
    </nav>
  );
};

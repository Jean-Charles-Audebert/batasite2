import { NavLink } from "react-router";

// Onglets du journal : modifications importantes, puis l'activité (connexions, parcours, erreurs)
export const JournalNav = () => (
  <nav className="tabs tabs-small" aria-label="Journal">
    <NavLink to="/gestion/journal" end>
      Modifications
    </NavLink>
    <NavLink to="/gestion/journal/connexions">Connexions</NavLink>
    <NavLink to="/gestion/journal/parcours">Parcours</NavLink>
    <NavLink to="/gestion/journal/erreurs">Erreurs</NavLink>
  </nav>
);

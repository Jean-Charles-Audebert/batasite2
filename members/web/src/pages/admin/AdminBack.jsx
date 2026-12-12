import { Link } from "react-router";

// Retour à l'accueil de la gestion (tableau de bord et espaces)
export const AdminBack = () => (
  <Link to="/gestion" className="back-link">
    ← Gestion
  </Link>
);

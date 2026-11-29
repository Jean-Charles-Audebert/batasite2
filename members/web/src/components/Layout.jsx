import { NavLink, Outlet } from "react-router";
import { useSession } from "../lib/session";
import { Avatar } from "./Identity";
import { Onboarding } from "./Onboarding";
import logo from "../logo.png";

/**
 * Cadre de l'application connectée : en-tête et navigation (barre du bas sur mobile).
 */
export const Layout = () => {
  const { member, logout, demoEnabled, can } = useSession();

  return (
    <div className="shell">
      <header className="topbar">
        <NavLink to="/" className="brand" aria-label="Accueil">
          <img src={logo} alt="" width="36" height="36" />
          <span>Batala LR</span>
        </NavLink>
        {demoEnabled && <span className="demo-flag">Démo</span>}
        <div className="topbar-user">
          <NavLink to="/moi" className="topbar-me" aria-label="Mon profil">
            <Avatar member={member} size={34} />
            <span className="topbar-name">{member.displayName}</span>
          </NavLink>
          <button type="button" className="btn btn-ghost" onClick={logout}>
            Déconnexion
          </button>
        </div>
      </header>

      <main className="content" id="contenu">
        <Outlet />
      </main>
      <Onboarding />

      <nav className="tabbar" aria-label="Navigation principale">
        <NavLink to="/" end>
          Trombi
        </NavLink>
        {can("instruments.read") && <NavLink to="/instruments">Instruments</NavLink>}
        <NavLink to="/moi">Mon profil</NavLink>
      </nav>
    </div>
  );
};

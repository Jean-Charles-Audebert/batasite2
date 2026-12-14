import { useCallback, useEffect, useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router";
import { notificationsApi } from "../lib/api";
import { trackPage } from "../lib/activity";
import { useSession } from "../lib/session";
import { Avatar } from "./Identity";
import { Onboarding } from "./Onboarding";
import { SyncBanner } from "./SyncBanner";
import logo from "../logo.png";

/**
 * Cadre de l'application connectée : en-tête et navigation (barre du bas sur mobile).
 */
export const Layout = () => {
  const { member, logout, demoEnabled, can } = useSession();
  const location = useLocation();
  const [unread, setUnread] = useState(0);

  // Nombre de notifications non lues : au changement de page et toutes les minutes
  const refreshUnread = useCallback(() => {
    notificationsApi
      .unreadCount()
      .then((d) => setUnread(d.unread))
      .catch(() => {});
  }, []);
  useEffect(() => {
    refreshUnread();
  }, [location.pathname, refreshUnread]);
  useEffect(() => trackPage(location.pathname), [location.pathname]);
  useEffect(() => {
    const timer = setInterval(refreshUnread, 60000);
    return () => clearInterval(timer);
  }, [refreshUnread]);

  return (
    <div className="shell">
      <header className="topbar">
        <NavLink to="/" className="brand" aria-label="Accueil">
          <img src={logo} alt="" width="36" height="36" />
          <span>Batala LR</span>
        </NavLink>
        {demoEnabled && <span className="demo-flag">Démo</span>}
        <div className="topbar-user">
          <NavLink
            to="/notifications"
            className="bell"
            aria-label={`Notifications${unread ? ` (${unread} non lue${unread > 1 ? "s" : ""})` : ""}`}
          >
            <span aria-hidden="true">🔔</span>
            {unread > 0 && <span className="bell-count">{unread > 99 ? "99+" : unread}</span>}
          </NavLink>
          <NavLink to="/moi" className="topbar-me" aria-label="Mon profil">
            <Avatar member={member} size={34} />
            <span className="topbar-name">{member.displayName}</span>
          </NavLink>
          <button type="button" className="btn btn-ghost" onClick={logout}>
            Déconnexion
          </button>
        </div>
      </header>

      <SyncBanner />
      <main className="content" id="contenu">
        <Outlet context={{ refreshUnread }} />
      </main>
      <Onboarding />

      <nav className="tabbar" aria-label="Navigation principale">
        <NavLink to="/" end>
          Trombi
        </NavLink>
        <NavLink to="/agenda">Agenda</NavLink>
        {can("instruments.read") && <NavLink to="/instruments">Instrus</NavLink>}
        {can("costumes.manage") && <NavLink to="/costumes">Costumes</NavLink>}
        {["members.read_private", "dues.manage", "roles.manage", "seasons.manage"].some(can) && (
          <NavLink to="/gestion">Gestion</NavLink>
        )}
        <NavLink to="/moi">Profil</NavLink>
      </nav>
    </div>
  );
};

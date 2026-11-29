import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { authApi, demoApi, healthApi } from "./api";

const SessionContext = createContext(null);

/**
 * Session du membre connecté : chargée au démarrage depuis /api/auth/me
 * (renouvelée automatiquement si le jeton d'accès a expiré).
 */
export const SessionProvider = ({ children }) => {
  const [member, setMember] = useState(null);
  const [status, setStatus] = useState("loading"); // loading | ready
  const [demoEnabled, setDemoEnabled] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const health = await healthApi().catch(() => ({}));
      let current = null;
      try {
        current = (await authApi.me()).member;
      } catch {
        current = await authApi
          .refresh()
          .then((r) => r.member)
          .catch(() => null);
      }
      if (!cancelled) {
        setDemoEnabled(Boolean(health.demo));
        setMember(current);
        setStatus("ready");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const login = useCallback(async (email, password) => {
    const { member: m } = await authApi.login(email, password);
    setMember(m);
  }, []);

  const demoLogin = useCallback(async (code, persona) => {
    const { member: m } = await demoApi.login(code, persona);
    setMember(m);
  }, []);

  const logout = useCallback(async () => {
    await authApi.logout().catch(() => {});
    setMember(null);
  }, []);

  // Recharge le membre connecté (après modification de son profil ou de son avatar)
  const reload = useCallback(async () => {
    const { member: m } = await authApi.me();
    setMember(m);
  }, []);

  // Le Super admin a tous les droits, y compris ceux des fonctionnalités futures
  const can = useCallback(
    (permission) => Boolean(member && (member.isSuperAdmin || member.permissions.includes(permission))),
    [member]
  );

  const value = useMemo(
    () => ({ member, status, demoEnabled, login, demoLogin, logout, reload, can }),
    [member, status, demoEnabled, login, demoLogin, logout, reload, can]
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
};

// eslint-disable-next-line react-refresh/only-export-components
export const useSession = () => useContext(SessionContext);

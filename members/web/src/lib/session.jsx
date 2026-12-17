import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { authApi, configApi, demoApi } from "./api";
import { forget } from "./offline";

const SessionContext = createContext(null);

// Si /api/config ne répond pas : identité neutre, l'appli reste utilisable
const FALLBACK_ORG = {
  name: "Espace membres",
  shortName: "Membres",
  sectionLabel: { singular: "Pupitre", plural: "Pupitres" },
  sections: [],
  repairTypes: [],
  lights: { enabled: false, sections: [] },
};

// Dernière configuration reçue, gardée sur l'appareil : l'identité reste juste hors ligne
const CONFIG_KEY = "membres-config";
const loadConfig = async () => {
  try {
    const conf = await configApi();
    window.localStorage.setItem(CONFIG_KEY, JSON.stringify(conf));
    return conf;
  } catch {
    try {
      return JSON.parse(window.localStorage.getItem(CONFIG_KEY)) || {};
    } catch {
      return {};
    }
  }
};

// Couleurs et titre de l'organisation
const applyTheme = (org) => {
  const root = document.documentElement.style;
  const theme = org.theme || {};
  if (theme.primary) root.setProperty("--brand", theme.primary);
  if (theme.primaryDark) root.setProperty("--brand-dark", theme.primaryDark);
  if (theme.background) root.setProperty("--bg", theme.background);
  if (theme.line) root.setProperty("--line", theme.line);
  document.title = `${org.name} – Membres`;
};

/**
 * Session du membre connecté : chargée au démarrage depuis /api/auth/me
 * (renouvelée automatiquement si le jeton d'accès a expiré).
 */
export const SessionProvider = ({ children }) => {
  const [member, setMember] = useState(null);
  const [status, setStatus] = useState("loading"); // loading | ready
  const [demoEnabled, setDemoEnabled] = useState(false);
  const [demoPublic, setDemoPublic] = useState(false);
  const [org, setOrg] = useState(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const conf = await loadConfig();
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
        setDemoEnabled(Boolean(conf.demo?.enabled));
        setDemoPublic(Boolean(conf.demo?.public));
        setOrg(conf.organisation || FALLBACK_ORG);
        applyTheme(conf.organisation || FALLBACK_ORG);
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
    await forget(); // pas de données d'un autre compte sur l'appareil
    setMember(m);
  }, []);

  const demoLogin = useCallback(async (code, persona) => {
    const { member: m } = await demoApi.login(code, persona);
    await forget();
    setMember(m);
  }, []);

  const logout = useCallback(async () => {
    await authApi.logout().catch(() => {});
    await forget();
    setMember(null);
  }, []);

  // Recharge le membre connecté (après modification de son profil ou de son avatar)
  const reload = useCallback(async () => {
    const { member: m } = await authApi.me();
    setMember(m);
  }, []);

  const can = useCallback((permission) => Boolean(member?.permissions.includes(permission)), [member]);

  const value = useMemo(
    () => ({ member, status, demoEnabled, demoPublic, org, login, demoLogin, logout, reload, can }),
    [member, status, demoEnabled, demoPublic, org, login, demoLogin, logout, reload, can]
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
};

// eslint-disable-next-line react-refresh/only-export-components
export const useSession = () => useContext(SessionContext);

/**
 * Organisation servie par l'instance (nom, pupitres, types de réparation, module lumière).
 */
// eslint-disable-next-line react-refresh/only-export-components
export const useOrganisation = () => {
  const { org } = useContext(SessionContext);
  return useMemo(
    () => ({
      org,
      sectionLabel: (key) => org.sections.find((s) => s.key === key)?.label || key,
      sectionsLabel: org.sectionLabel?.plural || "Pupitres",
      sectionLabelSingular: org.sectionLabel?.singular || "Pupitre",
      repairIcon: (key) => org.repairTypes.find((t) => t.key === key)?.icon || "🛠️",
      lightsEnabled: Boolean(org.lights?.enabled),
      hasLights: (section) => Boolean(org.lights?.sections?.includes(section)),
    }),
    [org]
  );
};

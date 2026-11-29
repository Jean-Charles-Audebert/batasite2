import { useState, useCallback } from "react";

const readAdmin = () => {
  try {
    return JSON.parse(localStorage.getItem("admin") || "null");
  } catch {
    return null;
  }
};

// Session admin conservée dans le navigateur (token d'accès + infos de l'admin)
export const useAuth = () => {
  const [token, setToken] = useState(() => localStorage.getItem("token"));
  const [admin, setAdmin] = useState(readAdmin);

  const setAuthData = useCallback((newToken, newAdmin) => {
    setToken(newToken);
    setAdmin(newAdmin);
    if (newToken) {
      localStorage.setItem("token", newToken);
      localStorage.setItem("admin", JSON.stringify(newAdmin));
    } else {
      localStorage.removeItem("token");
      localStorage.removeItem("admin");
    }
  }, []);

  return { token, admin, setAuthData };
};

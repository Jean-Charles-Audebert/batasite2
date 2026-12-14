import { ApiError, activityApi } from "./api";
import { isNetworkError } from "./offline";

/**
 * Signalements au journal d'activité : pages vues (le parcours) et erreurs du navigateur. Rien ne bloque l'appli :
 * un signalement qui échoue est abandonné. Les erreurs de l'API sont déjà notées côté serveur.
 */
let lastPath = null;

export const trackPage = (path) => {
  if (path === lastPath) return;
  lastPath = path;
  activityApi.page(path).catch(() => {});
};

// Au plus quelques erreurs par chargement, pour ne pas inonder le journal en cas de boucle
const MAX_REPORTS = 5;
let reported = 0;

const report = (error) => {
  if (!error || error instanceof ApiError || isNetworkError(error) || reported >= MAX_REPORTS) return;
  reported += 1;
  activityApi
    .error({
      path: window.location.pathname,
      message: String(error.message || error).slice(0, 500),
      stack: String(error.stack || "").slice(0, 2000),
    })
    .catch(() => {});
};

export const watchErrors = () => {
  window.addEventListener("error", (e) => report(e.error || { message: e.message }));
  window.addEventListener("unhandledrejection", (e) => report(e.reason));
};

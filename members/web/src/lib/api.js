/**
 * Appels à l'API membres. La session est portée par des cookies HttpOnly :
 * aucun jeton n'est manipulé ni stocké par le JavaScript de l'application.
 * Hors ligne, les lectures déjà faites se relisent depuis l'appareil et certaines actions attendent le réseau
 * (voir offline.js).
 */
import { enqueue, flush, isNetworkError, recall, remember } from "./offline";

export class ApiError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

const parse = async (res) => {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data.error || `Erreur ${res.status}`, data.details);
  return data;
};

// Corps JSON, ou envoyé tel quel (formulaire de fichiers, fichier brut qui porte son propre type)
const send = (method, path, body) => {
  const raw = body instanceof FormData || body instanceof Blob;
  return fetch(`/api${path}`, {
    method,
    credentials: "same-origin",
    headers: body && !raw ? { "Content-Type": "application/json" } : undefined,
    body: body ? (raw ? body : JSON.stringify(body)) : undefined,
  });
};

let refreshing = null;

// Requête authentifiée : en cas de 401, tente une fois de renouveler la session
const request = async (method, path, body) => {
  let res = await send(method, path, body);
  if (res.status === 401 && !path.startsWith("/auth/")) {
    refreshing ||= send("POST", "/auth/refresh").finally(() => {
      refreshing = null;
    });
    const refreshed = await refreshing;
    if (refreshed.ok) res = await send(method, path, body);
  }
  return parse(res);
};

// Renouvelle la session si besoin, avant d'ouvrir un fichier de l'API par un simple lien
export const ensureSession = () => request("GET", "/notifications/unread-count").catch(() => {});

// Requête authentifiée ; une lecture réussie est gardée sur l'appareil et relue hors ligne
export const api = async (method, path, body) => {
  try {
    const data = await request(method, path, body);
    if (method === "GET") remember(path, data);
    return data;
  } catch (err) {
    if (method !== "GET" || !isNetworkError(err)) throw err;
    const copy = await recall(path);
    if (copy === undefined) throw new ApiError(0, "Hors ligne : cette page n'a pas encore été ouverte sur cet appareil");
    return copy;
  }
};

/**
 * Action qui peut attendre le réseau : hors ligne, elle rejoint la file d'envois et retourne `offline()`
 * (le résultat affiché en attendant, marqué `queued`) ; `refresh` met à jour la copie locale d'une lecture.
 */
const deferrable = async (method, path, body, { label, offline, refresh }) => {
  try {
    return await request(method, path, body);
  } catch (err) {
    if (!isNetworkError(err)) throw err;
    await enqueue(method, path, body, label);
    const result = { ...offline(), queued: true };
    if (refresh) {
      const [readPath, update] = refresh;
      const copy = await recall(readPath);
      if (copy) await remember(readPath, update(copy, result));
    }
    return result;
  }
};

/** Envoie les actions en attente ; retourne celles que l'API a refusées. */
export const syncPending = () => flush(request);

export const authApi = {
  me: () => api("GET", "/auth/me"),
  refresh: () => send("POST", "/auth/refresh").then(parse),
  login: (email, password) => send("POST", "/auth/login", { email, password }).then(parse),
  logout: () => send("POST", "/auth/logout").then(parse),
  tokenInfo: (token) => send("GET", `/auth/token?jeton=${encodeURIComponent(token)}`).then(parse),
  activate: (token, password) => send("POST", "/auth/activate", { token, password }).then(parse),
  forgot: (email) => send("POST", "/auth/forgot", { email }).then(parse),
};

export const demoApi = {
  personas: () => send("GET", "/demo/personas").then(parse),
  login: (code, persona) => send("POST", "/demo/login", { code, persona }).then(parse),
};

export const membersApi = {
  trombinoscope: () => api("GET", "/members"),
  profile: (id, preview = false) => api("GET", `/members/${id}${preview ? "?apercu=1" : ""}`),
  // Hors ligne : le profil affiché reste celui saisi, envoyé au retour du réseau
  updateMe: (changes, current) =>
    deferrable("PATCH", "/members/me", changes, { label: "Modification du profil", offline: () => ({ profile: current }) }),
  uploadAvatar: (blob) => {
    const form = new FormData();
    form.append("avatar", blob, "avatar.jpg");
    return api("PUT", "/members/me/avatar", form);
  },
  removeAvatar: () => api("DELETE", "/members/me/avatar"),
  onboardingDone: () => api("POST", "/members/me/onboarding"),
};

export const instrumentsApi = {
  list: () => api("GET", "/instruments"),
  get: (id) => api("GET", `/instruments/${id}`),
  create: (data) => api("POST", "/instruments", data),
  update: (id, changes) => api("PATCH", `/instruments/${id}`, changes),
  assign: (id, userId, isPrimary, replace = false) =>
    api("POST", `/instruments/${id}/assign`, { userId, isPrimary, replace }),
  release: (id) => api("POST", `/instruments/${id}/release`),
  setPrimary: (id) => api("POST", `/instruments/${id}/primary`),
};

export const costumesApi = {
  list: () => api("GET", "/costumes"),
  get: (id) => api("GET", `/costumes/${id}`),
  create: (data) => api("POST", "/costumes", data),
  update: (id, changes) => api("PATCH", `/costumes/${id}`, changes),
  remove: (id) => api("DELETE", `/costumes/${id}`),
  uploadPhoto: (id, file) => {
    const form = new FormData();
    form.append("photo", file, file.name);
    return api("PUT", `/costumes/${id}/photo`, form);
  },
  removePhoto: (id) => api("DELETE", `/costumes/${id}/photo`),
  addPiece: (id, data) => api("POST", `/costumes/${id}/pieces`, data),
  removePiece: (pieceId) => api("DELETE", `/costumes/pieces/${pieceId}`),
  setStock: (pieceId, sizes) => api("PUT", `/costumes/pieces/${pieceId}/stock`, { sizes }),
  assignments: (id) => api("GET", `/costumes/${id}/attributions`),
  suggestion: (userId) => api("GET", `/costumes/suggestion?userId=${userId}`),
  assign: (userId, items) => api("POST", "/costumes/attributions", { userId, items }),
  outfits: (seasonId) => api("GET", `/costumes/dotations${seasonId ? `?saison=${seasonId}` : ""}`),
  setOutfit: (seasonId, pupitre, cut, pieces) => api("PUT", `/costumes/dotations/${seasonId}/${pupitre}/${cut}`, pieces),
  dressGroup: (pupitre, cut) => api("POST", "/costumes/dotations/habiller", { pupitre, cut }),
  giveBack: (assignmentId) => api("POST", `/costumes/attributions/${assignmentId}/retour`),
  ofMember: (userId) => api("GET", `/costumes/membres/${userId}`),
  overview: () => api("GET", "/costumes/suivi"),
  loans: (all = false) => api("GET", `/costumes/prets${all ? "?tous=1" : ""}`),
  lend: (data) => api("POST", "/costumes/prets", data),
  returnLoan: (id) => api("POST", `/costumes/prets/${id}/retour`),
};

export const repairsApi = {
  meta: () => api("GET", "/repairs/meta"),
  report: (data) => api("POST", "/repairs", data),
  mine: () => api("GET", "/repairs/mine"),
  list: (view) => api("GET", `/repairs?view=${view}`),
  forInstrument: (instrumentId) => api("GET", `/repairs?instrument=${instrumentId}`),
  get: (id) => api("GET", `/repairs/${id}`),
  team: () => api("GET", "/repairs/team"),
  assign: (id, userId) => api("POST", `/repairs/${id}/assign`, userId ? { userId } : {}),
  resolve: (id, note) => api("POST", `/repairs/${id}/resolve`, { note }),
};

export const notificationsApi = {
  list: () => api("GET", "/notifications"),
  unreadCount: () => api("GET", "/notifications/unread-count"),
  read: (id) => api("POST", `/notifications/${id}/read`),
  readAll: () => api("POST", "/notifications/read-all"),
  demoEmails: () => api("GET", "/notifications/demo-emails"),
};

export const lightsApi = {
  list: () => api("GET", "/lights"),
  get: (id) => api("GET", `/lights/${id}`),
  ofMember: (userId) => api("GET", `/lights/member/${userId}`),
  create: (data) => api("POST", "/lights", data),
  update: (id, changes) => api("PATCH", `/lights/${id}`, changes),
  lend: (equipmentIds, userId, instrumentId) => api("POST", "/lights/lend", { equipmentIds, userId, instrumentId }),
  lendKit: (instrumentId, userId) => api("POST", "/lights/lend-kit", { instrumentId, userId }),
  giveBack: (id) => api("POST", `/lights/${id}/return`),
};

export const calendarApi = {
  status: () => api("GET", "/calendrier/abonnement"),
  create: () => api("POST", "/calendrier/abonnement"),
  remove: () => api("DELETE", "/calendrier/abonnement"),
  eventFileUrl: (id) => `/api/calendrier/evenements/${id}.ics`,
};

export const eventsApi = {
  list: (past = false) => api("GET", `/events${past ? "?passes=1" : ""}`),
  get: (id) => api("GET", `/events/${id}`),
  finances: (id) => api("GET", `/events/${id}/finances`),
  create: (data) => api("POST", "/events", data),
  update: (id, changes) => api("PATCH", `/events/${id}`, changes),
  remove: (id) => api("DELETE", `/events/${id}`),
  // Hors ligne : `offline` calcule les présences affichées en attendant ; la page de l'événement les garde
  respond: (id, data, offline) =>
    deferrable("PUT", `/events/${id}/reponse`, data, {
      label: "Réponse à un événement",
      offline,
      refresh: [`/events/${id}`, (copy, r) => ({ ...copy, responses: r.responses })],
    }),
  withdraw: (id, offline) =>
    deferrable("DELETE", `/events/${id}/reponse`, undefined, {
      label: "Réponse à un événement",
      offline,
      refresh: [`/events/${id}`, (copy, r) => ({ ...copy, responses: r.responses })],
    }),
  addGuest: (id, name) => api("POST", `/events/${id}/invites`, { name }),
  removeGuest: (id, guestId) => api("DELETE", `/events/${id}/invites/${guestId}`),
  setSets: (id, sets) => api("PUT", `/events/${id}/sets`, { sets }),
  stats: () => api("GET", "/events/stats"),
  memberStats: (userId) => api("GET", `/events/stats/membres/${userId}`),
  ranking: (count) => api("GET", `/events/stats/classement?nombre=${count}`),
  weather: (id) => api("GET", `/events/${id}/meteo`),
  correctResponse: (id, userId, data) => api("PUT", `/events/${id}/reponses/${userId}`, data),
  setLeaders: (id, leaders) => api("PUT", `/events/${id}/leaders`, { leaders }),
  venues: () => api("GET", "/events/venues"),
  searchPlaces: (q) => api("GET", `/events/venues/recherche?q=${encodeURIComponent(q)}`),
  createVenue: (data) => api("POST", "/events/venues", data),
  updateVenue: (id, changes) => api("PATCH", `/events/venues/${id}`, changes),
  series: () => api("GET", "/events/series"),
  createSeries: (data) => api("POST", "/events/series", data),
  updateSeries: (id, changes) => api("PATCH", `/events/series/${id}`, changes),
};

// Paramètres de recherche sans les valeurs vides
const toQuery = (params) => new URLSearchParams(Object.entries(params).filter(([, v]) => v));

export const treasuryApi = {
  references: () => api("GET", "/tresorerie/referentiel"),
  saveCategory: (id, data) => (id ? api("PATCH", `/tresorerie/categories/${id}`, data) : api("POST", "/tresorerie/categories", data)),
  saveMethod: (id, data) => (id ? api("PATCH", `/tresorerie/modes/${id}`, data) : api("POST", "/tresorerie/modes", data)),
  entries: (filters) => api("GET", `/tresorerie/ecritures?${toQuery(filters)}`),
  summary: (filters) => api("GET", `/tresorerie/ecritures/bilan?${toQuery(filters)}`),
  accounts: (exercice) => api("GET", `/tresorerie/comptes?${toQuery({ exercice })}`),
  prestations: (exercice) => api("GET", `/tresorerie/prestations?${toQuery({ exercice })}`),
  saveAccount: (id, data) => (id ? api("PATCH", `/tresorerie/comptes/${id}`, data) : api("POST", "/tresorerie/comptes", data)),
  addTransfer: (data) => api("POST", "/tresorerie/virements", data),
  removeTransfer: (id) => api("DELETE", `/tresorerie/virements/${id}`),
  csvUrl: (filters) => `/api/tresorerie/ecritures/export.csv?${toQuery(filters)}`,
  createEntry: (data) => api("POST", "/tresorerie/ecritures", data),
  updateEntry: (id, data) => api("PATCH", `/tresorerie/ecritures/${id}`, data),
  deleteEntry: (id) => api("DELETE", `/tresorerie/ecritures/${id}`),
  settle: (id, data) => api("PUT", `/tresorerie/ecritures/${id}/reglement`, data),
  unsettle: (id) => api("DELETE", `/tresorerie/ecritures/${id}/reglement`),
  attachments: (id) => attachmentsApi(`/tresorerie/ecritures/${id}/justificatifs`),
  saveVehicle: (id, data) => (id ? api("PATCH", `/tresorerie/vehicules/${id}`, data) : api("POST", "/tresorerie/vehicules", data)),
};

// Justificatifs rangés sous « base » : adresse d'un fichier, ajout (champ « fichier »), retrait
const attachmentsApi = (base) => ({
  url: (fileId) => `/api${base}/${fileId}`,
  add: (file) => {
    const form = new FormData();
    form.append("fichier", file, file.name);
    return api("POST", base, form);
  },
  remove: (fileId) => api("DELETE", `${base}/${fileId}`),
});

// Défraiements des prestations
export const claimsApi = {
  list: (filters) => api("GET", `/defraiements?${toQuery(filters)}`),
  create: (data) => api("POST", "/defraiements", data),
  update: (id, data) => api("PUT", `/defraiements/${id}`, data),
  remove: (id) => api("DELETE", `/defraiements/${id}`),
  attachments: (id) => attachmentsApi(`/defraiements/${id}/justificatifs`),
  validate: (id) => api("POST", `/defraiements/${id}/validation`, {}),
  refuse: (id, note) => api("POST", `/defraiements/${id}/refus`, { note }),
  reopen: (id) => api("DELETE", `/defraiements/${id}/decision`),
  setKm: (id, distanceKm) => api("PUT", `/defraiements/${id}/km`, { distanceKm }),
  members: () => api("GET", "/defraiements/membres"),
};

export const adminApi = {
  dashboard: () => api("GET", "/admin/tableau-de-bord"),
  members: (status = "actif") => api("GET", `/admin/members?status=${status}`),
  member: (id) => api("GET", `/admin/members/${id}`),
  auditLog: (filters) => api("GET", `/admin/journal?${toQuery(filters)}`),
  activity: (filters) => api("GET", `/admin/activite?${toQuery(filters)}`),
  create: (data) => api("POST", "/admin/members", data),
  update: (id, changes) => api("PATCH", `/admin/members/${id}`, changes),
  invite: (id) => api("POST", `/admin/members/${id}/invite`),
  inviteAll: () => api("POST", "/admin/members/invite-all"),
  exportUrl: (status) => `/api/admin/members/export?status=${status}`,
  importCsv: (text, apply) =>
    api("POST", `/admin/members/import${apply ? "?appliquer=1" : ""}`, new Blob([text], { type: "text/csv" })),
  archive: (id) => api("POST", `/admin/members/${id}/archive`),
  reactivate: (id) => api("POST", `/admin/members/${id}/reactivate`),
  remove: (id) => api("DELETE", `/admin/members/${id}`),
  membership: (id, changes) => api("PATCH", `/admin/members/${id}/membership`, changes),
  grantRole: (id, role) => api("POST", `/admin/members/${id}/roles`, { role }),
  revokeRole: (id, role) => api("DELETE", `/admin/members/${id}/roles/${role}`),
  seasons: () => api("GET", "/admin/seasons"),
  openSeason: (carryCommissions) => api("POST", "/admin/seasons", { carryCommissions }),
  setDuesAmount: (id, duesAmount) => api("PATCH", `/admin/seasons/${id}`, { duesAmount }),
  organisation: () => api("GET", "/admin/organisation"),
  createRole: (label, color) => api("POST", "/admin/roles", { label, color }),
  deleteRole: (key) => api("DELETE", `/admin/roles/${key}`),
  setCommission: (key, userId, level) => api("PUT", `/admin/commissions/${key}/members/${userId}`, { level }),
  removeCommission: (key, userId) => api("DELETE", `/admin/commissions/${key}/members/${userId}`),
};

// Journal d'activité : pages vues et erreurs du navigateur
export const activityApi = {
  page: (path) => request("POST", "/activite/page", { path }),
  error: (data) => request("POST", "/activite/erreur", data),
};

export const healthApi = () => send("GET", "/health").then(parse);

// Tour : clients des prestations et leurs contacts
export const tourApi = {
  clients: (q) => api("GET", `/tour/clients?${toQuery({ q })}`),
  client: (id) => api("GET", `/tour/clients/${id}`),
  saveClient: (id, data) => (id ? api("PATCH", `/tour/clients/${id}`, data) : api("POST", "/tour/clients", data)),
  saveContact: (clientId, id, data) =>
    id ? api("PATCH", `/tour/clients/${clientId}/contacts/${id}`, data) : api("POST", `/tour/clients/${clientId}/contacts`, data),
  removeContact: (clientId, id) => api("DELETE", `/tour/clients/${clientId}/contacts/${id}`),
  quotes: (filters = {}) => api("GET", `/tour/devis?${toQuery(filters)}`),
  quote: (id) => api("GET", `/tour/devis/${id}`),
  quotePdfUrl: (id) => `/api/tour/devis/${id}/pdf`,
  invoices: (filters = {}) => api("GET", `/tour/factures?${toQuery(filters)}`),
  invoice: (id) => api("GET", `/tour/factures/${id}`),
  createInvoice: (quoteId) => api("POST", "/tour/factures", { quoteId }),
  cancelInvoice: (id, reason) => api("POST", `/tour/factures/${id}/annulation`, { reason }),
  invoicePdfUrl: (id) => `/api/tour/factures/${id}/pdf`,
  creditNotePdfUrl: (id) => `/api/tour/factures/${id}/avoir/pdf`,
  addPayment: (id, data) => api("POST", `/tour/factures/${id}/paiements`, data),
  removePayment: (id, entryId) => api("DELETE", `/tour/factures/${id}/paiements/${entryId}`),
  organization: () => api("GET", "/tour/association"),
  saveOrganization: (data) => api("PATCH", "/tour/association", data),
  createQuote: (data) => api("POST", "/tour/devis", data),
  updateQuote: (id, data) => api("PATCH", `/tour/devis/${id}`, data),
  deleteQuote: (id) => api("DELETE", `/tour/devis/${id}`),
  setQuoteStatus: (id, status) => api("PUT", `/tour/devis/${id}/statut`, { status }),
  addReminder: (id, data) => api("POST", `/tour/devis/${id}/relances`, data),
  markReminder: (id, reminderId, done) => api("PUT", `/tour/devis/${id}/relances/${reminderId}`, { done }),
  removeReminder: (id, reminderId) => api("DELETE", `/tour/devis/${id}/relances/${reminderId}`),
};

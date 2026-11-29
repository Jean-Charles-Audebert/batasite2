/**
 * Appels à l'API membres. La session est portée par des cookies HttpOnly :
 * aucun jeton n'est manipulé ni stocké par le JavaScript de l'application.
 */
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

const send = (method, path, body) => {
  const isForm = body instanceof FormData;
  return fetch(`/api${path}`, {
    method,
    credentials: "same-origin",
    headers: body && !isForm ? { "Content-Type": "application/json" } : undefined,
    body: body ? (isForm ? body : JSON.stringify(body)) : undefined,
  });
};

let refreshing = null;

// Requête authentifiée : en cas de 401, tente une fois de renouveler la session
export const api = async (method, path, body) => {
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

export const authApi = {
  me: () => api("GET", "/auth/me"),
  refresh: () => send("POST", "/auth/refresh").then(parse),
  login: (email, password) => send("POST", "/auth/login", { email, password }).then(parse),
  logout: () => send("POST", "/auth/logout").then(parse),
};

export const demoApi = {
  personas: () => send("GET", "/demo/personas").then(parse),
  login: (code, persona) => send("POST", "/demo/login", { code, persona }).then(parse),
};

export const membersApi = {
  trombinoscope: () => api("GET", "/members"),
  profile: (id) => api("GET", `/members/${id}`),
  updateMe: (changes) => api("PATCH", "/members/me", changes),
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

export const healthApi = () => send("GET", "/health").then(parse);

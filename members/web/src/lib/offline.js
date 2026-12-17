/**
 * Hors ligne : les données déjà consultées restent lisibles (copie locale de chaque lecture réussie) et certaines
 * actions (réponse à un événement, profil…) attendent dans une file, envoyée dans l'ordre au retour du réseau.
 * Tout est rangé dans IndexedDB, sur l'appareil du membre, et effacé à la déconnexion.
 */
const DB_NAME = "membres-hors-ligne";
const STORES = ["lectures", "envois"];
const listeners = new Set();

const open = () =>
  new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore("lectures");
      request.result.createObjectStore("envois", { keyPath: "key" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

// Une opération sur un magasin ; `run` reçoit le magasin et retourne la requête dont on veut le résultat
const withStore = async (name, mode, run) => {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(name, mode);
    const request = run(tx.objectStore(name));
    tx.oncomplete = () => resolve(request?.result);
    tx.onerror = () => reject(tx.error);
  });
};

const safe = (promise, fallback) => promise.catch(() => fallback);

/** Copie locale d'une lecture réussie, et sa relecture hors ligne. */
export const remember = (path, data) => safe(withStore("lectures", "readwrite", (s) => s.put(data, path)));
export const recall = (path) =>
  safe(
    withStore("lectures", "readonly", (s) => s.get(path)),
    undefined,
  );

/** File d'envois : une seule entrée par ressource (la dernière action l'emporte), rejouée dans l'ordre d'arrivée. */
export const pending = () =>
  safe(
    withStore("envois", "readonly", (s) => s.getAll()),
    [],
  ).then((list) => list.sort((a, b) => a.at - b.at));
export const enqueue = async (method, path, body, label) => {
  await withStore("envois", "readwrite", (s) => s.put({ key: path, method, path, body, label, at: Date.now() }));
  notify();
};
const dequeue = (key) => withStore("envois", "readwrite", (s) => s.delete(key));

/** Efface tout (déconnexion). */
export const forget = () => safe(Promise.all(STORES.map((name) => withStore(name, "readwrite", (s) => s.clear()))));

/** Erreur réseau (pas de réponse du serveur), par opposition à un refus de l'API. */
export const isNetworkError = (err) => err instanceof TypeError;

/** Rejoue la file avec `send` ; une action refusée par l'API est abandonnée et signalée. Retourne les échecs. */
export const flush = async (send) => {
  const failures = [];
  for (const item of await pending()) {
    try {
      await send(item.method, item.path, item.body);
    } catch (err) {
      if (isNetworkError(err)) break;
      failures.push({ label: item.label, message: err.message });
    }
    await dequeue(item.key);
  }
  notify();
  return failures;
};

/** Abonnement aux changements de la file (pour l'afficher). */
export const subscribe = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
const notify = () => pending().then((list) => listeners.forEach((l) => l(list)));

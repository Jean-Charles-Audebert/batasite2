/**
 * Notifications push sur cet appareil : prise en charge, activation (permission du navigateur puis abonnement
 * enregistré par l'API) et désactivation. Sur iPhone, elles ne marchent qu'une fois l'appli ajoutée à l'écran d'accueil.
 */
import { api } from "./api";

export const isIos = () =>
  /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const installed = () => window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;

// "ok" | "ios-install" (iPhone : ajouter d'abord à l'écran d'accueil) | "unsupported"
export const pushSupport = () => {
  if (isIos() && !installed()) return "ios-install";
  return "serviceWorker" in navigator && "PushManager" in window && "Notification" in window ? "ok" : "unsupported";
};

// "granted" | "denied" | "default"
export const pushPermission = () => (typeof Notification === "undefined" ? "default" : Notification.permission);

const registration = () => navigator.serviceWorker.ready;
export const currentSubscription = async () => (await registration()).pushManager.getSubscription();

// Clé VAPID (base64url) -> octets attendus par le navigateur
const toBytes = (base64url) => {
  const base64 = (base64url + "=".repeat((4 - (base64url.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
};

// Nom de l'appareil, pour s'y retrouver : premier motif reconnu
const SYSTEMS = [[/iPhone|iPad/, "iPhone"], [/Android/, "Android"], [/Mac/, "Mac"], [/Windows/, "Windows"], [/./, "Linux"]];
const BROWSERS = [[/Edg\//, "Edge"], [/Firefox\//, "Firefox"], [/Chrome\//, "Chrome"], [/./, "Safari"]];
const match = (list) => list.find(([pattern]) => pattern.test(navigator.userAgent))[1];
const deviceName = () => `${match(BROWSERS)} sur ${match(SYSTEMS)}`;

export const enablePush = async () => {
  if ((await Notification.requestPermission()) !== "granted")
    throw new Error("Les notifications sont refusées par le navigateur.");
  const { publicKey } = await api("GET", "/push");
  const reg = await registration();
  const subscription =
    (await reg.pushManager.getSubscription()) ||
    (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toBytes(publicKey) }));
  await api("POST", "/push/abonnements", { ...subscription.toJSON(), device: deviceName() });
};

export const disablePush = async () => {
  const subscription = await currentSubscription();
  if (!subscription) return;
  await api("DELETE", "/push/abonnements", { endpoint: subscription.endpoint });
  await subscription.unsubscribe();
};

export const testPush = () => api("POST", "/push/essai");

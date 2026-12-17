/* global process */
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

// Identité de l'appli installée (PWA), fixée à la construction de l'image (arguments du Dockerfile).
// Le nom, le logo et les couleurs affichés dans l'appli viennent de l'API (/api/config).
const APP_NAME = process.env.VITE_APP_NAME || "Espace membres";
const APP_SHORT_NAME = process.env.VITE_APP_SHORT_NAME || "Membres";
const THEME_COLOR = process.env.VITE_THEME_COLOR || "#0f766e";

export default defineConfig({
  plugins: [
    react(),
    // Même identité dans index.html (titre, couleur de la barre du navigateur)
    {
      name: "app-identity",
      transformIndexHtml: {
        order: "pre",
        handler: (html) =>
          html
            .replaceAll("%APP_NAME%", APP_NAME)
            .replaceAll("%APP_SHORT_NAME%", APP_SHORT_NAME)
            .replaceAll("%THEME_COLOR%", THEME_COLOR),
      },
    },
    VitePWA({
      registerType: "autoUpdate",
      includeAssets: ["icons/apple-touch-icon.png", "icons/favicon-48.png"],
      manifest: {
        name: APP_NAME,
        short_name: APP_SHORT_NAME,
        description: `L'application des membres – ${APP_SHORT_NAME}`,
        lang: "fr",
        start_url: "/",
        scope: "/",
        display: "standalone",
        orientation: "portrait",
        background_color: THEME_COLOR,
        theme_color: THEME_COLOR,
        icons: [
          { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
          { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      workbox: {
        // Les données de l'API ne passent pas par le service worker (copie hors ligne gérée par l'application,
        // effacée à la déconnexion) ; seuls les avatars, images sans nom, restent en cache pour le hors ligne
        navigateFallbackDenylist: [/^\/api\//],
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.pathname.startsWith("/api/avatars/"),
            handler: "CacheFirst",
            options: { cacheName: "avatars", expiration: { maxEntries: 300, maxAgeSeconds: 30 * 86400 } },
          },
        ],
        // Réception et ouverture des notifications push
        importScripts: ["/push-sw.js"],
      },
    }),
  ],
  server: {
    port: 5174,
    proxy: {
      "/api": { target: "http://localhost:5100", changeOrigin: true },
    },
  },
});

import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: "autoUpdate",
      includeAssets: ["icons/apple-touch-icon.png", "icons/favicon-48.png"],
      manifest: {
        name: "Batala La Rochelle – Membres",
        short_name: "Batala LR",
        description: "L'application des membres de Batala La Rochelle",
        lang: "fr",
        start_url: "/",
        scope: "/",
        display: "standalone",
        orientation: "portrait",
        background_color: "#c8282d",
        theme_color: "#c8282d",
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

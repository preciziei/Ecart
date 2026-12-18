import { cloudflare } from "@cloudflare/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";

const commit = (process.env.GITHUB_SHA ?? "").slice(0, 7) || "dev";

export default defineConfig({
  define: { __COMMIT__: JSON.stringify(commit) },
  plugins: [
    react(),
    tailwindcss(),
    cloudflare(),
    VitePWA({
      registerType: "autoUpdate",
      injectRegister: false,
      includeAssets: ["icon.svg", "apple-touch-icon.png"],
      manifest: {
        name: "Ecart - Transport public Ieșean",
        short_name: "Ecart",
        description: "Live buses, trams and trolleybuses in Iași: positions, speeds and arrival times.",
        lang: "ro",
        start_url: "/",
        scope: "/",
        display: "standalone",
        orientation: "any",
        theme_color: "#1565c0",
        background_color: "#fdfbff",
        categories: ["travel", "navigation"],
        icons: [
          { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
          { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
          { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
          { src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
        ],
        shortcuts: [
          { name: "Stații apropiate", short_name: "Aproape", url: "/nearby" },
          { name: "Salvate", short_name: "Salvate", url: "/saved" },
        ],
      },
      workbox: {
        navigateFallback: "/index.html",
        navigateFallbackDenylist: [/^\/api\//],
        globPatterns: ["**/*.{js,css,html,svg,png,webmanifest}"],
        // The map library is large; allow it in the precache so the app opens offline.
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        skipWaiting: true,
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.pathname === "/api/live",
            handler: "NetworkFirst",
            options: {
              cacheName: "ecart-live",
              networkTimeoutSeconds: 5,
              expiration: { maxEntries: 1 },
              cacheableResponse: { statuses: [200] },
            },
          },
          {
            urlPattern: ({ url }) => url.pathname === "/api/static",
            handler: "StaleWhileRevalidate",
            options: { cacheName: "ecart-static", expiration: { maxEntries: 4 } },
          },
          {
            urlPattern: ({ url }) => url.hostname === "tiles.openfreemap.org",
            handler: "StaleWhileRevalidate",
            options: {
              cacheName: "ecart-map",
              expiration: { maxEntries: 800, maxAgeSeconds: 14 * 24 * 3600 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
        ],
      },
    }),
  ],
  build: { chunkSizeWarningLimit: 1200 },
});

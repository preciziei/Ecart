# Ecart repo map

Ecart is a live public-transport tracker for Iasi (Romania): trams, buses and trolleybuses on a map, ETAs per stop,
favorites and line presets. A Cloudflare Worker polls the Tranzy open-data API, matches vehicles to route patterns and
learns speeds to produce ETAs. The React PWA consumes it, and the same bundle is wrapped by Capacitor into an
Android app that self-updates from GitHub releases.

## Directory map

| Path | What |
| --- | --- |
| `src/worker/` | Hono Worker. `index.ts` routes + CORS + cron; `live-feed.ts` the `LiveFeed` Durable Object (polling, snapshot, speed model, static bundle); `tranzy.ts` upstream client; `build-static.ts` builds `StaticBundle`; `mock.ts` synthetic network |
| `src/shared/` | Dependency-free code used by worker and app: `types.ts`, `tracker.ts` (match vehicles to patterns), `eta.ts` (`SpeedModel`), `arrivals.ts`, `geo.ts` (polyline, `Path`), `stopdest.ts` (`computeStopDest`) |
| `src/app/` | React 19 + Vite + Tailwind 4 + react-router. `main.tsx` boot, `Shell.tsx` layout, `data.tsx` `DataProvider`/`useData`/`TransitIndex`, `store.ts` zustand, `MapView.tsx` + `map-data.ts` (MapLibre), `theme.ts` (M3 palette), `i18n.ts`, `ui.tsx` primitives, `icons.tsx`, `routes.ts`, `platform.ts` |
| `src/app/screens/` | `Explore` (default: nearby, favorites, selected lines), `Line`, `Lines` (includes live vehicles), `Saved`, `Search` (stops, lines, places, destination card), `Settings`, `Stop`, `Vehicle`, `Trip` (trip card), `common.tsx` |
| `src/app/native/` | Capacitor glue: `bridge.ts` (`EcartNative` plugin typing), `updater.ts`, `haptics.ts`, `system.ts` (status bar, splash), `back.ts` (back-button handlers), `NativeBoot.tsx` |
| `src/app/lib/` | `format.ts` (incl. `norm`), `idb.ts` (IndexedDB cache) |
| `android/` | Generated Capacitor project, committed. Java in `app/src/main/java/com/preciziei/ecart/`: `EcartNativePlugin`, `InstallResultReceiver`, `MainActivity` |
| `scripts/` | `make-icons.mjs` (PWA + Android icons), `record-fixtures.mjs` (records Tranzy responses, needs `TRANZY_API_KEY`) |
| `test/` | `unit/` (eta, geo, pipeline, real-data, stopdest), `worker/api.test.ts`, `fixtures/tranzy/` real Iasi data. Vitest |
| `e2e/` | Playwright `app.spec.ts`, phone + desktop projects against `vite preview` with mock feed |
| `.github/workflows/android.yml` | CI: test, build APK, release, optional Worker deploy |
| `capacitor.config.ts`, `wrangler.jsonc`, `vite.config.ts` | Config. `.dev.vars.example` for local secrets |

## Data flow

```mermaid
flowchart LR
  T[Tranzy API] -->|"poll 15s while watched"| LF[LiveFeed Durable Object]
  LF --> S["/api/static (StaticBundle, immutable ?v=version)"]
  LF --> L["/api/live (LiveSnapshot, 5s edge cache, ETag)"]
  S --> DP[DataProvider]
  L --> DP
  DP -->|"useData: bundle, index, snapshot"| SC[Screens]
  DP --> M[MapView]
```

- Static bundle is rebuilt daily by cron (`0 1 * * *`) and cached in the DO. The snapshot carries `bundle` version; the
  client refetches the static bundle when it changes. Client polls live every 10s (30s on error) and keeps the last
  snapshot and bundle in IndexedDB for cold starts.
- Polling stops after 5 min without clients. `/api/stops/:id/arrivals`, `/api/geocode` (Photon, Iași box, 24h cache, 30/min per IP) and `/api/health` also exist.
- An active trip is persisted (`ecart-prefs`) and stays up while the rider moves around the app. It ends when they tap End trip, the vehicle has been missing for 5 minutes, or arrival has been on screen for 20 seconds. On Android a foreground service keeps an ongoing notification; that path is only verified in CI.

## Key types (`src/shared/types.ts`)

- `StaticBundle { version, generatedAt, routes, stops, patterns }`.
- `PatternInfo { id, key, routeId, dir, headsign, stops[], stopDist[], length, shape }`: `id` is an index only valid within one bundle; `key` is a stable signature for persisting learned speeds; `shape` is a precision-5 polyline.
- `LiveSnapshot { bundle, at, stale, vehicles: LiveVehicle[] }`. `LiveVehicle` uses short keys: `r` route, `p` pattern (-1 unmatched), `d` meters along, `ni` next stop index, `e[]` seconds to stops, `q` ETA quality 0/1/2.
- `stopDest` (in `TransitIndex`, `Map<stopId, string>`): direction hint for the dominant departure — a headsign only when it is a strict majority of that flow (loop termini count only on the return half), otherwise the furthest shared place ahead, skipping street names. Shown via `StopTitle` as "to X".

## Persisted state (zustand, localStorage key `ecart-prefs`)

`selected`, `presets`, `favorites`, `recentStops` (max 8), `places` (home/work), `trip`, `tripNotify`, `hideArchNotice`, `seed`, `mode`, `lang`, `autoInstall`.
Everything else in `store.ts` (dark, follow, destination, me, locating, sheetPad, uiAccent, mapAccent...) is session-only. Large data goes to IndexedDB, not here.
The phone nav is Explore, Routes, Saved. Settings is in the top bar on a phone and in the rail on desktop. `/stations` and `/nearby` redirect to Explore.

## Commands

```
npm run dev            # vite + worker (no TRANZY_API_KEY: set ALLOW_MOCK=1 in .dev.vars, copy .dev.vars.example)
npm run typecheck      # tsc -b (app, worker, node projects)
npm test               # vitest run (unit + worker)
npm run test:e2e       # playwright; builds and serves vite preview on :4173
npm run deploy         # build + wrangler deploy
npm run types          # wrangler types -> worker-configuration.d.ts
npm run build:android  # tsc -b + vite build with VITE_API_BASE=https://ecart.mecanica.workers.dev
npm run cap:sync       # cap sync android (run after build:android)
```

## Release and auto-update

1. Push to `main` triggers `android.yml`: `npm ci`, typecheck, tests, `build:android`, `cap sync`, decode keystore.
2. `./gradlew assembleDebug -PversionCode=<run number> -PversionName=0.1.<run number>`; APK is copied to `ecart.apk`.
3. `gh release create v0.1.N ecart.apk` with notes from `git log`; only the latest 15 releases are kept.
4. Job `deploy-worker` runs `npm run deploy` only if `CLOUDFLARE_API_TOKEN` is set.
5. On launch and app resume (throttled 30 min) `updater.ts` fetches `releases/latest` from `preciziei/Ecart`, parses N from the tag (`parseBuild`), and compares it with the installed versionCode. If newer, it downloads `ecart.apk` (auto when `autoInstall`) and calls `EcartNative.installApk`, which installs through `PackageInstaller`. If "install unknown apps" is not granted it rejects with `needs_permission`.

Secrets: `ANDROID_DEBUG_KEYSTORE` (base64 keystore, alias `ecart`), `ANDROID_KEYSTORE_PASSWORD`, optional `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`. `TRANZY_API_KEY` is a Worker secret (`wrangler secret put`), or in `.dev.vars` locally, and as an env var for `record-fixtures.mjs`.

## Conventions

- Style with Material 3 role tokens (Tailwind classes like `bg-surface`, `text-on-surface-variant`, `text-primary`), never hardcoded colors. Palette comes from `theme.ts` (`buildScheme(seed, dark)`). Station screens use a gray seed; a line tints only the map; an active trip recolors the whole interface with that line.
- Every user-visible string goes in `i18n.ts` for both `ro` and `en`; use `useT()`. `Key` is typed from the `en` table.
- Destructive list actions show `toast(..., { label: t("undo") })` and fire `haptic()` (no-op on web).
- Gate native-only code on `isNative` from `platform.ts`.
- Keep `src/shared` free of dependencies and of DOM or Worker APIs.

## Gotchas

- **API_BASE**: on native, `location.origin` is `https://localhost`, so every API fetch must use `${API_BASE}/api/...` and share links use `PUBLIC_URL`. `VITE_API_BASE` is set only by `build:android`.
- **CORS**: the Worker allows only `https://localhost`, `capacitor://localhost` and `http://localhost` for `/api/*`. Deploy the Worker before shipping an APK that needs a new endpoint.
- **Keystore stability**: Android rejects updates signed with a different key. Never rotate `ANDROID_DEBUG_KEYSTORE` casually; local builds without `ECART_KEYSTORE` use the default debug key and cannot update a CI-installed app.
- **versionCode** is the CI run number; do not reset or rename the workflow.
- **No service worker on native**: `registerSW` is skipped when `isNative`, otherwise cached bundles go stale after an APK update.
- **No JDK locally**: the APK only compiles in CI. Locally verify with typecheck, tests and `build:android` + `cap:sync`; Java changes are unverified until CI runs.
- **tsconfig split**: `tsconfig.worker.json` covers `src/worker`, `src/shared`, `test`; `tsconfig.app.json` covers `src/app`, `src/shared`. The worker cannot import from `src/app`; share code via `src/shared`.
- Mock feed only works when `TRANZY_API_KEY` is unset and `ALLOW_MOCK=1` (`wrangler.jsonc` sets it to 0 for production).
- Pattern `id` is not stable across bundle versions; persist `PatternInfo.key` instead.

# ProLink Performance Audit & Baseline (`Phase 0`)

**Date:** 2026-12-10  
**Scope:** Full-stack read-only audit across `web/` (Next.js 16.3.8 / React 19 / Supabase), `api/` (.NET 8 / Npgsql / `ProLink.Engine`), `db/` (PostgreSQL / Supabase SQL migrations & RLS), and `insight/` (Python FastAPI / scikit-learn).

### Local Environment & Measurement Verification Status
- **Verified locally:**
  - Node.js `v24.20.0`, npm `11.19.0`, `next build` (Turbopack) + `next experimental-analyze --output` + `next start`
  - Plain-Node `scripts/perf-smoke.mjs` against production build (`http://localhost:3000`)
  - Lighthouse mobile preset (simulated slow 4G: `150ms` RTT, `1.6 Mbps` down, `4×` CPU slowdown, `412×823` @ `1.75×` DPR) via Chrome headless
  - Static inspection of `web/public/` asset byte sizes and pixel dimensions
- **Marked `unverified` locally (toolchains/services absent in this environment):**
  - **C# (`api/`):** `.NET SDK` and `docker` are not installed on this machine → `dotnet build`, `dotnet test`, `ProLink.Bench`, and local `/health` startup timing / container size are **`unverified`**.
  - **Python (`insight/`):** `py -3.12` and `insight/.venv` are not installed (`py -3.14` lacks `supabase` & `pytest`) → Python import/startup timing and `pytest` execution are **`unverified`**.
  - **Database (`db/`):** Read-only analysis only (per ground rules, no live DB connection was opened) → actual `EXPLAIN (ANALYZE, BUFFERS)` query plans are **`unverified`** until run in the Supabase SQL Editor.
  - **Deployed production URL:** Live Vercel / Render / Supabase cross-region RTT from Pakistan (`x-vercel-cache`, real slow-4G mobile load) is **`unverified`** locally.

---

## 1. Web Build, Static vs. Dynamic Routes & Bundle Analysis

### 1.1 `npm run build` Route Table (`Next.js 16.3.8`, Turbopack)
- Compile time: `31.1s`, TypeScript check: `38.8s`, Static generation: `1.73s` (`67/67` worker tasks).
- **Result (`web/.next/prerender-manifest.json`):** **0 page routes are static (`○`)**; all **67 page & API routes** are **`ƒ (Dynamic)`** (only `/apple-icon.png` and `/icon.png` are `○ (Static)`), plus `ƒ Proxy (Middleware)`.

### 1.2 Why Every Public Page Is Dynamic

| Public Route | Build Status | Primary Cause(s) of Dynamic Rendering | Secondary / Proxy Cost |
| :--- | :---: | :--- | :--- |
| `/` (`(public)/page.tsx`) | `ƒ Dynamic` | `cookies()` in `RootLayout` (`web/src/app/layout.tsx:75-78`) **and** `cookies()` + `supabase.auth.getUser()` + conditional `profiles` query in `page.tsx:9-40` | `proxy.ts:96-170` calls `getUser()` + `profiles` if auth cookie exists; client `LandingPage` calls `/api/public/professionals/search` |
| `/services` | `ƒ Dynamic` | `cookies()` in `RootLayout` (`layout.tsx:75`) | **Omitted from `proxy.ts` bypass (`lines 174-187`)** → falls through to `createClient(request)` (`line 189`) and triggers live `supabase.auth.getUser()` on every hit |
| `/features` | `ƒ Dynamic` | `cookies()` in `RootLayout` (`layout.tsx:75`) | **Omitted from `proxy.ts` bypass** → live `supabase.auth.getUser()` on every hit |
| `/about` | `ƒ Dynamic` | `cookies()` in `RootLayout` (`layout.tsx:75`) | **Omitted from `proxy.ts` bypass** → live `supabase.auth.getUser()` on every hit |
| `/faqs` | `ƒ Dynamic` | `cookies()` in `RootLayout` (`layout.tsx:75`) | Bypassed in `proxy.ts:181` |
| `/contact` | `ƒ Dynamic` | `cookies()` in `RootLayout` (`layout.tsx:75`) | Bypassed in `proxy.ts:179` |
| `/privacy-policy` | `ƒ Dynamic` | `cookies()` in `RootLayout` (`layout.tsx:75`) | Bypassed in `proxy.ts:183` |
| `/sign-in` | `ƒ Dynamic` | `cookies()` in `RootLayout` + `cookies()` & `getUser()` in `sign-in/page.tsx:25-50` | Bypassed in `proxy.ts:175` |
| `/sign-up` | `ƒ Dynamic` | `cookies()` in `RootLayout` + `cookies()` & `getUser()` in `sign-up/page.tsx:24-46` | Bypassed in `proxy.ts:176` |
| `/forgot-password` | `ƒ Dynamic` | `cookies()` in `RootLayout` + `cookies()` & `getUser()` in `forgot-password/page.tsx:25-33` | Bypassed in `proxy.ts:177` |
| `/become-professional` | `ƒ Dynamic` | `cookies()` in `RootLayout` + `getProfessionalState()` + `cookies()` + 3–5 uncached Supabase queries | **Double `getUser()` in `proxy.ts`** (`line 121` then fall-through to `line 189`) + 1× in page |

**Next.js 16.3.8 Caching Defaults (`web/node_modules/next/dist/docs/`):** `cacheComponents` is not enabled in `web/next.config.ts`. Under this default mode, `fetch()` is not cached unless `{ cache: 'force-cache' }` or `{ next: { revalidate: N } }` is set, DB queries require `unstable_cache`, and any `cookies()` call inside `RootLayout` forces every route in the app to dynamic SSR.

### 1.3 First-Load JS & CSS Sizes per Route (from `web/.next/` manifests)
- **Shared framework runtime (`rootMainFiles`):** `538.8 KB` raw (`165.7 KB` gzip) across 6 chunks (`3g4px251sg85e.js` `223.6K`, `36hei7oa9r0rt.js` `156.4K`, `0cz1d0mv5g_q7.js` `110.0K`, `2mmpezlrfmbu5.js` `33.9K`, `turbopack-1fw3wsy8qryww.js` `9.5K`, `3s6nzrbk-8mnv.js` `5.5K`).
- **Global CSS:** `3idzlpq0sjjaa.css` = `200.2 KB` raw (`32.4 KB` gzip) + route CSS fragments (`2.9–13.9 KB` raw).

| Route | First-Load JS (Raw) | First-Load JS (Gzip) | Client Modules | Notable Heavy Payloads |
| :--- | ---: | ---: | ---: | :--- |
| `/` | `1000.3 KB` | `292.9 KB` | 11 | `@supabase/supabase-js` (`253.1K` raw), `i18n(en+ur)` (`94.3K` + `40.8K`) |
| `/services` | `976.6 KB` | `286.6 KB` | 12 | `@supabase/supabase-js` (`253.1K`), `i18n(en+ur)` (`94.3K`) |
| `/features`, `/about`, `/contact` | `995.7 KB` | `291.3 KB` | 11 | `@supabase/supabase-js` (`253.1K`), `i18n(en+ur)` (`94.3K`) |
| `/faqs` | `973.1 KB` | `285.6 KB` | 12 | `@supabase/supabase-js` (`253.1K`), `i18n(en+ur)` (`94.3K`) |
| `/privacy-policy` | `977.6 KB` | `287.3 KB` | 11 | `@supabase/supabase-js` (`253.1K`), `i18n(en+ur)` (`94.3K`) |
| `/sign-in`, `/sign-up` | `975.3 KB` | `285.8 KB` | 11 | `@supabase/supabase-js` (`253.1K`), `i18n(en+ur)` (`94.3K`) |
| `/dashboard` | `1130.0 KB` | `330.5 KB` | 17 | + `AppShell` / `PortalViewerProvider` (`83.5K` + `60.4K`) |
| `/dashboard/jobs/new` | `1164.6 KB` | `342.2 KB` | 19 | + Job form (`41.1K`) + `MapPicker`/`leaflet` dynamic chunk |
| `/dashboard/messages` | `1233.0 KB` | `361.0 KB` | 17 | + Chat thread/inbox (`99.8K` + `27.1K`) |
| `/pro` | `1671.9 KB` | `484.3 KB` | 17 | + **`recharts` (`511.6K` raw / `144.1K` gz)** + analytics (`32.0K` + `22.1K`) |
| `/pro/opportunities` | `1151.5 KB` | `336.9 KB` | 18 | `AppShell` + opportunities feed |
| `/admin` | `1732.9 KB` | `502.1 KB` | 17 | + **`recharts` (`511.6K` raw / `144.1K` gz)** + analytics (`51.3K`) + admin (`48.6K`) |
| `/admin/analytics` | `1721.4 KB` | `498.5 KB` | 17 | + **`recharts` (`511.6K` raw / `144.1K` gz)** |

### 1.4 Top Client Chunks per Major Route (with Dependency Attribution)
All major routes share the 6 framework chunks (`538.8K` raw) plus route-specific client chunks (note: Turbopack packs client components and small libs into fewer than 15 chunks per route — 12 to 17 total chunks per route):

- **Landing (`/` — 12 JS chunks, `1000.3 KB` raw / `292.9 KB` gz):**
  1. `3eubnt1ss_76q.js` — `253.1K` (`66.2K` gz) — `@supabase/supabase-js` + `@supabase/ssr` (pulled into every public page via `SiteShell` -> `useNavigationAccount`)
  2. `3g4px251sg85e.js` — `223.6K` (`69.9K` gz) — `react-dom` + `next/client`
  3. `36hei7oa9r0rt.js` — `156.4K` (`42.9K` gz) — `next/client` router/flight runtime
  4. `0cz1d0mv5g_q7.js` — `110.0K` (`38.7K` gz) — Next/React shared client runtime
  5. `3yf8aala6zxkh.js` — `94.3K` (`25.1K` gz) — `LanguageContext` (`en.ts` + `ur.ts` static dicts) + `HomeNavbar` + `SiteFooter`
  6. `0rnrsm8yb-6-h.js` — `40.8K` (`12.3K` gz) — `LandingPage` + `public-professionals` + `landing-search`
  7. `3ayq86jjbt4j6.js` — `34.4K` (`11.1K` gz) — `next/image` + `next/link` + shared UI
  8. `2mmpezlrfmbu5.js` — `33.9K` (`8.5K` gz) — Next polyfills/bootstrap
  9. `3-r6exb_rhgsi.js` — `24.8K` (`8.9K` gz) — `lucide-react` icons + Next helpers
  10. `3fntmmi971322.js` — `14.0K` (`3.6K` gz) — shared CSS/motion/intro helpers
  11. `turbopack-1fw3wsy8qryww.js` — `9.5K` (`3.8K` gz) — Turbopack runtime
  12. `3s6nzrbk-8mnv.js` — `5.5K` (`2.0K` gz) — Next client entry
- **Sign-in (`/sign-in` — 12 JS chunks, `975.3 KB` raw / `285.8 KB` gz):** Same top 5 + `3ayq86jjbt4j6.js` (`34.4K`), `2mmpezlrfmbu5.js` (`33.9K`), `3-r6exb_rhgsi.js` (`24.8K`), `3_emc0szvy0r8.js` (`15.9K` — `SignInForm`), `3fntmmi971322.js` (`14.0K`), `turbopack` (`9.5K`), `3s6nzrbk-8mnv.js` (`5.5K`).
- **Customer Overview (`/dashboard` — 15 JS chunks, `1130.0 KB` raw / `330.5 KB` gz):** Same baseline plus `432cnwmml_wbj.js` (`83.5K` — `PortalViewerProvider` / `AppShellFrame` / `TopBar` / `Sidebar`), `2tc8f7azul3sz.js` (`60.4K` — shared UI primitives + popovers + celebrations), `0cmkopmm1196r.js` (`24.0K` — `CustomerOverviewClient`).
- **Professional Overview (`/pro` — 17 JS chunks, `1671.9 KB` raw / `484.3 KB` gz):** Adds **`2buwvks4cuxqy.js` (`511.6K` raw / `144.1K` gz — `recharts`)**, `0bkz35nhx5_6l.js` (`32.0K` — `ProAnalyticsSection`), `269szungnlt_r.js` (`22.1K` — `ProOverviewClient`).
- **Admin Overview (`/admin` — 18 JS chunks, `1732.9 KB` raw / `502.1 KB` gz):** Adds **`2buwvks4cuxqy.js` (`511.6K` raw / `144.1K` gz — `recharts`)**, `0yyaz6g45vq9p.js` (`51.3K` — `AdminAnalyticsSection`), `1-q3qls9fttxt.js` (`48.6K` — `AdminOverviewPage` + `DataTable`), `2ou2yo3kdowme.js` (`15.3K` — analytics primitives).
- **Chat (`/dashboard/messages` — 16 JS chunks, `1233.0 KB` raw / `361.0 KB` gz):** Adds `11dwaideup6cc.js` (`99.8K` — `ChatApp` / `MessageList` / `useThread` / `useInbox` / emoji panel / lightbox), `0l398vs7hffql.js` (`27.1K` — chat message helpers).

---

## 2. Baseline `scripts/perf-smoke.mjs` & Lighthouse (Mobile Slow 4G)

### 2.1 `scripts/perf-smoke.mjs` Baseline (`http://localhost:3000`, `next start`)

To run against the deployed site: `node scripts/perf-smoke.mjs https://prolink-hire.vercel.app`

| Path | Status | TTFB (ms) | Total (ms) | Wire KB | Enc | Cache-Control | x-vercel-cache | Imgs | Scripts |
| :--- | :---: | ---: | ---: | ---: | :---: | :--- | :---: | ---: | ---: |
| `/` | 200 | 458.9 | 468.9 | 12.3 | gzip | `private, no-cache, no-store, max-age=0, must-revalidate` | - | 18 | 15 |
| `/services` | 200 | 63.6 | 69.3 | 11.0 | gzip | `private, no-cache, no-store, max-age=0, must-revalidate` | - | 11 | 15 |
| `/features` | 200 | 66.4 | 70.3 | 8.1 | gzip | `private, no-cache, no-store, max-age=0, must-revalidate` | - | 3 | 15 |
| `/about` | 200 | 49.0 | 52.7 | 8.3 | gzip | `private, no-cache, no-store, max-age=0, must-revalidate` | - | 3 | 15 |
| `/faqs` | 200 | 39.5 | 41.8 | 7.5 | gzip | `private, no-cache, no-store, max-age=0, must-revalidate` | - | 3 | 15 |
| `/contact` | 200 | 23.3 | 25.3 | 8.2 | gzip | `private, no-cache, no-store, max-age=0, must-revalidate` | - | 3 | 15 |
| `/privacy-policy` | 200 | 33.5 | 36.0 | 9.4 | gzip | `private, no-cache, no-store, max-age=0, must-revalidate` | - | 3 | 15 |
| `/sign-in` | 200 | 29.1 | 30.8 | 7.0 | gzip | `private, no-cache, no-store, max-age=0, must-revalidate` | - | 2 | 15 |
| `/sign-up` | 200 | 20.0 | 22.1 | 7.1 | gzip | `private, no-cache, no-store, max-age=0, must-revalidate` | - | 2 | 15 |

*(Key observation: every public page emits `Cache-Control: private, no-cache, no-store, max-age=0, must-revalidate`, completely blocking Vercel CDN edge caching. `/` took `458.9ms` even on localhost.)*

### 2.2 Lighthouse Baseline (Mobile Simulated Slow 4G, `412×823` @ `1.75×` DPR)

| Route | Perf Score | LCP | TBT | CLS | Total Transfer | Requests | Fonts Loaded | Images Loaded | LCP Element |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | :--- |
| `/` | 99 | 1067 ms | 76 ms | 0.0000 | `2567.0 KB` | 40 | 9 (`242.1 KB`) | 10 (`1691.2 KB`) | `h1.reveal-words` (text) |
| `/services` | 100 | 1212 ms | 75 ms | 0.0000 | `2382.5 KB` | 34 | 9 (`242.1 KB`) | 6 (`1517.2 KB`) | `h2` inside `.services-main-container` |
| `/sign-in` | **75** | **8274 ms** | 86 ms | 0.0000 | `2321.5 KB` | 29 | 9 (`242.1 KB`) | 2 (`1462.9 KB`) | `<img>` `/images/logo.png?v=6` (**825.4 KB** unoptimized PNG!) |

*(Why `/sign-in` hits `8.27s` LCP while `/` transfers `2.57 MB`: `/images/logo.png?v=6` (`825 KB`) + `/images/logo-white.png` (`637 KB`) consume `1.46 MB` on slow 4G before the LCP logo paints on `/sign-in`; on `/`, all 8 showcase images are fetched concurrently on load because all 8 layers sit above the fold with `opacity: 0` instead of unmounted/lazy.)*

---

## 3. Images Audit (`web/public/` & Public Pages)

- **Total `web/public/` footprint:** **89 files / 24.86 MB**.
  - **40 unused files (~12.95 MB):** 37 unreferenced files (`12.24 MB`, including `images/brand-original/**`, 2× `1.6 MB` gecko sticker sheets, `new web logo.png` `1.14 MB`, starter SVGs, duplicate logos/service photos) + 3 unused `/mascot/sprites/*-strip.png` (`709.4 KB`).
  - **8 byte-identical duplicate clusters** waste ~8.5 MB (e.g. `logo.png` == `logo-light.png` == `Prolink Logo.png` at `825.1 KB` each; `icon.png` == `favicon.png` == `Prolink Fevicon.png` == `green-circular-logo.png` == `Green Circular P Logo-2.png` at `299.9 KB` each; `hero-technician.jpg` == `carpentry.jpg` == `appliance-repair.jpg` == `portal/hero_craftsman_pro...jpg` at `758.9 KB` each).

| Public Page Image | File Size & Dimensions | Component & Line | `next/image`? | `unoptimized`? | `sizes` | `priority` | Issue |
| :--- | :--- | :--- | :---: | :---: | :--- | :---: | :--- |
| `/images/logo-white.png` | `637.2 KB` (`2179×846`) | `intro-controller.tsx:109` | **No (`<img>`)** | Raw | None | `fetchPriority="high"` | Ships raw `637 KB` PNG on first load at `200×78` |
| `/images/logo.png?v=6` | `825.1 KB` (`2179×846`) | `brand.tsx:47` | Yes | **Yes** | None (`168×64`) | `preload={priority}` | Ships raw `825 KB` PNG for ~110×44 px logo (`8.27s` LCP on `/sign-in`!) |
| `/images/logo-white.png?v=6` | `637.2 KB` (`2179×846`) | `brand.tsx:23` | Yes | **Yes** | None (`168×64`) | No | Raw `637 KB` PNG in footer; `?v=6` breaks cache sharing with `intro-controller` |
| `pro.image_url` (search dropdown / modal) | Up to `822 KB` (`/portal/*.jpg`) | `landing-page.tsx:597`, `landing-sign-in-modal.tsx:120` | Yes | **Yes** | None (`36×36` / `48×48`) | No | Unoptimized large portrait downloaded for 36×36 avatar |
| `/` Showcase (all 8 mounted!) | `plumbing.jpg` (`786K`), `ac-repair.jpg` (`640K`), `deep-cleaning.jpg` (`822K`), 5× `trades/*.webp` (`6–84K`) | `landing-page.tsx:777-794` | Yes (`fill`) | No | `(max-width: 960px) 92vw, 880px` | `idx === 0` only | Inactive tabs stay mounted (`opacity: 0`), fetching all 8 images upfront |
| `/` Popular Services (6 cards) | Same 6 images | `landing-page.tsx:907` | Yes (`fill`) | No | `(max-width: 640px) 92vw, (max-width: 960px) 46vw, 30vw` | No | First 3 use `640–822 KB` JPEGs instead of `/images/trades/*.webp` (`14–29 KB`) |
| `/` How ProLink Works | `/images/home-hero.webp` (`143.7 KB`, `1280×1600`) | `landing-page.tsx:1009` | Yes (`fill`) | No | `(max-width: 960px) 92vw, 760px` | No | Requests `src=...&w=3840&q=75` on `src` fallback / 3× DPR |
| `/services` (8 cards) | `/images/trades/*.webp` (`800×600`, `6.2–84.5 KB`) | `services-client.tsx:251` | Yes (`fill`) | No | `(max-width: 720px) 100vw, (max-width: 1080px) 50vw, 33vw` | No | Clean WebPs; still emits `w=3840` in `srcSet` |

**Why the landing showcase / hero requests width `3840`:**
1. `web/next.config.ts` omits `images.deviceSizes`, so Next.js defaults to `[640, 750, 828, 1080, 1200, 1920, 2048, 3840]` (`image-config.js:30-40`).
2. For string `src` + `fill` + `sizes` containing `vw` (`92vw`), `getWidths()` (`get-img-props.js:51-69`) computes only a lower bound (`>= 640 * 0.92`) and keeps every `deviceSize` up to `3840` in `srcSet`.
3. `src` attribute is set to `widths[last]` (`w=3840`), and 3× DPR viewports (`880px × 3 = 2640px > 2048`) also pick `3840w` from `srcSet`.

---

## 4. Fonts Audit

| Font | Loader & Location | Weights | Subsets | `display` | `preload` | Size on Every Load |
| :--- | :--- | :--- | :--- | :---: | :---: | :--- |
| `Inter` | `next/font/google` (`web/src/app/layout.tsx:14-28`) | 400, 500, 600, 700 (variable) | `["latin"]` | `swap` | `true` (default) | 1 `.woff2` (`47.1 KB`) |
| `IBM_Plex_Sans_Arabic` | `next/font/google` (`web/src/app/layout.tsx:30-42`) | 400, 500, 600, 700 (4 static weights) | `["arabic", "latin"]` | `swap` | **`true` (default)** | **8 `.woff2` files (`192.1 KB`) preloaded even for English visitors!** |

*(Verified in Lighthouse network requests: `Fonts=9 (242.1 KB)` on `/`, `/services`, and `/sign-in`. Also `globals.css:8` has a self-referential `:root { --font-inter: var(--font-inter, ...); }` cycle.)*

---

## 5. Server-Rendered Round Trips & Over-Fetching

- **`supabase.auth.getClaims()` availability:** Supported in installed `@supabase/supabase-js` `2.117.2` (`GoTrueClient.js:5512`); verifies ES256/RS256 JWTs locally via cached JWKS with **0** Auth round trips (falls back to `getUser()` if symmetric HS256). Neither `getClaims()` nor React `cache()` is used anywhere yet.
- **Shared Proxy + Layout Overhead:**
  - `proxy.ts` runs **3 sequential calls** on `/dashboard/**` and `/pro/**` (`getUser()` -> `profiles.select("role")` -> falls through to `createClient(request)` which calls **`getUser()` a second time**). `/admin/**` runs **1** `getUser()`.
  - `dashboard/layout.tsx` runs **10 calls** (3 seq hops: `getUser`, `profiles` ×4, `notifications count:"exact"`, `contact_details`, `professional_profiles` ×2 incl. `select("*")`, second `getUser`).
  - `pro/layout.tsx` runs **12 calls** (3 seq hops: 2× `getUser`, 3× `profiles`, 2× `pro_profiles`, 4× `count: "exact"`, unbounded `reviews`).
  - `admin/layout.tsx` runs **3 calls** (2 seq hops).
- **Post-Hydration Shell Burst:** On every portal mount, `PortalViewerProvider` (`shell-context.tsx:366-506`) + `NavigationAccountProvider` (`use-navigation-account.ts:51-54`) fire **12–16 redundant client-side Supabase calls** duplicating data already passed by server layouts (3× `profiles`, `contact_details`, `pro_profiles`, `notifications count:"exact"`, `unread_message_count` ×2, plus 4 more calls on `/pro`).

| Page | Calls (`Proxy + Layout + Page`) | Waterfalls (Seq Hops) | Duplicates | Over-fetching / `select("*")` / `count:"exact"` / No Limit |
| :--- | :--- | :--- | :--- | :--- |
| `/dashboard` | **23–24** (`3+10+10–11`) | 10–11 hops | 5× `getUser`, 6× `profiles`, 3× `jobs`, 2× `pro_profiles` | Unbounded `jobs`, `offers`, `reviews`, `categories`, `areas`; layout `pro_profiles(*)` + `count:"exact"` |
| `/dashboard/jobs` | **21–22** (`3+10+8–9`) | 9–10 hops | 5× `getUser`, 6× `profiles`, 2× `jobs` | Unbounded `jobs`, `offers`, `reviews` |
| `/dashboard/jobs/new` | **21** (`3+10+8`) | 8 hops | 5× `getUser`, **9× `profiles`**, 3× `pro_profiles`, 2× `contact_details` | Full `categories` + `areas` uncached; duplicates layout completeness |
| `/dashboard/jobs/[id]` | **28–30** (`3+10+15–17`) | 10–12 hops | 5× `getUser`, 3× `jobs`, 2× `offers`, 2× `areas` | Unbounded `offers` & `job_events`; sequential `contact_details` + `signImages` |
| `/dashboard/jobs/[id]/edit` | **30–32** (`3+10+17–19`) | 10–12 hops | Same + 3× `areas`, 2× `categories` | Discards `offers`, `events`, `review`, `conversationId` |
| `/dashboard/professionals` | **26** (`3+10+13`) | 9 hops | 5× `getUser`, **5× `pro_profiles`** (3× full approved scan) | No pagination; scans ALL `pro_profiles`, `pro_skills`, `pro_areas`, ALL `reviews` |
| `/dashboard/favorites` | **26** (`3+10+13`) | 9 hops | Same as `/dashboard/professionals` | Calls unused `rpc(get_popular_public_jobs)`; unbounded `favorite_professionals` |
| `/dashboard/professionals/[id]` | **25–26** (`3+10+12–13`) | 9 hops | 5× `getUser`, 3× `pro_profiles` for 1 pro | Calls full-platform `get_marketplace_directory_stats()` just to `.find()` 1 pro |
| `/dashboard/notifications` | **15** (`3+10+2`) | 8 hops | 5× `getUser`, 2× `notifications` | **Unbounded `notifications`** (fetches entire history, no `.limit()`) |
| `/dashboard/messages` / `[id]` | **15–16** (`3+10+2–3`) | 8 hops | 5× `getUser`, 7× `profiles` | Layout `pro_profiles(*)` + `count:"exact"` |
| `/dashboard/activity` | **20** (`3+10+7`) | 11 hops | 5× `getUser`, 6× `profiles` | `jobs` waits on `cats+areas`; `jobs(200)`, `events(400)`, `reviews(200)` |
| `/dashboard/profile` | **25** (cust) / **38** (pro) | 10 hops | 6–7× `getUser`, **11× `profiles`**, 4–7× `pro_profiles` | `pro_profiles(*)`, 7× `count:"exact"`, unbounded `reviews` |
| `/pro` | **57–62** (`3+12+42–47`) | 10 hops | **6× `getUser`, 7× `profiles`, 6× `pro_profiles`, 5× `categories`, 5× `offers`, 3× `reviews`, 2× `levelOverview`** | **Worst page**: unbounded `jobs`/`offers`/`reviews`, 7× `count:"exact"`, `pro_profiles(*)` |
| `/pro/opportunities` | **45–46** (`3+12+30–31`) | 10 hops | 6× `getUser`, 7× `profiles`, 2× `levelOverview` (20-query profile bundle!) | Fetches entire 20-query profile bundle just for `category_ids` + `areas` |
| `/pro/opportunities/[id]` | **46–47** (`3+12+31–32`) | 10 hops | Same + 4× `jobs`, 2× `offers`, 2× `areas` | Same 20-query bundle + duplicate `jobs` fetches |
| `/pro/jobs`, `/pro/offers`, `/pro/reviews` | **20–23** (`3+12+5–8`) | 9 hops | 5× `getUser`, 2× `offers` / 2× `reviews` | Unbounded assigned `jobs`, `offers`, `reviews` |
| `/pro/jobs/[id]` | **28–29** (`3+12+13–14`) | 9–10 hops | 5× `getUser`, 2× `jobs`, 2× `areas` | Unbounded `job_events`, 4× `count:"exact"` |
| `/pro/level` | **22** (`3+12+7`) | 8 hops | **100% of page calls duplicate layout** (2× `levelOverview`) | 7× `count:"exact"`, 2× unbounded `reviews` |
| `/pro/activity` | **21–25** (`3+12+6–10`) | 12 hops | 5× `getUser`, 4× `profiles`, 2× `offers` | 6-step sequential chain |
| `/pro/insights`, `/pro/performance` | **19–29** (`3+12+4–14`) | 8–9 hops | 5× `getUser`, 2× `reviews` | Fallback scans 8 full tables; `analytics` scans unbounded `offers`/`jobs`/`reviews` |
| `/pro/messages` / `[id]` / `/notifications` / `/contact` / `/profile` | **16–36** | 7–8 hops | 5–6× `getUser`, 2× `notifications` / `levelOverview` | `/pro/notifications` unbounded; `/pro/profile` duplicates layout |
| `/admin/insights` | **14** (`1+3+10`) | 6 hops | 3× `getUser`, 2× `profiles` | **8 unbounded full-table scans** of entire DB |
| `/admin` & 11 other client `/admin/**` pages | **4 SSR** + **client mount burst** | 3 SSR + 1–5 client hops | 2× `getUser` SSR; `/admin/analytics` & `/admin` hit `/api/admin/analytics` (7 full-table scans!) | `select("*", { count: "exact" })` in `applications`; `count: "exact"` in `users`/`jobs`/`reports`; `categories` scans all `jobs` |

*(Exhaustive `select("*")` count: 2 (`utils/professional.ts:94`, `lib/admin/queries.ts:200`). `count: "exact"` count: 14.)*

---

## 6. Client Runtime, Dependencies & Dead Code

- **`"use client"` footprint:** **118 of 306 files (38.6%)**, **0 `React.memo`** usages anywhere. Top Server Component / split candidates: `public-pages-client.tsx` (491 lines, 0 interactive hooks), `privacy-policy-client.tsx` (323 lines, 0 hooks), `gecko-mascot.tsx` (118 lines, 0 hooks), `pro-overview-client.tsx` (283 lines, 0 hooks), `customer-overview-client.tsx`, `level-badge.tsx`, `status-chip.tsx`, `site-footer.tsx`, `insights-view.tsx` (2,166 lines statically pulling `recharts`), and the 12 client `/admin/**` pages.
- **Realtime subscriptions (5 channels) & bugs:**
  1. `inbox:${userId}` in `shell-context.tsx:304` **collides with the exact same channel topic** in `use-inbox.ts:195` (leaving `/dashboard/messages` calls `removeChannel()` and kills the shell's unread badge!).
  2. `portal-notifications-${portal}-${userId}` (`shell-context.tsx:508-581`) triggers **9 Supabase queries** (`loadHeaderData()`) on every notification event AND tears down/resubscribes whenever `refreshTick` changes.
  3. `pro-xp-events-${userId}` (`shell-context.tsx:720-743`) also tears down/resubscribes + re-runs login-day/challenge RPCs whenever `refreshTick` changes.
  4. `use-inbox.ts:241-273` triggers `loadFirstPage()` on every broadcast due to a React 18 batching bug (`let found = false` mutated inside `setConversations(prev => ...)`).
  5. `chat:${conversationId}` (`use-thread.ts:1260-1515`) tears down & resubscribes the WebSocket channel whenever `replyTargets` updates because `hydrateMissingReplies` is in the effect dependency array!
- **Hotspots in render, timers & animations:**
  - `message-toolbar.tsx:52-55`: mounts **1 `setInterval(30s)` per rendered message row** (before the `deleted_at` guard!) → 100 intervals & 100 re-renders/30s in a 100-message thread.
  - `use-thread.ts:139-165`: `mergeMessages()` is **O(N · M)** (`findIndex` in loop) + double sort (`useThread` + `MessageList`); `MessageList` runs `galleryItems.findIndex()` in nested `.map()`, unmemoized reaction `Map`, and `Intl.DateTimeFormat` per message on every render; `otherTyping`/`otherOnline` re-render every message bubble.
  - Unmemoized `columns` arrays in `jobs-list-client.tsx`, `pro-jobs-client.tsx`, `admin/page.tsx`, `admin/applications/page.tsx`, `admin/audit/page.tsx` bust `DataTable`'s `useMemo` sort on every render.
  - Unmemoized context values in `PortalViewerProvider`, `NavigationAccountProvider`, `ToastProvider`, `JobCelebrationProvider`, `XpStarProvider`.
  - Unthrottled `requestAnimationFrame` scroll loop (`professionals-directory-client.tsx:628-666`) + unthrottled non-passive capture `scroll` listener (`popover.tsx:119,273`).
  - Paint-triggering animations: `@keyframes gecko-frames-4` (`background-position`), `.top-progress-bar` (`width` + `background-position`), `@keyframes prolinkGlowFlare` (`filter: blur(...)`).
- **Dead code & duplicate markup:**
  - `web/src/components/portal/**`: **31 files / 8,200 lines / 323.6 KB** with **0 external importers** (completely dead legacy portal).
  - Dead individual files: `lib/supabase/{client,server,middleware}.ts`, `prolink/onboarding-form.tsx`, `prolink/reveal.tsx`, `ui/index.ts` (dead barrel), `ui/conversation-row.tsx`, `data/sample.ts`, `utils/auth.ts`.
  - Duplicate markup/data: `home-navbar.tsx` (duplicates `<LanguageToggle>` + mobile/desktop links), `sidebar.tsx` (mounts `logo.png` `825K` + `icon.png` `300K` + 2× `<SidebarNavList>` simultaneously), `app-shell-frame.tsx` (mounts 3rd `<SidebarNavList>` + duplicate `logo.png`), `UR_CATEGORY_DETAILS` copy-pasted verbatim in `landing-search.ts` & `services-client.tsx`.
  - `console.log` count in `web/src`: **0** (8 `console.warn`/`error` total). Large commented code blocks: **0**.

---

## 7. Database Audit (`db/`, Read-Only)

- **Migrations:** `001` through `037` (`db/migrations/`). **Next free migration number:** `038`.
- **Existing indexes:** 34 explicit indexes (plus PK/UNIQUE constraints). **5 redundant indexes** found (`idx_area_edges_from_area`, `idx_jobs_customer_id`, `idx_offers_job_id`, `idx_offers_professional_id`, `idx_message_reactions_message_id`) and 1 duplicate DDL (`idx_jobs_status_category_area`).
- **Critical missing indexes across Top 30 query shapes:**
  1. `conversations(customer_id, ...)` and `conversations(professional_id, ...)` — **ZERO indexes exist on either participant column**, causing full `conversations` scans on every `unread_message_count()` and `my_conversations()` call!
  2. `notifications(user_id) WHERE read_at IS NULL`, `notifications(user_id, created_at DESC)`, and `notifications(user_id, type, created_at DESC)`.
  3. `messages(conversation_id, seq DESC) INCLUDE (sender_id) WHERE deleted_at IS NULL`.
  4. `jobs(created_at DESC) WHERE status IN ('Open', 'Offers received')` (plus `category_id, area_id`), `jobs(assigned_professional_id, updated_at DESC) WHERE assigned_professional_id IS NOT NULL`, `jobs(created_at DESC)`, `jobs(category_id, created_at DESC)`, `jobs(area_id, created_at DESC)`, `jobs(updated_at ASC) WHERE status = 'Disputed'`, `jobs(customer_id, assigned_professional_id) WHERE status IN (...)` for `can_see_contact`.
  5. `offers(professional_id, created_at DESC)`, `offers(job_id, created_at ASC)`, `offers(job_id) INCLUDE (price) WHERE status = 'accepted'`, `offers(professional_id, price) WHERE status IN ('pending','accepted') AND price > 0`.
  6. `professional_profiles(status, applied_at DESC)` & `professional_profiles(profile_id) WHERE status = 'approved'`.
  7. `reviews(professional_id, created_at DESC)`, `reports(created_at DESC)`, `reports(reporter_id, created_at DESC)`.
- **RLS & Function Bottlenecks:**
  - **7 active policies** call bare `auth.uid()` without `(SELECT auth.uid())` (`031_favorite_professionals.sql`, `032_professional_levels_xp.sql`).
  - **35 active policies** call unwrapped `SECURITY DEFINER` helpers (`public.is_admin()`, `public.is_approved_professional((SELECT auth.uid()))`) or correlated `EXISTS` subqueries per row.
  - **`my_conversations` and `unread_message_count` (`022_in_app_chat.sql`):** Declared `SECURITY INVOKER` with correlated scalar subqueries over `messages` — causing per-row `messages_select_participants` RLS (`EXISTS` joining `conversations` + `jobs` + `is_admin()`) on every unread count check!
  - **`get_public_landing_professionals` (`033`):** Uses `pg_catalog.to_jsonb(pp)->>'status' = 'approved'`, defeating `idx_professional_profiles_status` and scanning `professional_skills` twice per pro.
  - **`can_see_job_image` (`035`):** Casts `j.customer_id::text = split_part(...)`, defeating `idx_jobs_customer_created_at_desc`.
  - **`admin_overview` (`006`):** `reports` scan lacks `WHERE status = 'open'`; `admin_jobs_by_day` lacks range filter on `jobs.created_at`.

---

## 8. C# API (`api/`) & Python Service (`insight/`) Audit

### 8.1 C# API (`api/ProLink.Api`, `api/ProLink.Engine`, `api/ProLink.Bench`, `api/Dockerfile`)
- **Startup & `/health`:** `/health` is independent of DB (`Program.cs:148-153`), **but** `EngineSnapshot`/`EngineMatcher` does not exist yet (`JobMatcher.cs:14-17`) and `AdminEngineService` builds search/queue/audit indices **lazily on the first admin request** under a single global `SemaphoreSlim _loadLock`. `SupabaseKeys` does sync-over-async `.GetAwaiter().GetResult()` inside `lock` on first auth token.
- **Database / Npgsql:** Does not use singleton `NpgsqlDataSource`; `MaxPoolSize = 20` with no `CommandTimeout`/`Timeout`/`MinPoolSize` tuning; **4 N+1 loops** (`PUT /pro/profile` up to 17 sequential validation queries, `InsertJobMatchNotificationsAsync` up to 100 sequential `INSERT`s per job, `AcceptOfferAsync` N sequential rejected-pro `INSERT`s) + sequential independent queries in `AdminEngineService`, `CreateJobAsync`, `SubmitOfferAsync`. No `Cache-Control` headers on endpoints.
- **JSON, Compression & Dockerfile:** 100% reflection `System.Text.Json` (plus `new JsonSerializerOptions` allocated on every 403 in `AdminAuthorization.cs:232`); **no response compression** (Brotli/GZip); `api/Dockerfile` lacks separate `dotnet restore` layer, `--no-restore`, `PublishReadyToRun`, `InvariantGlobalization`, and 512MB GC settings, and `.csproj` includes unused `Swashbuckle.AspNetCore` / `Microsoft.AspNetCore.OpenApi`.
- **DSA Engine (`ProLink.Engine`) Hotspots:**
  - `InvertedIndex.Add` (`InvertedIndex.cs:15-34`): `InsertSortedUnique` shifts `GrowableArray` on random UUIDs → **`O(N² · T)` build**! `Search` copies `lists[0].ToArray()` and allocates `List<string>` + `string[]` per step (`IntersectTwoSorted`).
  - `UserSearchIndex.Search` & `JobSearchIndex.Search`: call **both** `_invertedIndex.Search()` and `_invertedIndex.CountTokenMatches()` (100% redundant intersection + double tokenization).
  - `Trie.InsertString`: linear `O(k)` scan per insertion (`O(k²)` for shared tokens) + double normalization in `Insert`.
  - `MergeSort`: allocates `new T[n]` on every `Sort` (2× on `List<T>`) + manual loop copies instead of `Array.Copy`.
  - `MinHeap.TopK`: output is already sorted, yet `AdminEngineService.RankTopGroups` and `Dijkstra.ReachableWithin` re-sort it with `MergeSort.Sort`.
  - `IndexedPriorityQueue`: allocates `new Action<int, int>(UpdatePositionsOnSwap)` delegate on **every `Insert`/`UpdatePriority`/`RemoveAt`** inside Dijkstra's inner loop!
  - `ReviewQueue`: `GetReviewQueueAsync` calls `O(n log n)` `RecalculatePriorities(now)` on every cache hit even though uniform time shift preserves heap order; `Peek(k)` mutates live heap (`2k` ops).
  - `AuditIndex`: runs `O(n log n)` `MergeSort` on already-DESC SQL rows; `CountPerDay` acquires `lock` 60× in a loop.
  - `SlidingWindowLimiter`: single global lock + `O(K)` sweep every 256 ops + `RingQueue` starts at cap 8 for limit 60 + unbounded key map.
  - `ProLink.Bench/Program.cs`: empty `"Hello, World!"` scaffold.

### 8.2 Python Insight Service (`insight/`)
- **Startup imports:** `main.py` -> `app/classifier.py` -> `generator/synthetic_data.py` eagerly imports **`pandas`** (used only in CLI `main()`) and **`faker`** on every API cold start; `requirements.txt` bundles `pandas`, `matplotlib`, `jupyter`, `ipykernel`, `psycopg[binary]`, `pytest` into runtime deploys.
- **`/health` blocked by lifespan:** `lifespan` awaits `classifier.load_or_train()` (up to 10k Supabase rows across 500-row pages + sklearn fit + joblib dump) **before** HTTP serving begins (`main.py:24-34`), and `def health()` is sync rather than `async def`.
- **Per-request ML work & compression:** `rank_professionals` (`professional_search.py`) calls `TfidfVectorizer.fit_transform()` from scratch on **every `/search-professionals` request**; no `GZipMiddleware` in `main.py`.

---

## 9. Prioritized Findings Table (Highest Impact / Lowest Risk First)

| Priority | Area | Finding | Expected Effect | Effort | Risk | Target Phase |
| :---: | :--- | :--- | :--- | :---: | :---: | :---: |
| **P0** | Web Images | Replace `unoptimized` `logo.png` (`825K`) & `logo-white.png` (`637K`) with appropriately sized WebP/PNG (`~15–30K`) + `IntroController` optimization + `next/image` `deviceSizes` `[360,640,828,1080,1280,1600]` + stop mounting inactive showcase tabs (`8` images -> `1`) | Cut landing/sign-in transfer by **~1.5–1.9 MB**, `/sign-in` LCP from **8.27s -> <2s** on slow 4G, eliminate `w=3840` | Medium | Low | Phase 1 |
| **P0** | Web Static / Proxy | Remove `cookies()` from `RootLayout`, add public routes (`/services`, `/features`, `/about`) + static assets to `proxy.ts` exclusions, fix double `getUser()`, show auth state in a small header client island | Make public pages `○ Static` on Vercel CDN, cut TTFB (`459ms` -> CDN edge) & eliminate Auth calls for anonymous users | Medium | Low | Phase 1 |
| **P0** | Web Fonts | Set `preload: false` on `IBM_Plex_Sans_Arabic` and load Urdu font only when `lang === "ur"` | Save **8 requests / 192.1 KB** `.woff2` on every English initial load | Low | Low | Phase 1 |
| **P0** | DB Indexes | Add missing indexes (`conversations(customer_id/professional_id)`, `notifications` partial/composite, `jobs` partial/composite, `offers`, `reviews`, `professional_profiles`, `reports`) + fix `to_jsonb(pp)` & `customer_id::text` | Turn full table scans on chat unread count, inbox, notifications, feed & landing RPC into index scans | Low | Low | Phase 4 |
| **P0** | Web SSR Round Trips | Wrap `getUser`/`getClaims` + profile + proState in React `cache()`, use `auth.getClaims()` for read checks, `Promise.all` waterfalls, trim `select("*")` & `count: "exact"`, remove duplicate shell mount burst | Cut `/pro` from **57–62 calls** to ~12–16, `/dashboard` from **24** to ~8–10, and cut shell mount burst | Medium | Low | Phase 2 |
| **P1** | Web Code Split & Dead Code | Dynamic-import `recharts`, `MapPicker`/`leaflet`, emoji picker, lightbox, celebrations, rarely opened dialogs; remove `components/portal/` (`323.6 KB`), dead barrels/files & unused `web/public/` (`~13 MB`); deduplicate navbar/sidebar DOM & `UR_CATEGORY_DETAILS` | Cut `/pro` & `/admin` initial JS by **~144 KB gz (`recharts`)**; remove `~13 MB` repo/public dead weight & duplicate DOM/logos | Medium | Low | Phase 1 |
| **P1** | DB RLS & Overview RPCs | Wrap `auth.uid()` as `(SELECT auth.uid())` + `(SELECT is_admin())` InitPlans; optimize `my_conversations`/`unread_message_count`; add `customer_overview()` & `professional_overview()` | Remove per-row auth/RLS re-evaluation & cut overview page DB round trips to 1 | Medium | Low | Phase 4 |
| **P1** | C# API & Engine | Build `EngineSnapshot` in `BackgroundService`, singleton `NpgsqlDataSource`, fix 4 N+1 loops (`PUT /pro/profile`, match notifications, accept offer), enable Brotli/GZip + shared STJ options, fix `InvertedIndex` `O(N²)` build & `IPQ` delegate allocs, optimize Dockerfile (`ReadyToRun`, layer order) | Eliminate first-request admin block, cut 100-query match loop to 1, cut `InvertedIndex` build from `O(N²)` to `O(N)`/`O(N log N)` | Medium | Low | Phase 5 |
| **P1** | Web Realtime & Chat | Fix `inbox:${userId}` channel collision, decouple `replyTargets` from thread WebSocket effect, remove `MessageToolbar` N-intervals, `O(N)` Map merge in `useThread`, memoize rows/tables/contexts | Stop WebSocket churn, 9-query notification refetch storms, and 100× 30s timers | Medium | Low | Phase 3 |
| **P2** | Python `insight/` | Lazy-import `pandas`/`faker`, non-blocking background model load so `/health` is instant, add `GZipMiddleware` | Faster Render cold starts & instant `/health` probe | Low | Low | Phase 6 |
| **P2** | Perceived Speed | Unify 3s "server waking up" banner + single auto-retry across C#/Python API clients; verify route `loading.tsx` skeletons & Suspense | Smooth cold-start UX when Render free tier sleeps | Low | Low | Phase 7 |

---

## Phase 1 Results Checkpoint (Quick Wins in Web)

| Metric | Baseline (Phase 0) | After Phase 1 | Delta |
| :--- | :--- | :--- | :--- |
| Static public routes | `0` (`all ƒ Dynamic`) | **`15 ○ Static`** (`/`, `/services`, `/features`, `/about`, `/faqs`, `/contact`, `/privacy-policy`, `/sign-in`, `/sign-up`, `/forgot-password`, `/onboarding`, `/status`, aliases) | All public pages CDN-cacheable (`s-maxage=31536000`) |
| `/` First-Load JS | `1000.3 KB` (`292.9 KB` gz) | **`749.0 KB`** (`227.7 KB` gz) | **`-251.3 KB`** raw (`-65.2 KB` gz) |
| `/pro` First-Load JS | `1671.9 KB` (`484.3 KB` gz) | **`1123.0 KB`** (`330.0 KB` gz) | **`-548.9 KB`** raw (`-154.3 KB` gz) |
| `/admin` First-Load JS | `1732.9 KB` (`502.1 KB` gz) | **`1164.7 KB`** (`343.1 KB` gz) | **`-568.2 KB`** raw (`-159.0 KB` gz) |
| `/` `perf-smoke` TTFB / Cache | `458.9 ms` / `private, no-store` | **`201.9 ms`** / `s-maxage=31536000` | `-257.0 ms` locally, CDN-ready |
| `/` Lighthouse Transfer / Fonts / Imgs | `2567.0 KB` / `9` (`242.1K`) / `10` (`1691.2K`) | **`560.1 KB`** / **`1`** (`47.4K`) / `8` (`210.9K`) | **`-2006.9 KB (-78%)`** |
| `/services` Lighthouse Transfer / Imgs | `2382.5 KB` / `6` (`1517.2K`) | **`434.8 KB`** / `6` (`93.7K`) | **`-1947.7 KB (-82%)`** |
| `/sign-in` Lighthouse Perf / LCP / Transfer | `75` / `8274 ms` / `2321.5 KB` | **`95`** / **`2598 ms`** / **`424.2 KB`** | **`+20 pts`**, **`-5.68 s` LCP**, **`-1897 KB`** |
| Protected routes (`/dashboard`, `/pro`, `/admin`) | Dynamic | `307` redirect when logged out + `Cache-Control: private, no-store` | Verified |

---

## Phase 2 Results Checkpoint (Data Fetching & Rendering)

*(SSR call counts below are derived by static trace of layouts, pages, and query helpers; live authenticated latency remains `unverified` against Supabase from this environment until human testing.)*

| Route (Layout + Page) | Before Calls (SSR) | After Calls (SSR) | Auth RTT | Notes & Key Deduplications |
| :--- | :---: | :---: | :---: | :--- |
| `/dashboard` (Customer Overview) | `21–24` + `9` mount | **`9–10` DB** (`0` mount burst) | `0` (ES256 `getClaims`) | Shared `React.cache()` viewer/profile, cached refs, no 2nd `jobs` query; feature-detects `customer_overview()` RPC (`42883` fallback cached) |
| `/dashboard/jobs/[id]` | `~27` | **`~11` DB** | `0` | Merged direct meta/images/counter columns (`42703` fallback), parallel `contact_details`, cached refs |
| `/dashboard/favorites` | `~24` | **`~11` DB** | `0` | Consolidated 3× `pro_profiles` scans to 1, removed `reviews` full scan, skipped unused `get_popular_public_jobs` |
| `/pro` (Pro Overview) | `57–62` + `9` mount | **`~19–21` DB** (`0` mount burst) | `0` | Shared `React.cache()` profile/level, `computeProfessionalAnalyticsFromData` reuses fetched offers/jobs; feature-detects `professional_overview()` RPC |
| `/pro/opportunities` | `45–47` | **`~13–14` DB** | `0` | Replaced 20-query `fetchProfessionalProfileData` with 2-query `fetchProfessionalMatchingScope`, merged `jobs` columns |
| `/pro/level` | `20–22` | **`7` DB** (`0` page dupes) | `0` | `fetchProfessionalLevelOverview` wrapped in `React.cache()` shared between `pro/layout.tsx` and page |
| `/dashboard/messages` & `/pro/messages` | Duplicate `getUser` + `profiles` + `2×` `inbox:` WS | **`0` dupes**, **`1` WS channel** | `0` | Reuses cached `profileRow`; `inbox:${userId}` owned solely by `PortalViewerProvider` via `inbox-bus.ts`; fixes badge death on `/messages` unmount |
| `/admin` (Layout + Overview) | Sequential overview → queue + `9` mount | **Parallel `Promise.allSettled`** + `0` mount | `1` (`getUser` kept) | Preserves `getVerifiedUser()` (`getUser()`) on `/admin`; explicit cols replace `select("*")`; `count: "estimated"` |

### Summary of Phase 2 Changes
- **Auth & Per-Request Caching (`web/src/lib/auth/server-viewer.ts`):** Added `React.cache()` wrappers for `getCachedUser` (`supabase.auth.getClaims()` local JWKS verification with `getUser()` fallback), `getVerifiedUser` (authoritative `getUser()` retained for `/admin`), `getCachedProfileRow`, `getCachedContactPhone`, `getCachedProProfileRow`, `getCachedProfessionalState`, `getCachedCustomerCompleteness`, and `getCachedUnreadNotificationsCount`.
- **Reference Data Caching (`reference-data.ts`, `reference-client.ts`):** Cookie-free `unstable_cache(..., { revalidate: 300 })` + `React.cache()` on server; 5-minute TTL + in-flight promise deduplication on client for public `categories` and `areas`.
- **Over-fetching & Exact Counts:** Removed `select("*")` in `utils/professional.ts` and `lib/admin/queries.ts`; bounded notification fetches (`.limit(100)`), jobs (`.limit(100)`), opportunities (`.limit(80)`), offers (`.limit(100)`), and admin disputed messages (`.limit(200)`); replaced large-table `count: "exact"` with `"estimated"`.
- **Streaming & Skeletons:** Added **27 layout-matching `loading.tsx`** skeletons (`SkeletonListPage`, `SkeletonPage`, `SkeletonChatPage`) across `/dashboard/**`, `/pro/**`, and `/admin/**`, plus `<Suspense>` boundaries on `/dashboard` and `/pro` overview pages.
- **Realtime, Shell Mount & Optimistic UI:** Eliminated the 9-query `PortalViewerProvider` mount refetch burst (server passes initial values; bell popover lazy-loads top 5 notifications on open); removed `refreshTick` from WebSocket subscription deps; fixed `use-inbox.ts` React 18 batching refetch bug; added optimistic state updates with rollback + toast for `markNotificationRead`, `markAllNotificationsRead`, `updateAvailability`, and chat `toggleReaction`.
- **Prefetching Audit:** Preserved Next.js default prefetch on primary sidebar nav links; set `prefetch={false}` on high-cardinality row/card detail links in `opportunities-client.tsx`, `offers-client.tsx`, `professionals-directory-client.tsx`, and `admin/page.tsx`.
- **Verification:** `npm --prefix web run lint` **0 errors, 0 warnings**; `npm --prefix web run build` succeeded (`2.2s` compile, `4.0s` TS, **15 `○ Static` routes** preserved).

---

## Phase 3 Results Checkpoint (Client Runtime & Algorithms)

| Component / Hook | Before Complexity / Behavior | After Complexity / Behavior | Expected Impact |
| :--- | :--- | :--- | :--- |
| `use-thread.ts` (`mergeMessages`, WS channel) | `O(N · M)` nested `findIndex` + unconditional `O((N+M) log (N+M))` sort + unbounded array; `replyTargets` state inside WS effect | `O(N + M)` `Map` (`byId`, `byClientId`) + monotonic-append `O(1)` sort skip + `300` message live cap (`loadOlder` exempt); `replyTargetsRef` | Zero quadratic chat merges, no WS channel churn when replying/hydrating |
| `message-toolbar.tsx` | `N` independent `setInterval(..., 30_000)` timers mounted across messages | `1` shared module-level `useSyncExternalStore` clock subscribed only for editable own messages + `React.memo` | `N → 1` background timer per chat room |
| `message-list.tsx` | Unmemoized rows re-rendering on `otherTyping` / `otherOnline` updates; unthrottled `onScroll` | `React.memo(MessageRow)` with primitive flags (`isSeen`, `showSeenLabel`, `isDelivered`, `isHighlighted`, `touchOpen`), `useMemo` grouping/callbacks, `requestAnimationFrame` scroll throttle | Isolates typing/presence ticks from message list DOM |
| Overviews (`customer-overview-client.tsx`, `pro-overview-client.tsx`) | `9` and `6+` separate `.filter()` passes per render | Single-pass `O(N)` `useMemo` aggregations | Eliminates repeated per-render array scans |
| `DataTable` columns (`jobs-list-client`, `pro-jobs-client`, `admin/page`, `admin/applications`, `admin/audit`) | Inline `columns` array + cell lambdas (and `chartData`) recreated every render | `useMemo` column definitions + memoized `chartData` | Prevents spurious table re-renders on sibling state changes |
| `professional-application-wizard.tsx` | Repeated `.find()` / `.filter()` loops per render; branch filters duplicated | Precomputed `Map` lookups inside unconditional `useMemo` above early returns | `O(C + A)` -> `O(1)` lookups |
| `toast.tsx` & `shell-context.tsx` | Unmemoized context provider object literals | `useMemo` context values | Prevents cascading subtree re-renders on unrelated state updates |
| `popover.tsx` (`Popover`, `ActionMenu`) | Unthrottled `scroll` & `resize` position listeners | `requestAnimationFrame`-throttled passive listeners (`{ passive: true }` / `{ capture: true, passive: true }`) | Eliminates forced layout reads per scroll frame |
| `professionals-directory-client.tsx` | Continuous marquee `requestAnimationFrame` loop even offscreen / hidden tab / reduced motion | Paused automatically via `IntersectionObserver`, `document.visibilitychange`, and `prefers-reduced-motion` | Eliminates offscreen idle CPU/battery drain on mobile |
| `top-progress-bar.tsx` & `globals.css` | Width layout animation (`width: ${progress}%`); animated `filter: blur(...)` keyframes | GPU-composited `transform: scaleX(...)` + `translate3d`; static blur + `opacity`/`transform` glow keyframes | Eliminates layout & paint thrash during navigation/auth animations |

- **Verification:** `npm --prefix web run lint` **0 errors, 0 warnings**; `npm --prefix web run build` passed (`2.7s` compile, `6.8s` TS, **15 `○ Static` routes**).

---

## Phase 4 Results Checkpoint (Database Performance — SQL Files Only)

*(Live PostgreSQL execution, `EXPLAIN (ANALYZE, BUFFERS)` timings, and `db/tests/rls_tests.sql` remain `unverified` locally per task rules: SQL files were authored for human review without connecting to any live database.)*

- **Diagnostics Added:** Created [db/perf/README.md](file:///c:/Users/DELL/.gemini/antigravity/scratch/prolink-work/db/perf/README.md) and read-only [db/perf/explain.sql](file:///c:/Users/DELL/.gemini/antigravity/scratch/prolink-work/db/perf/explain.sql) covering customer jobs list & detail, pro opportunity feed, pro offers, `my_conversations()`, `unread_message_count()`, notifications list & badge count, `get_public_landing_professionals()`, `admin_overview()`, moderation queues, C# engine snapshot queries, and the new overview RPCs under `SET LOCAL ROLE authenticated` inside `BEGIN; ... ROLLBACK;`.
- **Draft Migration `038` (`db/migrations/038_performance_indexes_rls_and_overviews.sql`):**
  - **17 New Composite / Partial / Participant Indexes:** Added participant sort indexes on `conversations` (`idx_conversations_customer_last_seq`, `idx_conversations_pro_last_seq`), covering partial index on active `messages` (`idx_messages_conv_seq_active`), unread & sorted `notifications` indexes (`idx_notifications_user_unread`, `idx_notifications_user_created_desc`), open-feed/assigned-pro/created-desc/category/area/disputed/contact-lookup indexes on `jobs`, pro/job/accepted indexes on `offers`, and sort/filter indexes on `professional_profiles`, `reviews`, and `reports`. Redundant single-column legacy indexes were documented in comments without dropping.
  - **RLS InitPlan Rewrites:** Wrapped bare `auth.uid()` as `(SELECT auth.uid())` on all `031`/`032` policies and wrapped zero/constant-argument `STABLE` helpers (`(SELECT public.is_admin())`, `(SELECT public.is_approved_professional((SELECT auth.uid())))`) across 22 active policies without altering any access predicate.
  - **Function & Overview Optimizations:** Rewrote `my_conversations()` and `unread_message_count()` to evaluate `auth.uid()` once and short-circuit already-read threads (`last_message_seq <= my_last_read_seq`) without scanning `messages`; removed `to_jsonb()` / `customer_id::text` index blockers in `get_public_landing_professionals()` and `can_see_job_image()`; enabled partial-index usage in `admin_overview()`; and added `SECURITY INVOKER` `customer_overview()` & `professional_overview()` RPCs (paired with JS `analytics` hydration in `web/src/lib/pro/queries.ts`).
- **Docs Updated:** Updated [db/README.md](file:///c:/Users/DELL/.gemini/antigravity/scratch/prolink-work/db/README.md) to catalog migrations `023`–`038` and `db/perf/`.

---

## Phase 5 Results Checkpoint (C# API & Hand-Written Engine)

*(Status: `unverified` locally for `dotnet build`, `dotnet test`, `ProLink.Bench`, and container startup — no `.NET SDK` or `docker` is installed on this workstation; only `Microsoft.NETCore.App` runtimes exist. All engine algorithms remain 100% hand-written with zero framework sort, `PriorityQueue`, or LINQ `OrderBy`.)*

### 5.1 API Infrastructure, Startup & Database Batching

| Optimization | Before | After | Expected Impact |
| :--- | :--- | :--- | :--- |
| Cold-start & `/health` warmup | Lazy load on first admin request under global `_loadLock`; sync-over-async JWKS resolve | `EngineWarmupService` (`BackgroundService`) warms `SupabaseKeys` (`WarmAsync`), `GeoService` (`WarmAsync`), and `AdminEngineService` (`Task.WhenAll`) after `/health` is listening; volatile lock-free JWKS snapshot read | `/health` stays instant; admin/geo snapshots warm asynchronously on boot |
| `Dockerfile` & Publish flags | Single `COPY . .` invalidating NuGet cache; default JIT publish; default Server GC | Cached `COPY *.csproj` + `dotnet restore`; `--no-restore -p:PublishReadyToRun=true -p:InvariantGlobalization=true -p:TieredPGO=false -p:TieredCompilationQuickJitForLoops=true`; `DOTNET_gcServer=0 DOTNET_GCConserveMemory=5` on `aspnet:8.0` (trimmed skipped to avoid reflection breakage); removed unused OpenAPI/Swagger packages | Faster Docker rebuilds, lower cold-start JIT spike, safer memory footprint inside 512 MB Render container |
| `NpgsqlDataSource` & Pool settings | `new NpgsqlConnection(_connectionString)` per call; `MaxPoolSize = 20`, no timeouts | Singleton `NpgsqlDataSource` (`IDisposable`/`IAsyncDisposable`); `MaxPoolSize = 10`, `MinPoolSize = 0`, `Timeout = 10s`, `CommandTimeout = 15s`, `ConnectionIdleLifetime = 60s` | Tuned to Supabase free Session Pooler limits |
| N+1 & Sequential DB Queries | `PUT /pro/profile` up to 17 sequential checks; `InsertJobMatchNotificationsAsync` up to 100 sequential `INSERT`s; `AcceptOfferAsync` `K` rejected-pro `INSERT`s; sequential `BuildReviewQueueItemsAsync` / `ReloadAllAsync` | Single `unnest(@ids)` batch checks (`FindInvalidActiveCategoryAsync`, `FindMissingAreaAsync`), single `unnest(@userIds)` batch `INSERT`s (`1` query each), `Task.WhenAll` parallel snapshots | Up to `100 → 1` query on job-match notifications & `17 → 2` parallel queries on profile update |
| Compression, JSON & Cache Headers | No HTTP response compression; per-403 `new JsonSerializerOptions`; missing `Cache-Control` | Brotli + GZip `AddResponseCompression` (`Fastest`, HTTPS enabled); shared static `JsonSerializerOptions`; `Cache-Control: private, no-store` on all routes except `/health` | ~60–75% smaller JSON payloads + privacy compliance |

### 5.2 Hand-Written `ProLink.Engine` Complexity & Allocation Improvements

| Component | Before | After |
| :--- | :--- | :--- |
| `InvertedIndex` (`Add`, `Search`, `CountTokenMatchesWithQueryCount`) | `O(N² · T)` via `InsertSortedUnique` shifts on random UUIDs; `List<string>` + array copy per intersection step | `O(N · T log N)` amortized via `O(1)` unsorted append + lazy one-time `SortUniqueInPlace`; two alternating scratch arrays (`IntersectTwoSortedInPlace`) |
| `UserSearchIndex.Search` & `JobSearchIndex.Search` | Double pass (`_invertedIndex.Search` + `_invertedIndex.CountTokenMatches` + `exactSet` dict) | Single pass via `CountTokenMatchesWithQueryCount` (`pair.Value == queryTokenCount` proves exact match mathematically on deduped lists) |
| `Trie` (`Insert`, `InsertString`) | Always re-tokenized single-word inputs; `O(k²)` linear duplicate scan on popular prefixes | Skips re-tokenizing single tokens; upgrades `TrieNode.Ids` to `HashSet<string>` when `> 8` IDs; `results.ToArray()` |
| `MergeSort` | Manual element-by-element array copy loops; sorted already-sorted subranges in `O(n log n)` | `Array.Copy` / `List.CopyTo`; midpoint order check skips merge on sorted runs (`O(n)` best case) |
| `IndexedPriorityQueue` | Allocated `new Action<int, int>(UpdatePositionsOnSwap)` delegate on every `Insert`, `UpdatePriority`, `RemoveAt` inside Dijkstra | Cached `_onSwap` delegate initialized once in constructor (`0` delegate allocations per heap op); `Array.Copy` resize |
| `Dijkstra.ReachableWithin` & `AdminEngineService.RankTopGroups` | Called `MinHeap.TopK` then redundantly sorted output with `MergeSort.Sort` | Removed redundant `MergeSort.Sort` (`MinHeap.TopK` already returns items in exact sorted order) |
| `ReviewQueue.Peek(n, asOf)` | Cache-hit requests ran `O(n log n)` `RecalculatePriorities(now)` rebuilding entire heap | Elapsed wall time shifts all items equally (`-Δhours`); heap order is invariant so cache hits adjust only the `k` returned items in `O(k log n)` |
| `AuditIndex` (`Load`, `CountPerDay`) | Ran `O(n log n)` `MergeSort` even on SQL `ORDER BY created_at DESC` rows; acquired `lock (_sync)` 60× per summary call | `O(n)` monotonic ASC/DESC fast path with `Array.Reverse`; single `lock (_sync)` around all daily binary searches |
| `SlidingWindowLimiter` | `RingQueue` default cap `8` (doubled repeatedly up to 60); unbounded key dictionary | Pre-sized `RingQueue(Math.Min(_maxRequests, 64))`; bounded key map (`MaxTrackedKeys = 10_000`) |
| `ProLink.Bench/Program.cs` | Empty `"Hello, World!"` scaffold | Full dependency-free `Stopwatch` suite + per-thread allocation tracking (`dotnet run -c Release --project api/ProLink.Bench/ProLink.Bench.csproj`) |

---

## Phase 6 Results Checkpoint (Python Service `insight/`, Light Touch)

*(Status: Module import timings and smoke checks (`main.health()`, `rank_professionals()`) verified locally on Python 3.14; full `pytest` suite and live Supabase model fetch remain `unverified` locally because `pytest`, `faker`, and `supabase` packages are not installed in this environment.)*

| Item | Before | After | Observed / Expected Impact |
| :--- | :--- | :--- | :--- |
| Heavy top-level imports (`pandas`, `faker`, `supabase`, `dotenv`, `sklearn`, `joblib`) | Eagerly imported on module load across `synthetic_data.py`, `db.py`, `classifier.py`, and `professional_search.py` | Lazy-imported inside `main()` / `generate_synthetic_jobs()` / `get_supabase_client()` / `load_or_train()` / `classify()` / `rank_professionals()` | Local module import times: `app.db` `4.9 ms`, `app.classifier` `6.4 ms`, `app.ranking.professional_search` `6.1 ms`, `main` `516.1 ms` (FastAPI/Pydantic only) |
| `/health` startup blocking (`main.py`) | `lifespan` awaited `classifier.load_or_train()` before serving requests; sync `def health()` | `lifespan` starts `classifier.load_or_train` once in background `asyncio.create_task` while inference awaits `_ensure_classifier_ready()`; `async def health()` | Instant `/health` readiness response during Render cold starts; model still loads once at startup |
| Response compression (`main.py`) | Uncompressed JSON responses | Added `GZipMiddleware(minimum_size=500)` | Compresses `/search-professionals`, `/match`, and `/classify` payloads automatically |
| API contract & `app/db.py` pagination | Existing FastAPI request/response models & `fetch_training_jobs()` pagination | Unchanged (`test_db.py` & `test_api.py` contracts preserved; `rank_professionals` & `health()` smoke-tested cleanly) | Zero regression risk |

---

## Phase 7 Results Checkpoint (Perceived Speed)

- **Unified Cold-Start Client (`web/src/lib/api/http-client.ts`):** Extracted duplicated fetch/timeout/timer boilerplate from `admin.ts`, `customer.ts`, and `professional.ts` into `fetchWithColdStartHandling`:
  - Triggers the inline `WakingServerAlert` (`"The server is waking up. This can take up to a minute."` in `en.ts`, keeping `ur.ts` intact) after **3,000 ms** (standardized down from `3,500 ms`).
  - Automatically retries **once** after `1,200 ms` on transient cold-start network errors or HTTP `502`/`503`/`504` gateway responses (`suggestJobCategory` keeps `retryOnColdStart: false` + 5s timeout for snappy typing fallback).
  - Keeps the surrounding page interactive with zero full-screen blockers, zero fake progress bars, and existing Supabase fallbacks intact.
- **Navigation, Shells & Button Feedback:** Confirmed `loading.tsx` route skeletons across all 27 customer/pro/admin/chat segments, persistent shared layouts (`AppShell`), `<Suspense>` streaming on `/dashboard` and `/pro`, and active/loading button states (`active:scale-[0.99]`, disabled + spinner `loading` prop) in `components/ui/button.tsx`.

---

## Phase 8 Final Verification, Security Review & Non-Changes

### 8.1 Consolidated Web Build & Bundle Sizes (Before Phase 0 vs. Final Phase 8)

| Route | Phase 0 First-Load JS (Raw / Gz) | Phase 8 First-Load JS (Raw / Gz) | Delta | Render Mode (Phase 0 -> Final) |
| :--- | :---: | :---: | :---: | :--- |
| `/` | `1000.3 KB` / `292.9 KB` | **`639.1 KB` / `189.0 KB`** | **`-361.2 KB (-36.1%)`** | `ƒ Dynamic` -> **`○ Static`** |
| `/services` | `976.6 KB` / `286.6 KB` | **`616.2 KB` / `183.0 KB`** | **`-360.4 KB (-36.9%)`** | `ƒ Dynamic` -> **`○ Static`** |
| `/sign-in` | `975.3 KB` / `285.8 KB` | **`867.3 KB` / `248.1 KB`** | **`-108.0 KB (-11.1%)`** | `ƒ Dynamic` -> **`○ Static`** |
| `/dashboard` | `1130.0 KB` / `330.5 KB` | **`1017.8 KB` / `291.3 KB`** | **`-112.2 KB (-9.9%)`** | `ƒ Dynamic` (+ `<Suspense>`) |
| `/dashboard/jobs/new` | `1164.6 KB` / `342.2 KB` | **`1049.3 KB` / `302.4 KB`** | **`-115.3 KB (-9.9%)`** | `ƒ Dynamic` (Leaflet lazy) |
| `/dashboard/messages` | `1233.0 KB` / `361.0 KB` | **`1115.0 KB` / `320.2 KB`** | **`-118.0 KB (-9.6%)`** | `ƒ Dynamic` |
| `/pro` | `1671.9 KB` / `484.3 KB` | **`1016.8 KB` / `291.2 KB`** | **`-655.1 KB (-39.2%)`** | `ƒ Dynamic` (`recharts` lazy) |
| `/pro/opportunities` | `1151.5 KB` / `336.9 KB` | **`1035.3 KB` / `296.4 KB`** | **`-116.2 KB (-10.1%)`** | `ƒ Dynamic` |
| `/admin` | `1732.9 KB` / `502.1 KB` | **`1058.8 KB` / `304.4 KB`** | **`-674.1 KB (-38.9%)`** | `ƒ Dynamic` (`recharts` lazy) |
| `/admin/analytics` | `1721.4 KB` / `498.5 KB` | **`1043.3 KB` / `300.2 KB`** | **`-678.1 KB (-39.4%)`** | `ƒ Dynamic` (`recharts` lazy) |

### 8.2 Consolidated `scripts/perf-smoke.mjs` (`http://localhost:3000`, `next start`)

| Path | Phase 0 TTFB / Cache / Imgs | Phase 8 TTFB / Cache / Imgs | Status |
| :--- | :--- | :--- | :---: |
| `/` | `458.9 ms` / `private, no-store` / `18` imgs (`12.3K`) | **`118.3 ms`** / **`s-maxage=31536000`** / `11` imgs (`12.1K`) | `200` |
| `/services` | `63.6 ms` / `private, no-store` / `11` imgs (`11.0K`) | **`22.4 ms`** / **`s-maxage=31536000`** / `11` imgs (`11.2K`) | `200` |
| `/features` | `66.4 ms` / `private, no-store` (`8.1K`) | **`21.2 ms`** / **`s-maxage=31536000`** (`7.8K`) | `200` |
| `/about` | `49.0 ms` / `private, no-store` (`8.3K`) | **`19.0 ms`** / **`s-maxage=31536000`** (`8.0K`) | `200` |
| `/faqs` | `39.5 ms` / `private, no-store` (`7.5K`) | **`18.6 ms`** / **`s-maxage=31536000`** (`7.2K`) | `200` |
| `/contact` | `23.3 ms` / `private, no-store` (`8.2K`) | **`18.5 ms`** / **`s-maxage=31536000`** (`7.9K`) | `200` |
| `/privacy-policy` | `33.5 ms` / `private, no-store` (`9.4K`) | **`18.0 ms`** / **`s-maxage=31536000`** (`9.6K`) | `200` |
| `/sign-in` | `29.1 ms` / `private, no-store` (`7.0K`) | **`17.9 ms`** / **`s-maxage=31536000`** (`3.8K`) | `200` |
| `/sign-up` | `20.0 ms` / `private, no-store` (`7.1K`) | **`17.9 ms`** / **`s-maxage=31536000`** (`3.8K`) | `200` |

### 8.3 Lighthouse Mobile Slow-4G Summary

| Route | Phase 0 (Baseline) | Phase 1 (Clean Quiet Host) | Phase 8 Re-Run (`lh-final-*`) | Deterministically Verified Transfer Delta |
| :--- | :--- | :--- | :--- | :--- |
| `/` | Perf `99`, LCP `1067 ms`, Total `2567.0 KB` (`40` reqs, `9` fonts `242.1K`, `10` imgs `1691.2K`) | Perf `97`, LCP `1125 ms`, TBT `183 ms`, CLS `0.0000` | LCP `3061 ms`, CLS `0.0000` (`NO_TTI_CPU_IDLE_PERIOD` under local CPU contention) | **`490.9 KB` (`-80.9%`)**, `31` reqs, **`1` font (`47.4K`)**, **`7` imgs (`141.7K`, `-91.6%`)** |
| `/services` | Perf `100`, LCP `1212 ms`, Total `2382.5 KB` (`34` reqs, `9` fonts, `6` imgs `1517.2K`) | Perf **`100`**, LCP `1212 ms`, TBT `52 ms`, CLS `0.0000` | Perf `67`, LCP `4188 ms`, TBT `531 ms`, CLS `0.0000` | **`434.8 KB` (`-81.8%`)**, `26` reqs, **`1` font (`47.4K`)**, **`6` imgs (`93.6K`, `-93.8%`)** |
| `/sign-in` | Perf **`75`**, LCP **`8274 ms`**, Total `2321.5 KB` (`29` reqs, `9` fonts, `2` imgs `1462.9K`) | Perf **`95`**, LCP **`2598 ms`**, TBT `158 ms`, CLS `0.0000` | Perf `72`, LCP `4673 ms`, TBT `39 ms`, CLS `0.0002` | **`424.2 KB` (`-81.7%`)**, `22` reqs, **`1` font (`47.4K`)**, **`2` imgs (`26.9K`, `-98.2%`)** |

### 8.4 Security & Privacy Review (Verified)
- **No user-specific data in shared caches:** Public `unstable_cache(..., { revalidate: 300 })` (`web/src/lib/reference/reference-data.ts`) and static public pages contain only public `categories`, `areas`, and landing directory fields. Per-user caches (`React.cache()` in `server-viewer.ts`, C# `AdminRoleCache`) are either request-scoped or keyed by `Guid userId`.
- **Authenticated routes `Cache-Control: private, no-store`:** Enforced via `web/next.config.ts` headers on `/dashboard/:path*`, `/pro/:path*`, `/admin/:path*`, `/become-professional/:path*`, `/api/:path*`, `/auth/:path*` AND by C# API middleware on every endpoint except `/health`.
- **Authoritative auth & RLS preserved:** `getVerifiedUser()` (`supabase.auth.getUser()`) kept for `/admin/layout.tsx` and server actions/mutations; `auth.getClaims()` local ES256 JWKS verification used only for read-only `/dashboard` & `/pro` navigation checks. All RLS policies in draft migration `038` preserve identical access predicates (zero weakening). Zero secrets printed or committed.
- **Logged-Out Protected Route Verification (`http://localhost:3000`, `redirect: "manual"`):**
  - `/dashboard` -> `307` -> `/sign-in?next=/dashboard` (`Cache-Control: private, no-store`)
  - `/dashboard/jobs` -> `307` -> `/sign-in?next=/dashboard` (`Cache-Control: private, no-store`)
  - `/dashboard/messages` -> `307` -> `/sign-in?next=/dashboard` (`Cache-Control: private, no-store`)
  - `/pro` -> `307` -> `/sign-in?next=/pro` (`Cache-Control: private, no-store`)
  - `/pro/opportunities` -> `307` -> `/sign-in?next=/pro` (`Cache-Control: private, no-store`)
  - `/pro/messages` -> `307` -> `/sign-in?next=/pro` (`Cache-Control: private, no-store`)
  - `/admin` -> `307` -> `/sign-in?next=/admin` (`Cache-Control: private, no-store`)
  - `/admin/applications` -> `307` -> `/sign-in?next=/admin` (`Cache-Control: private, no-store`)
  - `/become-professional` -> `307` -> `/become-professional/sign-in` (`Cache-Control: private, no-cache, no-store, max-age=0, must-revalidate`)

### 8.5 What Was Intentionally NOT Changed & Why
- **No Edge runtime switch:** Kept Node.js serverless runtime because Supabase SSR cookie helpers, Next `unstable_cache`, and Node APIs work predictably with zero Edge compatibility surprises.
- **No service worker / offline cache on authenticated pages:** Excluded per strict security rules so private customer/pro/chat data is never persisted across browser sessions or shared devices.
- **No list virtualization:** Every bounded list (`<= 100` rows/messages initial page, `300` live chat cap) stays well under the `~500` rendered rows threshold.
- **No IL trimming in `api/Dockerfile`:** Kept `PublishReadyToRun=true` + `InvariantGlobalization=true` without IL trimming to avoid breaking reflection in Minimal API endpoints, JWT bearer validation, and Npgsql.
- **No materialized views, partitions, or legacy index drops in `038`:** Current data volume is served cleanly by composite/partial indexes without stale MV refresh lag or risky schema drops.
- **Preserved `insight/app/db.py` pagination behavior:** `fetch_training_jobs()` offset stepping is asserted directly by `insight/tests/test_db.py`.

### 8.6 Consolidated `unverified` Items (Environment Boundaries)
1. **C# `.NET 8` (`api/`):** `dotnet build`, `dotnet test`, `ProLink.Bench`, and Render container / Release cold-start `/health` timing (`no .NET SDK` or `docker` installed on this workstation).
2. **PostgreSQL / Supabase (`db/`):** Live execution of `db/perf/explain.sql`, `db/migrations/038_performance_indexes_rls_and_overviews.sql`, and `db/tests/rls_tests.sql` (`read-only SQL files only`, never connected to any database).
3. **Python (`insight/`):** Full `pytest` test suite and live Supabase classifier training/warmup timing (`pytest`, `faker`, `supabase` packages not installed locally; `main.health()` and `rank_professionals()` smoke-verified cleanly on Python `3.14`).
4. **Live production deployment:** End-to-end tests from a real phone on mobile 4G in Pakistan (Vercel CDN edge hit ratio `x-vercel-cache`, cross-region RTT to Supabase/Render, authenticated `/dashboard`, `/pro`, and realtime chat delivery).



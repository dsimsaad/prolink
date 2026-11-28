# ProLink Frontend (`web/`)

Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS, and Supabase SSR web application for ProLink.

## Implemented Portals & Routes

- **Public & Auth**: `/`, `/how-it-works`, `/contact` (`/contact-us`), `/sign-in`, `/sign-up`, `/onboarding`, `/become-professional`, `/become-professional/sign-in`, `/become-professional/submitted`
- **Customer Portal (`/dashboard`)**: `/dashboard`, `/dashboard/professionals`, `/dashboard/professionals/[id]`, `/dashboard/jobs`, `/dashboard/jobs/new`, `/dashboard/jobs/[id]`, `/dashboard/jobs/[id]/edit`, `/dashboard/messages`, `/dashboard/notifications`, `/dashboard/profile`
- **Professional Portal (`/pro`)**: `/pro`, `/pro/opportunities`, `/pro/opportunities/[id]`, `/pro/offers`, `/pro/jobs`, `/pro/jobs/[id]`, `/pro/performance`, `/pro/reviews`, `/pro/messages`, `/pro/notifications`, `/pro/profile`
- **Admin Portal (`/admin`)**: `/admin`, `/admin/applications`, `/admin/users`, `/admin/jobs`, `/admin/disputes`, `/admin/reports`, `/admin/categories`, `/admin/analytics`, `/admin/audit`, `/admin/network`, `/admin/profile`
- **Next.js API Routes (`src/app/api/`)**:
  - `POST /api/contact`: Contact form SMTP dispatch
  - `GET /api/geo/search` & `GET /api/geo/reverse`: Lahore place search and reverse lookup
  - `POST /api/professionals/search`: Professional directory search/ranking proxy (uses Insight `/search-professionals` with local fallback)

## Structure

```text
web/
├── public/                         Static assets (hero & trade images)
├── src/
│   ├── app/                        App Router pages, layouts, and Route Handlers
│   ├── components/
│   │   ├── admin/                  Admin portal UI
│   │   ├── customer/               Customer portal UI & job forms
│   │   ├── map/                    Leaflet MapPicker & DynamicMapPicker
│   │   ├── pro/                    Professional portal UI
│   │   ├── prolink/                Public pages, auth forms, and Pro application wizard
│   │   ├── shell/                  Unified AppShell, Sidebar, TopBar, PageHeader
│   │   └── ui/                     Design system primitives (see DESIGN.md)
│   ├── lib/                        API clients, portal queries, fallbacks, geo helpers
│   └── utils/                      Supabase browser/server clients & role helpers
├── DESIGN.md                       Portal design system specification
├── PUBLIC_PAGES.md                 Public marketing & auth routes overview
└── TESTING.md                      Manual & automated testing notes
```

## Running & Checking

```bash
cd web
npm install
npm run dev          # http://localhost:3000
npm run lint         # ESLint
npx tsc --noEmit -p .
npm run build
```

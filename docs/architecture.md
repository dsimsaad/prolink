# ProLink System Architecture

This document describes the high-level architecture, module responsibilities, deployment topologies, cross-service contracts, and core design principles of the ProLink platform.

---

## 1. Architecture Diagram

```mermaid
flowchart TD
    subgraph Clients["Client Layer"]
        Browser["User Browser (Desktop / Mobile)"]
    end

    subgraph VercelWeb["Vercel (Frontend)"]
        NextJS["Next.js Web App\n(React 19 / App Router)"]
    end

    subgraph SupabaseCloud["Supabase Hosted Cloud"]
        SupaAuth["Supabase Auth\n(JWT & Sessions)"]
        SupaDB[("PostgreSQL Database\n(Tables & RLS)")]
        SupaRealtime["Supabase Realtime\n(Chat WebSockets)"]
        SupaStorage["Supabase Storage\n(Job & Profile Images)"]
    end

    subgraph RenderAPI["Render Web Service 1 (Core Engine)"]
        CSharpAPI["C# Core Engine\n(ASP.NET Core Web API & Custom DSA)"]
    end

    subgraph RenderInsight["Render Web Service 2 (Insight Data Science)"]
        PythonAPI["Python Insight Service\n(FastAPI / Scikit-Learn)"]
    end

    subgraph StandaloneNetwork["Local team machines (CN Modules, Python in network/)"]
        SMTPClient["SMTP Send / Server / Proxy\n(standard libraries & aiosmtpd)"]
        TCPRelay["WebSocket Status Feed\n(websockets, run locally)"]
    end

    %% Client communication
    Browser --> NextJS

    %% Next.js direct communications
    NextJS --> SupaAuth
    NextJS --> SupaRealtime
    NextJS --> SupaStorage
    NextJS -->|Direct CRUD with RLS| SupaDB
    NextJS -->|NEXT_PUBLIC_API_URL| CSharpAPI
    NextJS -->|NEXT_PUBLIC_INSIGHT_URL| PythonAPI

    %% Backend database access
    CSharpAPI -->|Pooled Postgres Connection| SupaDB
    PythonAPI -.->|Read-only Analytics / Data Extraction| SupaDB

    %% Beside-product CN communications
    CSharpAPI -.->|Notification Hook| SMTPClient
    CSharpAPI -.->|Event Forwarding| TCPRelay
```

---

## 2. Concern -> Where It Lives

| System Concern | Responsible Service / Location | Details & Protocols |
| :--- | :--- | :--- |
| **Signup, Login, Password Reset, Sessions** | **Supabase Auth** | Handled directly via `@supabase/supabase-js` / `@supabase/ssr` returning signed JWTs. |
| **Simple Reads & Writes (Profiles, Bookmarks, Basic Queries)** | **Next.js $\rightarrow$ Supabase Postgres** | Direct queries secured by PostgreSQL **Row Level Security (RLS)** policies. |
| **Realtime Chat & Messaging** | **Supabase Realtime** | WebSocket channels subscribed directly from the browser / Next.js client. |
| **Job State Transitions & Offer Negotiation** | **C# Core Engine (`api/`)** | Complex state machines (Open $\rightarrow$ Assigned $\rightarrow$ In-Progress $\rightarrow$ Completed $\rightarrow$ Reviewed). |
| **DSA-Based Matching & Top-K Ranking** | **C# Core Engine (`api/`)** | In-memory custom algorithms (Trie autocomplete, Inverted Index search, Min-Heap / Priority Queue top-K matching, Dijkstra distance). |
| **Rate Limiting & Abuse Prevention** | **C# Core Engine (`api/`)** | Custom sliding-window rate limiter on transactional endpoints. |
| **Category Suggestions & Professional Search** | **Python Insight Service (`insight/`)** | NLP/scikit-learn category classifier (`/classify`) and TF-IDF professional ranking (`/search-professionals`) exposed via FastAPI. |
| **Interactive Maps & Geo-Location** | **Next.js (`web/`) + C# Core Engine (`api/`)** | Leaflet `MapPicker` (`OpenStreetMap`), `service_area` bounds, `job_locations` / `professional_locations`, and Dijkstra travel-time hints (`docs/api/geo.md`). |
| **Professionals Directory & Direct Requests** | **Next.js (`web/`) + Supabase + Insight** | Customer `/dashboard/professionals` directory, direct job targeting (`target_professional_id`), and `/api/professionals/search`. |
| **Synthetic Dataset Generation & EDA** | **Python Insight Service (`insight/`)** | Faker generation scripts and documented Jupyter notebooks (`insight/notebooks/`). |
| **Transactional Email Notifications** | **CN Modules (`network/`)** | Built with standard libraries and ready-made tools (`smtplib`, `EmailMessage`, `aiosmtpd`). Run locally, not on Render. |
| **Realtime Status Broadcast Fan-out** | **CN Modules (`network/status_feed.py`)** | Built with standard libraries and ready-made tools; status feed uses WebSocket (`websockets`) and runs locally. |
| **File Storage (Job photos, Avatars)** | **Supabase Storage** | S3-compatible object buckets with RLS access policies. |

---

## 3. Deployment Map

```text
┌────────────────────────────────────────────────────────────────────────┐
│                              DEPLOYMENT MAP                            │
├────────────────────────┬───────────────────────────────────────────────┤
│ Component              │ Hosting Provider & Configuration              │
├────────────────────────┼───────────────────────────────────────────────┤
│ web/ (Next.js)         │ Vercel (Root Directory = web)                 │
│ insight/ (FastAPI)     │ Render Web Service (Root Directory = insight) │
│ api/ (C# Core Engine)  │ Render Web Service (Free Tier Docker deploy)  │
│ db/ (Postgres / Auth)  │ Supabase Hosted Cloud (managed database/auth) │
│ network/ (CN Modules)  │ Local team machines (Python, not deployed)    │
└────────────────────────┴───────────────────────────────────────────────┘
```

### Hosting Characteristics & Constraints
- **Vercel**: Hosts the Next.js frontend as a web application.
- **Render (Free Tier)**: Runs the Dockerized C# Core Engine and Python FastAPI Insight Service. *Note: Free instances spin down after ~15 minutes of inactivity; initial cold-start requests may incur a 30–50 second delay.*
- **Supabase (Free Tier)**: Free tier databases pause after 7 days of inactivity.
- **Network Modules**: The CN modules are Python in `network/` and run locally on team machines, beside the product. Vercel cannot hold raw sockets, and Render's free services block outbound SMTP ports 25, 465 and 587, so these modules are not part of the deployed product.

---

## 4. Backend Swap Note

> [!IMPORTANT]
> **Backend Swap-ability Guarantee (C# $\rightarrow$ Python)**
> The C# Core Engine may later be replaced with an all-Python backend if project requirements evolve. The repository is intentionally designed to make this transition seamless:
> 1. **Decoupled API Contract**: The frontend communicates exclusively with the backend via `NEXT_PUBLIC_API_URL` and JSON schemas specified in `docs/api/`. The frontend makes no C#-specific assumptions.
> 2. **Migration Path**: If the C# backend is decommissioned:
>    - The matching, DSA structures, and business logic will be ported to Python under `insight/` (or a dedicated Python API module).
>    - The `api/` directory and Render Docker service will be retired.
>    - The frontend will point `NEXT_PUBLIC_API_URL` to the Python backend endpoint.
>    - No frontend code restructuring or database migration will be required.

---

## 5. Architectural Rules & Governance

1. **Strictly Two Backend Services**:
   - Primary Backend: C# Core Engine (or its drop-in Python replacement) for state management and DSA matching.
   - Analytics/DS Backend: Python FastAPI Insight Service for ML, analytics, and classification.
2. **Thin Next.js API Routes**:
   - Next.js Route Handlers (`web/src/app/api/`) are limited to thin integration proxies (`/api/contact`, `/api/geo/search`, `/api/geo/reverse`, `/api/professionals/search`). Core job workflows, offer transactions, and DSA scoring live in `api/` and `insight/`.
3. **Zero Secrets in Frontend**:
   - The `SUPABASE_SERVICE_ROLE_KEY` and database credentials must only exist in backend server environments and are never exposed in `web/` or client bundles.
4. **Mandatory JWT Verification**:
   - The C# Core Engine validates the Supabase JWT on every authenticated request, verifying identity and roles before executing business logic.
5. **Database as Single Source of Truth**:
   - All schema mutations must be committed to `db/migrations/` before being executed against the hosted database.

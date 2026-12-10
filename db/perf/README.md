# ProLink Database Performance Profiling (`db/perf/`)

This directory contains read-only SQL diagnostics and verification instructions for ProLink's PostgreSQL / Supabase schema.

## 1. How to Run `explain.sql` Safely

1. Open **Supabase Dashboard -> SQL Editor**.
2. Paste the contents of `db/perf/explain.sql`.
3. Click **Run**.
   - The script starts with `BEGIN;` and ends with `ROLLBACK;`. Nothing is written or mutated.
   - Before each query group, it configures `request.jwt.claims` and `SET LOCAL ROLE authenticated` (or `anon` / admin UUIDs) dynamically from existing demo/profile rows in your project so PostgreSQL executes the exact **Row Level Security (RLS)** plan seen by the Next.js server and browser clients.
4. Review the query plans in the **Results** tab. If you are comparing before and after `db/migrations/038_performance_indexes_rls_and_overviews.sql`, capture the outputs (or screenshots / JSON) before running migration `038` and again afterward.

## 2. What to Look For in `EXPLAIN (ANALYZE, BUFFERS)`

| Signal in Query Plan | Meaning | Target After Migration `038` |
| :--- | :--- | :--- |
| `Seq Scan on messages / jobs / conversations / notifications` | Scanning every row on growing tables instead of indexed lookup | `Index Scan` or `Bitmap Index Scan` / `Index Only Scan` |
| `Rows Removed by Filter: <large number>` | Index didn't cover the `WHERE` predicate (e.g. `status`, `deleted_at IS NULL`, `read_at IS NULL`), forcing heap fetches & discards | `0` or minimal `Rows Removed by Filter` via partial / composite indexes |
| `SubPlan` inside Filter calling `is_admin()`, `is_approved_professional()`, or `auth.uid()` per row | Policy evaluated the auth/helper expression **once per scanned row** instead of once per statement | `InitPlan 1 (returns $0)` evaluated **once** before scanning rows |
| `Sort Method: external merge Disk` or `Sort Method: quicksort` on large lists | Planner lacked a matching `ORDER BY` index (`created_at DESC`, `last_message_seq DESC`, `seq DESC`) | Sort eliminated cleanly via index order |
| High `shared read=` vs `shared hit=` | Cold buffer reads from disk + wide rows (`SELECT *`) | Fewer shared buffer hits/reads with covering/partial indexes and explicit column lists |

## 3. Manual Verification After Running Migration `038`

1. Run `db/tests/rls_tests.sql` inside the SQL Editor and confirm **TEST 1 through TEST 61** all report `PASS` (zero RLS regressions).
2. Re-run `db/perf/explain.sql` to verify `InitPlan` lifting and index usage on every hotspot query.
3. Visit `/dashboard`, `/pro`, and `/admin` in the web app: Next.js automatically detects `public.customer_overview()` and `public.professional_overview()` once deployed and stops falling back to multi-query waterfalls.

-- Migration: 015_maps_and_locations.sql
-- Purpose: Add service area bounds, coordinate helper functions, private exact job and professional
--          location tables with RLS, approximate grid columns on jobs, and admin area demand RPC.
-- Run order: 15 (run after migrations 001 through 014).
-- DRAFT FOR HUMAN REVIEW BEFORE RUNNING

-- 1. Verify every existing area has latitude and longitude coordinates before seeding bounds
DO $$
DECLARE
    v_missing text;
BEGIN
    SELECT string_agg(format('%s (%s)', id, name), ', ' ORDER BY id)
    INTO v_missing
    FROM public.areas
    WHERE lat IS NULL OR lng IS NULL;

    IF v_missing IS NOT NULL THEN
        RAISE NOTICE 'Areas missing coordinates (lat or lng is null): %', v_missing;
    END IF;
END $$;

-- 2. Single-row service area bounds table
-- Verify these seeded bounds on a map before launch; you may edit this single row directly in SQL.
CREATE TABLE IF NOT EXISTS public.service_area (
    id boolean PRIMARY KEY DEFAULT true CHECK (id),
    min_lat numeric(9,6) NOT NULL,
    max_lat numeric(9,6) NOT NULL,
    min_lng numeric(9,6) NOT NULL,
    max_lng numeric(9,6) NOT NULL,
    label text NOT NULL,
    CONSTRAINT chk_service_area_bounds CHECK (min_lat < max_lat AND min_lng < max_lng)
);

COMMENT ON TABLE public.service_area IS 'Single-row bounding box defining the active pilot service area. Verify on a map and edit if needed.';

INSERT INTO public.service_area (id, min_lat, max_lat, min_lng, max_lng, label)
SELECT
    true,
    MIN(lat) - 0.04,
    MAX(lat) + 0.04,
    MIN(lng) - 0.04,
    MAX(lng) + 0.04,
    'Service area'
FROM public.areas
WHERE lat IS NOT NULL
  AND lng IS NOT NULL
HAVING count(*) > 0
ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.service_area ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "service_area_read_public" ON public.service_area;
CREATE POLICY "service_area_read_public"
    ON public.service_area
    FOR SELECT
    TO anon, authenticated
    USING (true);

-- 3. Coordinate math, bounds check, area snap, and approximate grid helpers
CREATE OR REPLACE FUNCTION public.haversine_km(
    lat1 numeric,
    lng1 numeric,
    lat2 numeric,
    lng2 numeric
)
RETURNS double precision
LANGUAGE sql
IMMUTABLE
STRICT
SET search_path = ''
AS $$
    SELECT 2.0 * 6371.0 * asin(
        sqrt(
            LEAST(
                1.0,
                GREATEST(
                    0.0,
                    power(sin(radians((lat2::double precision - lat1::double precision) / 2.0)), 2)
                    + cos(radians(lat1::double precision))
                    * cos(radians(lat2::double precision))
                    * power(sin(radians((lng2::double precision - lng1::double precision) / 2.0)), 2)
                )
            )
        )
    );
$$;

COMMENT ON FUNCTION public.haversine_km(numeric, numeric, numeric, numeric) IS 'Great-circle distance in kilometres between two WGS-84 coordinates.';

CREATE OR REPLACE FUNCTION public.is_in_service_area(
    p_lat numeric,
    p_lng numeric
)
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
    SELECT CASE
        WHEN p_lat IS NULL OR p_lng IS NULL THEN false
        ELSE EXISTS (
            SELECT 1
            FROM public.service_area sa
            WHERE sa.id = true
              AND p_lat >= sa.min_lat
              AND p_lat <= sa.max_lat
              AND p_lng >= sa.min_lng
              AND p_lng <= sa.max_lng
        )
    END;
$$;

COMMENT ON FUNCTION public.is_in_service_area(numeric, numeric) IS 'Returns true when the point falls inside the configured service_area bounding box.';

CREATE OR REPLACE FUNCTION public.snap_to_area(
    p_lat numeric,
    p_lng numeric
)
RETURNS bigint
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
    SELECT CASE
        WHEN p_lat IS NULL OR p_lng IS NULL THEN NULL::bigint
        ELSE (
            SELECT a.id
            FROM public.areas a
            WHERE a.lat IS NOT NULL
              AND a.lng IS NOT NULL
            ORDER BY public.haversine_km(p_lat, p_lng, a.lat, a.lng) ASC, a.id ASC
            LIMIT 1
        )
    END;
$$;

COMMENT ON FUNCTION public.snap_to_area(numeric, numeric) IS 'Returns the id of the nearest named area by Haversine distance (ties break to the lower id; null if empty).';

CREATE OR REPLACE FUNCTION public.round_to_grid(
    p_value numeric,
    p_step numeric DEFAULT 0.01
)
RETURNS numeric(8,5)
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
    SELECT CASE
        WHEN p_value IS NULL OR p_step IS NULL OR p_step <= 0 THEN NULL::numeric(8,5)
        ELSE ROUND((FLOOR(p_value / p_step) + 0.5) * p_step, 5)::numeric(8,5)
    END;
$$;

COMMENT ON FUNCTION public.round_to_grid(numeric, numeric) IS 'Maps a coordinate to the centre of its grid cell (about 1 km at step 0.01).';

REVOKE EXECUTE ON FUNCTION public.haversine_km(numeric, numeric, numeric, numeric) FROM public;
GRANT EXECUTE ON FUNCTION public.haversine_km(numeric, numeric, numeric, numeric) TO anon, authenticated;

REVOKE EXECUTE ON FUNCTION public.is_in_service_area(numeric, numeric) FROM public;
GRANT EXECUTE ON FUNCTION public.is_in_service_area(numeric, numeric) TO anon, authenticated;

REVOKE EXECUTE ON FUNCTION public.snap_to_area(numeric, numeric) FROM public;
GRANT EXECUTE ON FUNCTION public.snap_to_area(numeric, numeric) TO anon, authenticated;

REVOKE EXECUTE ON FUNCTION public.round_to_grid(numeric, numeric) FROM public;
GRANT EXECUTE ON FUNCTION public.round_to_grid(numeric, numeric) TO anon, authenticated;

-- 4. Approximate coordinates on jobs for pre-acceptance browsing
ALTER TABLE public.jobs
    ADD COLUMN IF NOT EXISTS approx_lat numeric(8,5),
    ADD COLUMN IF NOT EXISTS approx_lng numeric(8,5);

COMMENT ON COLUMN public.jobs.approx_lat IS 'Grid-rounded latitude visible to professionals before an offer is accepted.';
COMMENT ON COLUMN public.jobs.approx_lng IS 'Grid-rounded longitude visible to professionals before an offer is accepted.';

-- 5. Bounds enforcement trigger shared by job_locations and professional_locations
CREATE OR REPLACE FUNCTION public.enforce_service_area_bounds()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF NOT public.is_in_service_area(NEW.lat, NEW.lng) THEN
        RAISE EXCEPTION 'Location is outside our current service area.'
            USING ERRCODE = '22023';
    END IF;
    RETURN NEW;
END;
$$;

COMMENT ON FUNCTION public.enforce_service_area_bounds() IS 'Rejects inserts or updates whose coordinates lie outside the service_area bounds.';

-- 6. Private exact job locations (written by C# API only; read under RLS)
CREATE TABLE IF NOT EXISTS public.job_locations (
    job_id uuid PRIMARY KEY REFERENCES public.jobs(id) ON DELETE CASCADE,
    lat numeric(9,6) NOT NULL,
    lng numeric(9,6) NOT NULL,
    address_note text CHECK (address_note IS NULL OR length(address_note) <= 200),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.job_locations IS 'Exact customer job pin and optional access note, protected by can_see_job_location.';

DROP TRIGGER IF EXISTS trg_job_locations_bounds ON public.job_locations;
CREATE TRIGGER trg_job_locations_bounds
    BEFORE INSERT OR UPDATE ON public.job_locations
    FOR EACH ROW
    EXECUTE FUNCTION public.enforce_service_area_bounds();

DROP TRIGGER IF EXISTS trg_job_locations_updated_at ON public.job_locations;
CREATE TRIGGER trg_job_locations_updated_at
    BEFORE UPDATE ON public.job_locations
    FOR EACH ROW
    EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.job_locations ENABLE ROW LEVEL SECURITY;

-- 7. Private exact professional base locations (written by C# API only; read under RLS)
CREATE TABLE IF NOT EXISTS public.professional_locations (
    profile_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
    lat numeric(9,6) NOT NULL,
    lng numeric(9,6) NOT NULL,
    base_area_id bigint NOT NULL REFERENCES public.areas(id),
    travel_minutes int NOT NULL DEFAULT 30 CHECK (travel_minutes BETWEEN 5 AND 90),
    updated_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.professional_locations IS 'Exact base pin and travel radius for a professional, visible only to the owner and admins.';

CREATE INDEX IF NOT EXISTS idx_professional_locations_base_area_id
    ON public.professional_locations (base_area_id);

DROP TRIGGER IF EXISTS trg_professional_locations_bounds ON public.professional_locations;
CREATE TRIGGER trg_professional_locations_bounds
    BEFORE INSERT OR UPDATE ON public.professional_locations
    FOR EACH ROW
    EXECUTE FUNCTION public.enforce_service_area_bounds();

DROP TRIGGER IF EXISTS trg_professional_locations_updated_at ON public.professional_locations;
CREATE TRIGGER trg_professional_locations_updated_at
    BEFORE UPDATE ON public.professional_locations
    FOR EACH ROW
    EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.professional_locations ENABLE ROW LEVEL SECURITY;

-- 8. Authorization helper and SELECT-only RLS policies for exact location tables
CREATE OR REPLACE FUNCTION public.can_see_job_location(p_job_id uuid)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_viewer_id uuid;
BEGIN
    v_viewer_id := (SELECT auth.uid());
    IF v_viewer_id IS NULL OR p_job_id IS NULL THEN
        RETURN false;
    END IF;

    IF public.is_admin() THEN
        RETURN true;
    END IF;

    RETURN EXISTS (
        SELECT 1
        FROM public.jobs j
        WHERE j.id = p_job_id
          AND (
              j.customer_id = v_viewer_id
              OR (
                  j.assigned_professional_id = v_viewer_id
                  AND j.status IN ('Assigned', 'In progress', 'Completed', 'Disputed')
              )
          )
    );
END;
$$;

COMMENT ON FUNCTION public.can_see_job_location(uuid) IS 'Returns true for the job customer, an admin, or the assigned professional after acceptance.';

REVOKE EXECUTE ON FUNCTION public.can_see_job_location(uuid) FROM public;
REVOKE EXECUTE ON FUNCTION public.can_see_job_location(uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.can_see_job_location(uuid) TO authenticated;

DROP POLICY IF EXISTS "job_locations_select_authorized" ON public.job_locations;
CREATE POLICY "job_locations_select_authorized"
    ON public.job_locations
    FOR SELECT
    TO authenticated
    USING (public.can_see_job_location(job_id));

DROP POLICY IF EXISTS "professional_locations_select_owner_or_admin" ON public.professional_locations;
CREATE POLICY "professional_locations_select_owner_or_admin"
    ON public.professional_locations
    FOR SELECT
    TO authenticated
    USING (
        profile_id = (SELECT auth.uid())
        OR public.is_admin()
    );

-- 9. Admin RPC: job counts per area including zero-count areas
CREATE OR REPLACE FUNCTION public.admin_jobs_by_area(
    p_days int DEFAULT 30
)
RETURNS TABLE (
    area_id bigint,
    area_name text,
    lat numeric(9,6),
    lng numeric(9,6),
    job_count bigint
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'Unauthorized: Only platform administrators can view area demand metrics.'
            USING ERRCODE = '42501';
    END IF;

    IF p_days IS NULL OR p_days < 1 OR p_days > 365 THEN
        RAISE EXCEPTION 'Invalid window: p_days must be between 1 and 365.'
            USING ERRCODE = '22023';
    END IF;

    RETURN QUERY
    SELECT
        a.id AS area_id,
        a.name AS area_name,
        a.lat,
        a.lng,
        count(j.id)::bigint AS job_count
    FROM public.areas a
    LEFT JOIN public.jobs j
        ON j.area_id = a.id
       AND j.created_at >= now() - make_interval(days => p_days)
    GROUP BY a.id, a.name, a.lat, a.lng
    ORDER BY job_count DESC, a.name ASC;
END;
$$;

COMMENT ON FUNCTION public.admin_jobs_by_area(int) IS 'Returns area coordinates and job counts over the last p_days days for administrators, including areas with zero jobs.';

REVOKE EXECUTE ON FUNCTION public.admin_jobs_by_area(int) FROM public;
REVOKE EXECUTE ON FUNCTION public.admin_jobs_by_area(int) FROM anon;
GRANT EXECUTE ON FUNCTION public.admin_jobs_by_area(int) TO authenticated;

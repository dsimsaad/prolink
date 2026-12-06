-- ==============================================================================
-- Migration: 033_public_landing_professionals_rpc.sql
-- Purpose: Provide a privacy-safe SECURITY DEFINER RPC
--          (get_public_landing_professionals) for the public landing page
--          search bar to search approved, non-suspended professionals without
--          exposing any PII (no phone, email, CNIC, father_name, or street address).
-- Order: 33 (run after 032_professional_levels_xp.sql).
-- ==============================================================================

CREATE OR REPLACE FUNCTION public.get_public_landing_professionals()
RETURNS TABLE (
    profile_id uuid,
    full_name text,
    bio text,
    avatar_url text,
    years_experience integer,
    availability text,
    verified boolean,
    rating_count integer,
    avg_rating numeric(4,2),
    level integer,
    category_names text[],
    skill_tags text[],
    area_names text[]
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT
        pp.profile_id,
        COALESCE(NULLIF(TRIM(p.full_name), ''), 'Professional')::text AS full_name,
        pp.bio,
        NULLIF(TRIM(COALESCE(pg_catalog.to_jsonb(pp) ->> 'avatar_url', '')), '')::text AS avatar_url,
        COALESCE(pp.years_experience, 0)::integer AS years_experience,
        COALESCE(pp.availability, 'available')::text AS availability,
        COALESCE(pp.verified, false) AS verified,
        COALESCE(pp.rating_count, 0)::integer AS rating_count,
        CASE
            WHEN COALESCE(pp.rating_count, 0) > 0 AND pp.rating_sum IS NOT NULL
                THEN ROUND(LEAST(5.0, GREATEST(1.0, pp.rating_sum::numeric / pp.rating_count)), 2)
            ELSE pp.avg_rating_bayes::numeric(4,2)
        END AS avg_rating,
        GREATEST(1, COALESCE(NULLIF(pg_catalog.to_jsonb(pp) ->> 'level', '')::integer, 1))::integer AS level,
        COALESCE(cat_agg.category_names, ARRAY[]::text[]) AS category_names,
        COALESCE(tag_agg.skill_tags, ARRAY[]::text[]) AS skill_tags,
        COALESCE(area_agg.area_names, ARRAY[]::text[]) AS area_names
    FROM public.professional_profiles pp
    JOIN public.profiles p ON p.id = pp.profile_id
    LEFT JOIN LATERAL (
        SELECT array_agg(DISTINCT c.name ORDER BY c.name) AS category_names
        FROM public.professional_skills ps
        JOIN public.categories c ON c.id = ps.category_id
        WHERE ps.professional_id = pp.profile_id
          AND c.is_active = true
    ) cat_agg ON true
    LEFT JOIN LATERAL (
        SELECT array_agg(DISTINCT TRIM(tag_val) ORDER BY TRIM(tag_val)) AS skill_tags
        FROM public.professional_skills ps
        CROSS JOIN LATERAL unnest(COALESCE(ps.skill_tags, ARRAY[]::text[])) AS tag_val
        WHERE ps.professional_id = pp.profile_id
          AND NULLIF(TRIM(tag_val), '') IS NOT NULL
    ) tag_agg ON true
    LEFT JOIN LATERAL (
        SELECT array_agg(DISTINCT a.name ORDER BY a.name) AS area_names
        FROM public.professional_areas pa
        JOIN public.areas a ON a.id = pa.area_id
        WHERE pa.professional_id = pp.profile_id
    ) area_agg ON true
    WHERE COALESCE(
              pg_catalog.to_jsonb(pp) ->> 'status',
              CASE WHEN COALESCE(pp.verified, false) THEN 'approved' ELSE '' END
          ) = 'approved'
      AND COALESCE((pg_catalog.to_jsonb(p) ->> 'is_suspended')::boolean, false) = false;
$$;

COMMENT ON FUNCTION public.get_public_landing_professionals() IS
    'Returns non-PII public directory records for approved, non-suspended professionals for landing page search.';

REVOKE EXECUTE ON FUNCTION public.get_public_landing_professionals() FROM public;
GRANT EXECUTE ON FUNCTION public.get_public_landing_professionals() TO anon, authenticated;

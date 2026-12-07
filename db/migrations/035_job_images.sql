-- ==============================================================================
-- Migration: 035_job_images.sql
-- Purpose: Add up-to-3 problem photo metadata storage (`public.jobs.images`)
--          plus private Supabase Storage bucket `job-images` and RLS policies
--          so customers can attach photos when posting/editing jobs and
--          eligible professionals / admins can inspect them.
-- Run order: 35 (run after migration 034).
-- ==============================================================================

-- 1. Add images jsonb column to public.jobs (max 3 entries)
ALTER TABLE public.jobs
    ADD COLUMN IF NOT EXISTS images jsonb NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE public.jobs
    DROP CONSTRAINT IF EXISTS chk_jobs_images_array;

ALTER TABLE public.jobs
    ADD CONSTRAINT chk_jobs_images_array
        CHECK (jsonb_typeof(images) = 'array' AND jsonb_array_length(images) <= 3);

COMMENT ON COLUMN public.jobs.images IS
    'Up to 3 customer-uploaded problem photo metadata objects stored in the private job-images bucket.';

-- 2. Private Storage bucket for job problem photos (5 MB max, JPEG/PNG/WebP)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
    'job-images',
    'job-images',
    false,
    5242880,
    ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO NOTHING;

-- 3. Authorization helper for reading job-images objects
CREATE OR REPLACE FUNCTION public.can_see_job_image(
    p_object_name text
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT CASE
        WHEN (SELECT auth.uid()) IS NULL
             OR p_object_name IS NULL
             OR position('..' IN p_object_name) > 0 THEN false
        WHEN split_part(p_object_name, '/', 1) = (SELECT auth.uid())::text THEN true
        WHEN public.is_admin() THEN true
        WHEN public.is_approved_professional((SELECT auth.uid())) THEN EXISTS (
            SELECT 1
            FROM public.jobs j
            WHERE j.customer_id::text = split_part(p_object_name, '/', 1)
              AND EXISTS (
                  SELECT 1
                  FROM jsonb_array_elements(j.images) elem
                  WHERE elem->>'path' = p_object_name
              )
              AND (
                  (
                      j.status IN ('Open', 'Offers received')
                      AND j.customer_id <> (SELECT auth.uid())
                      AND (
                          j.target_professional_id IS NULL
                          OR j.target_professional_id = (SELECT auth.uid())
                      )
                  )
                  OR j.assigned_professional_id = (SELECT auth.uid())
              )
        )
        ELSE false
    END;
$$;

COMMENT ON FUNCTION public.can_see_job_image(text) IS
    'Authorizes reading a job-images object for the customer owner, admins, assigned professionals, or approved professionals viewing open opportunities (respecting direct requests).';

-- 4. Storage RLS policies on storage.objects for job-images
DROP POLICY IF EXISTS "job_images_insert_owner" ON storage.objects;
CREATE POLICY "job_images_insert_owner"
    ON storage.objects
    FOR INSERT
    TO authenticated
    WITH CHECK (
        bucket_id = 'job-images'
        AND position('..' IN name) = 0
        AND split_part(name, '/', 1) = (SELECT auth.uid())::text
    );

DROP POLICY IF EXISTS "job_images_select_authorized" ON storage.objects;
CREATE POLICY "job_images_select_authorized"
    ON storage.objects
    FOR SELECT
    TO authenticated
    USING (
        bucket_id = 'job-images'
        AND public.can_see_job_image(name)
    );

DROP POLICY IF EXISTS "job_images_delete_owner" ON storage.objects;
CREATE POLICY "job_images_delete_owner"
    ON storage.objects
    FOR DELETE
    TO authenticated
    USING (
        bucket_id = 'job-images'
        AND split_part(name, '/', 1) = (SELECT auth.uid())::text
    );

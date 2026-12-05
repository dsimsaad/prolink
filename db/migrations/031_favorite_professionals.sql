-- ==============================================================================
-- Migration: 031_favorite_professionals.sql
-- Purpose: Allow customers to bookmark/save their favorite local professionals
--          for quick re-hiring from the Favorite Professionals page.
-- Run order: 31 (run after 030_profile_preferences.sql).
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.favorite_professionals (
    customer_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    professional_id uuid NOT NULL REFERENCES public.professional_profiles(profile_id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (customer_id, professional_id),
    CONSTRAINT chk_favorite_professionals_no_self CHECK (customer_id <> professional_id)
);

COMMENT ON TABLE public.favorite_professionals IS
    'Customer-saved favorite professionals for quick repeat hiring.';

CREATE INDEX IF NOT EXISTS idx_favorite_professionals_customer_created
    ON public.favorite_professionals (customer_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_favorite_professionals_professional
    ON public.favorite_professionals (professional_id);

ALTER TABLE public.favorite_professionals ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "favorite_professionals_select_own" ON public.favorite_professionals;
CREATE POLICY "favorite_professionals_select_own"
    ON public.favorite_professionals
    FOR SELECT
    TO authenticated
    USING (customer_id = auth.uid());

DROP POLICY IF EXISTS "favorite_professionals_insert_own" ON public.favorite_professionals;
CREATE POLICY "favorite_professionals_insert_own"
    ON public.favorite_professionals
    FOR INSERT
    TO authenticated
    WITH CHECK (
        customer_id = auth.uid()
        AND customer_id <> professional_id
    );

DROP POLICY IF EXISTS "favorite_professionals_delete_own" ON public.favorite_professionals;
CREATE POLICY "favorite_professionals_delete_own"
    ON public.favorite_professionals
    FOR DELETE
    TO authenticated
    USING (customer_id = auth.uid());

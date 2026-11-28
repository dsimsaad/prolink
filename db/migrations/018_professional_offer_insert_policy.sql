-- Migration: 018_professional_offer_insert_policy.sql
-- Purpose: Allow approved, non-suspended professionals to insert pending offers on open jobs
--          directly under RLS when the C# Core Engine is offline.
-- Run order: 18 (run after migrations 001 through 017).

DROP POLICY IF EXISTS "offers_insert_pro" ON public.offers;
CREATE POLICY "offers_insert_pro"
    ON public.offers
    FOR INSERT
    TO authenticated
    WITH CHECK (
        professional_id = (SELECT auth.uid())
        AND status = 'pending'
        AND EXISTS (
            SELECT 1
            FROM public.professional_profiles pp
            JOIN public.profiles p ON p.id = pp.profile_id
            WHERE pp.profile_id = (SELECT auth.uid())
              AND pp.status = 'approved'
              AND p.is_suspended = false
        )
    );

COMMENT ON POLICY "offers_insert_pro" ON public.offers IS
    'Allows approved professionals to submit pending offers under their own ID.';

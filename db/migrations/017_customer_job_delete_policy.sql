-- Migration: 017_customer_job_delete_policy.sql
-- Purpose: Allow authenticated customers to delete their own unconfirmed or closed jobs
--          (Draft, Open, Offers received, Cancelled, Expired) directly under RLS.
-- Run order: 17 (run after migrations 001 through 016).

DROP POLICY IF EXISTS "jobs_delete_customer" ON public.jobs;
CREATE POLICY "jobs_delete_customer"
    ON public.jobs
    FOR DELETE
    TO authenticated
    USING (
        (
            customer_id = (SELECT auth.uid())
            AND status IN ('Draft', 'Open', 'Offers received', 'Cancelled', 'Expired')
        )
        OR public.is_admin()
    );

COMMENT ON POLICY "jobs_delete_customer" ON public.jobs IS
    'Allows customers to delete their own unconfirmed or closed jobs.';

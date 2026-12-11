-- CLEANUP SCRIPT FOR: db/seed/007_msaad_demo_showcase.sql
-- Removes ONLY the showcase demo records (UUID prefix e7*) created for msaad.profile@gmail.com.

BEGIN;

DELETE FROM public.reviews       WHERE id::text LIKE 'e7500000-0000-4000-8000-%';
DELETE FROM public.conversations WHERE id::text LIKE 'e7400000-0000-4000-8000-%';
DELETE FROM public.offers        WHERE id::text LIKE 'e7300000-0000-4000-8000-%';
DELETE FROM public.job_events    WHERE id::text LIKE 'e7200000-0000-4000-8000-%';
DELETE FROM public.jobs          WHERE id::text LIKE 'e7100000-0000-4000-8000-%';

COMMIT;

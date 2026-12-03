-- ==============================================================================
-- Cleanup: 995_remove_pakistani_professionals_data.sql
-- Purpose: Remove only the 36 Pakistani professional records created by
--          db/seed/006_pakistani_professionals_data.sql (UUID prefix e0000000-0000-4000-8000-).
-- ==============================================================================

BEGIN;

DELETE FROM public.professional_skills
WHERE professional_id::text LIKE 'e0000000-0000-4000-8000-%';

DELETE FROM public.professional_areas
WHERE professional_id::text LIKE 'e0000000-0000-4000-8000-%';

DELETE FROM public.professional_profiles
WHERE profile_id::text LIKE 'e0000000-0000-4000-8000-%';

DELETE FROM public.contact_details
WHERE profile_id::text LIKE 'e0000000-0000-4000-8000-%';

DELETE FROM public.profiles
WHERE id::text LIKE 'e0000000-0000-4000-8000-%';

DELETE FROM auth.users
WHERE id::text LIKE 'e0000000-0000-4000-8000-%';

COMMIT;

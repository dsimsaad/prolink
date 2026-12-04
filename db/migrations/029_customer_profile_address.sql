-- ==============================================================================
-- Migration: 029_customer_profile_address.sql
-- Purpose: Add shared `address` column on public.profiles so customer profile
--          completeness (gender, phoneNumber, address) can be strictly enforced
--          on both the C# API and Supabase for customer-only and dual-role users.
-- Run order: 29 (run after migrations 001 through 028).
--
-- DRAFT FOR HUMAN REVIEW BEFORE RUNNING IN SUPABASE SQL EDITOR.
-- ==============================================================================

ALTER TABLE public.profiles
    ADD COLUMN IF NOT EXISTS address text;

ALTER TABLE public.profiles
    DROP CONSTRAINT IF EXISTS chk_profiles_address_len;

ALTER TABLE public.profiles
    ADD CONSTRAINT chk_profiles_address_len CHECK (
        address IS NULL OR length(btrim(address)) <= 500
    );

COMMENT ON COLUMN public.profiles.address IS
    'Shared residential/street address for the user across Customer (Hire) and Professional (Work) portals.';

-- Backfill from professional_profiles.residential_address where already provided
UPDATE public.profiles p
SET address = btrim(pp.residential_address)
FROM public.professional_profiles pp
WHERE pp.profile_id = p.id
  AND (p.address IS NULL OR length(btrim(p.address)) = 0)
  AND pp.residential_address IS NOT NULL
  AND length(btrim(pp.residential_address)) >= 3;

-- Backfill from auth.users.raw_user_meta_data->>'address' where present
UPDATE public.profiles p
SET address = btrim(u.raw_user_meta_data->>'address')
FROM auth.users u
WHERE u.id = p.id
  AND (p.address IS NULL OR length(btrim(p.address)) = 0)
  AND u.raw_user_meta_data->>'address' IS NOT NULL
  AND length(btrim(u.raw_user_meta_data->>'address')) >= 3;

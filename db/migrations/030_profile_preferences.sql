-- Migration 030: Per-account language and portal mode preferences on public.profiles
-- Allows each user account to retain its own language ('en' | 'ur') and last active
-- portal mode ('hire' | 'work') across sign-outs, browser language switches, and devices.

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS preferred_language text;

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS preferred_mode text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'profiles_preferred_language_check'
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_preferred_language_check
      CHECK (preferred_language IS NULL OR preferred_language IN ('en', 'ur'));
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'profiles_preferred_mode_check'
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_preferred_mode_check
      CHECK (preferred_mode IS NULL OR preferred_mode IN ('hire', 'work'));
  END IF;
END $$;

-- Backfill from auth.users metadata when already present
UPDATE public.profiles p
SET
  preferred_language = COALESCE(
    p.preferred_language,
    CASE
      WHEN u.raw_user_meta_data->>'preferred_language' IN ('en', 'ur')
        THEN u.raw_user_meta_data->>'preferred_language'
      ELSE NULL
    END
  ),
  preferred_mode = COALESCE(
    p.preferred_mode,
    CASE
      WHEN u.raw_user_meta_data->>'preferred_mode' IN ('hire', 'work')
        THEN u.raw_user_meta_data->>'preferred_mode'
      ELSE NULL
    END
  )
FROM auth.users u
WHERE u.id = p.id
  AND (
    (p.preferred_language IS NULL AND u.raw_user_meta_data->>'preferred_language' IN ('en', 'ur'))
    OR (p.preferred_mode IS NULL AND u.raw_user_meta_data->>'preferred_mode' IN ('hire', 'work'))
  );

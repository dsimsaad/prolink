# ProLink Public & Auth Pages

## Implemented Routes

- `/`: Marketing landing page (`src/components/prolink/landing-page.tsx`).
- `/how-it-works`: Platform walkthrough page.
- `/contact` (`/contact-us`): Support contact form backed by `POST /api/contact`.
- `/sign-in` & `/sign-up`: Customer authentication backed by Supabase SSR (`@supabase/ssr`), including Google OAuth and password recovery.
- `/onboarding`: Post-signup profile completion.
- `/become-professional`, `/become-professional/sign-in`, `/become-professional/submitted`: Dedicated professional sign-in and 3-step professional application wizard with map-based base location & service reach.

## Styling & Assets

- `src/app/globals.css`: Shared public and portal tokens, typography (`Inter` via `next/font/google`), and responsive breakpoints.
- `public/images/`: Hero and trade service photography.

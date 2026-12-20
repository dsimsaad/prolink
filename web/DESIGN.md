# ProLink Design System ("Lahore Blue")

This document defines the **Lahore Blue** light-only design system across ProLink's public marketing pages (`/`, `/services`, `/features`, `/about`, `/faqs`, `/contact`, `/privacy-policy`, auth pages, `/become-professional`) and its three unified logged-in portals: Customer (`/dashboard`), Professional (`/pro`), and Admin (`/admin`).

---

## 1. Visual Principles & 60 / 30 / 10 Proportion Rule

- **60% White & Near-White Surfaces**: Crisp white cards, dialogs, top bars, sidebars (`#FFFFFF`), and airy canvas backgrounds (`#F6F8FC` in portals; white & `#F3F6FF` on the public site).
- **30% Neutrals**: Deep navy ink headings (`#0E1B3D` / `#111C38`), slate-navy body/muted copy (`#2B3A5A` / `#56637F`), soft tinted section washes (`#F3F6FF`, `#FFF9EE`, `#FFF4F1`), and hairline borders (`#E1E7F5` / `#E1E7F2`).
- **10% Brand & Accent**: Cobalt primary (`#2043C4`) for primary buttons, links, active nav states, selected map pins/coverage, and chart series 1; coral (`#FF6A55`) for warm editorial accents, hero framing, card/section bars, chart series 2, and pro base pins; saffron (`#F5A524`) for hero underline, chart series 3, and highlights.
- **Dashboards stay calmer than the public site**: Flat white cards, one cobalt primary, zero gradients, and soft tints only for service categories and semantic status chips.

### Accent Usage Guardrails (Saffron & Coral)
- **Saffron (`#F5A524`, `--accent`)**:
  - **May be used for**: Hero single-word highlighter underline, celebration confetti, chart series 2 (`--chart-2` `#E39A12`), approximate map circle fill, saffron category tile tint (`#FFF1D6` / `#8A5200`), and urgent/accent pills paired with **navy ink (`#0E1B3D`)** or dark accent ink (`--accent-ink` `#AD4F08` / `--accent-text` `#7A4A00`).
  - **May NOT be used for**: Small text directly on white or light tints (fails WCAG contrast), primary CTA buttons, or error states.
- **Coral (`#FF6A55`, `--secondary`)**:
  - **May be used for**: Editorial page-header & card accent bars, active sidebar dot, hero offset framing & eyebrow pills, chart series 2 (`--chart-2` `#FF6A55`), celebration confetti, coral category tile tint (`#FFEAE6` / `#B83220`), pro base map pin, and soft blush section backgrounds (`#FFF4F1`), always with **navy ink (`#0E1B3D`)** on solid coral fills or `--secondary-ink` (`#B83220`) on light surfaces.
  - **May NOT be used for**: Error states, destructive actions, unread badges, or status chips (use `--danger` `#B3261E` exclusively for errors/unread/destructive states), and never in a gradient paired with blue.

### Gradient & Motion Rules
- **Gradients stay on the public landing page (and auth visual side panel) only**:
  - Hero background: gentle vertical wash `linear-gradient(180deg, var(--surface-tint) 0%, var(--surface-white) 100%)`.
  - Landing CTA bands (`.closing-cta`, `.pro-cta`) & `.auth-visual-panel`: `linear-gradient(135deg, var(--brand-deep) 0%, var(--brand) 100%)` with an optional soft `--brand-highlight` radial glow and pure white text (`--on-dark`).
  - **Never** create gradients on logged-in dashboards, subpage heroes/banners, or cards.
  - **Never** create purple/indigo gradients or any gradient passing from blue to coral/pink (which interpolates through purple).
- **Forbidden UI patterns**: No hover scale effects (`transform: scale(...)` on `:hover`), no glassmorphism (`backdrop-blur`), no rainbow KPI icon rows, no sparkle/star icons (except real review ratings), no emoji in UI chrome, no nested cards, and no duplicate CTAs.

### Motion System (Brand Preloader & Text Reveals)
Motion tokens live in `web/src/styles/motion.css` (imported by `web/src/app/globals.css`): durations `150ms`, `250ms`, `300ms`, `400ms`, `500ms`, `600ms` (`--motion-duration-*`), and easings `--motion-ease-emphasized-decelerate: cubic-bezier(0.05, 0.7, 0.1, 1)`, `--motion-ease-emphasized-accelerate: cubic-bezier(0.3, 0, 0.8, 0.15)`, and `--motion-ease-standard: cubic-bezier(0.2, 0, 0, 1)`. All motion uses `transform` and `opacity` only, with zero infinite loops.

- **Brand Preloader (`web/src/components/intro/`)**:
  - **Allowed routes**: First hard page load of a browser session on `/`, `/services`, `/features`, `/about`, `/faqs`, `/contact`, and `/privacy-policy` only.
  - **Skip conditions**: Skipped automatically when `sessionStorage["prolink:intro-seen"]` is set, on `reload` or `back_forward` navigation, on hash-only URLs, when `prefers-reduced-motion: reduce` is active, when `navigator.connection.saveData === true`, when JavaScript is disabled (`<noscript>` + default `display: none`), or on any non-allowed route (dashboards, auth, wizard, chat, error/API routes). Dev-only `?intro=1` override is stripped from production builds.
  - **Timeline**: `0–300ms` white logo fades in (`scale 0.96 -> 1`); `100–800ms` 3px accent progress bar fills (`160px` wide); exit starts at the first moment after both `>= 600ms` elapsed AND (`window.load` OR `1200ms` cap), translating the curved-bottom panel up `100%` over `500ms` (`emphasized-accelerate`) while the logo fades up `16px` (~1.3s total max). A `2.2s` pure-CSS failsafe guarantees the overlay can never remain on screen if JS fails.
  - **No scroll lock**: The fixed overlay never locks scroll (`overflow: hidden` is not used) and keeps CLS at `0`.
- **Text & Block Reveals (`web/src/components/motion/`)**:
  - **Modes & limits**: `RevealText` supports `mode="words"` (word-clipped rise `105% -> 0` over `600ms`, `40ms` per-word stagger capped so headings finish within `900ms`; auto-falls back to `block` for strings `> 120` chars) and `mode="block"` (fade + `12px` rise over `500ms`). `RevealGroup` staggers sibling blocks by `60–80ms` for at most `6` items (remaining items appear together).
  - **Triggering & once-only**: Above-the-fold hero copy uses CSS-only `trigger="intro"` synchronized with `html[data-intro="done"]` / `html[data-intro="off"]` (zero hydration delay for LCP). Below-the-fold content uses `trigger="view"` backed by one shared `IntersectionObserver` (`threshold: 0`, `rootMargin: 120px 0px 180px 0px`), animating once and immediately unobserving, with per-batch delay normalization and a `2.5s` post-load safety reveal. Initial hidden states apply only when `html.js` is present; `@media (scripting: none)`, `@media print`, `prefers-reduced-motion: reduce`, and `Save-Data` show all text immediately.
  - **Urdu & RTL**: Word-clipping wrappers use `padding-block: 0.14em; margin-block: -0.14em` so tall ascenders/descenders and Urdu/Arabic glyphs are never clipped; stagger follows reading order (right-to-left in Urdu); the hero highlighter underline uses logical `inset-inline: 0` with `transform-origin: 100% 50%` in `dir="rtl"`. Toggling English/Urdu sets `html[data-reveal="skip"]` for `1s` so text does not re-animate.
  - **Excluded areas**: Never applied inside `/dashboard/*`, `/pro/*`, `/admin/*`, in-app chat, `/become-professional` wizard, dialogs, tables, form inputs, dynamically updating text, privacy policy legal body copy, footer, or 404/error pages.

---

## 2. Design Tokens & Verified WCAG AA Contrast

All design tokens live in `:root`, `@theme inline`, `.portal-root`, and `.chat-root` in `web/src/app/globals.css`. Components must reference CSS custom properties (`var(--...)`) and must not hard-code hex or `rgb()`/`rgba()` values. Contrast ratios are verified automatically via `node web/scripts/check-contrast.mjs` (`>= 4.5:1` normal text, `>= 3.0:1` UI borders & icons).

### Primary Brand (Cobalt)
| Token | Value | Role / Verified Contrast |
|---|---|---|
| `--brand` / `--primary` | `#2043C4` | Primary buttons, links, active nav, map pins (`7.89:1` white on brand; `7.89:1` on white; `6.80:1` on `--brand-soft`) |
| `--brand-hover` / `--primary-hover` | `#1A37A0` | Primary hover (`10.01:1` white on hover) |
| `--brand-deep` | `#142B7E` | Gradient band start, subpage CTA banners, M3 primary container ink (`12.53:1` white on deep) |
| `--brand-active` | `#10236A` | Pressed primary state (`14.28:1` white on active) |
| `--brand-highlight` | `#4F7BF2` | Focus rings & icon highlights on dark surfaces only (`4.38:1` on `--ink`, non-text use) |
| `--brand-soft` / `--primary-soft` | `#E8EEFF` | Active nav fills, hero offset shape, step pill backgrounds, `::selection` |
| `--brand-soft-border` | `#C9D6FB` | Soft brand pill borders & step connectors |

### Accents (Saffron & Coral)
| Token | Value | Role / Verified Contrast |
|---|---|---|
| `--accent` | `#F5A524` | Saffron fills, hero underline, confetti (`8.28:1` `--ink` on saffron) |
| `--accent-ink` | `#AD4F08` | Accent text on white (`5.39:1`) and on `--accent-soft` (`4.82:1`) *(adjusted minimally from `#B45309` for `>= 4.5:1` on soft)* |
| `--accent-badge-fg` | `#8A3B0C` | Pill badge ink on `--accent-soft` (`6.94:1`) |
| `--accent-soft` / `--accent-border` | `#FFF1D6` / `#F9D58A` | Soft saffron fill & hairline border |
| `--accent-dash` / `--accent-text` / `--accent-soft-dash` | `#D98E04` / `#7A4A00` / `#FFF3DB` | Portal accent markers (`7.48:1` on white; `6.80:1` on soft) |
| `--secondary` | `#FF6A55` | Coral fills, editorial accents, chart series 2 (`5.66:1` `--ink` on coral) |
| `--secondary-deep` / `--secondary-ink` | `#B83220` | Coral text on white (`5.80:1`) and `--secondary-soft` (`5.04:1`) |
| `--secondary-soft` / `--secondary-border` | `#FFEAE6` / `#FFC4BA` | Soft coral fill & border |

### Surfaces, Lines & Neutrals
| Token | Value | Role / Verified Contrast |
|---|---|---|
| `--surface-white` / `--surface` / `--sidebar-bg` | `#FFFFFF` | Primary cards, dialogs, top bar, sidebar |
| `--surface-tint` (`--tint`) | `#F3F6FF` | Public hero wash & tinted sections |
| `--surface-cream` | `#FFF9EE` | Alternating warm cream public section |
| `--surface-blush` | `#FFF4F1` | Alternating soft blush public section |
| `--bg` | `#F6F8FC` | Logged-in portal canvas |
| `--surface-muted` | `#EEF2FA` | Hover states, table headers, disabled inputs |
| `--border` / `--border-dash` | `#E1E7F5` / `#E1E7F2` | Hairline dividers & card borders |
| `--border-strong` | `#818DAA` | Interactive/focused control borders (`3.32:1` on white; `3.12:1` on `--bg`) *(adjusted minimally from `#8793B0` for `>= 3.0:1` on `--bg`)* |
| `--ink` | `#0E1B3D` | Public headings & dark footer background (`16.90:1` on white; `>= 15.64:1` on all tints) |
| `--body` | `#2B3A5A` | Public body copy (`11.32:1` on white; `>= 10.48:1` on all tints) |
| `--muted` / `--text-muted` | `#56637F` | Secondary & helper text (`6.02:1` on white; `>= 5.37:1` on all tints & muted surfaces) |
| `--text` | `#111C38` | Portal primary text (`16.84:1` on white; `15.84:1` on `--bg`; `15.01:1` on `--surface-muted`) |
| `--text-placeholder` | `#626F8A` | Input placeholder text (`5.05:1` on white; `4.75:1` on `--bg`) *(adjusted minimally from `#66738F` for `>= 4.5:1` on `--bg`)* |
| `--on-dark` / `--on-dark-muted` / `--footer-fg` | `#FFFFFF` / `#E3EAFF` / `#BFC9E6` | Text on footer `--ink` (`16.90:1` / `14.06:1` / `10.23:1`) and landing gradient bands (`>= 6.57:1` at `#2043C4` end, `>= 10.43:1` at `#142B7E` end) |

### Semantic Status & Charts (Status Chips Always Include a Text Label)
| Token | Value | Soft Fill | Verified Contrast (on Soft / on White) |
|---|---|---|---|
| `--info` (aliases `--brand`) | `#2043C4` | `#E8EEFF` (`--brand-soft`) | `6.80:1` / `7.89:1` |
| `--success` / `--success-fg` | `#19733F` | `#E3F4EA` (`--success-soft`) | `5.16:1` / `5.89:1` *(adjusted minimally from `#1E8449` for `>= 4.5:1` on soft)* |
| `--warning` / `--warning-fg` | `#945700` | `#FFF3DB` (`--warning-soft`) | `5.27:1` / `5.80:1` *(adjusted minimally from `#B26A00` for `>= 4.5:1` on both)* |
| `--danger` / `--danger-fg` | `#B3261E` | `#FDECEA` (`--danger-soft`) | `5.72:1` / `6.54:1` |
| `--neutral` | `#46536E` | `#EEF2FA` (`--neutral-soft`) | `6.87:1` / `7.71:1` |
| `--chart-1` / `--chart-2` / `--chart-3` | `#2043C4` / `#FF6A55` / `#E39A12` | — | At most 3 chart series (cobalt, coral, saffron-amber) |

### Category Tile Tints (5 Tints, Cycled in Category Order)
| Tile Token Pair | Background | Ink | Contrast |
|---|---|---|---|
| `--tile-cobalt-bg` / `--tile-cobalt-fg` | `#E8EEFF` | `#1A37A0` | `8.63:1` |
| `--tile-saffron-bg` / `--tile-saffron-fg` | `#FFF1D6` | `#8A5200` | `5.72:1` |
| `--tile-coral-bg` / `--tile-coral-fg` | `#FFEAE6` | `#B83220` | `5.04:1` |
| `--tile-sky-bg` / `--tile-sky-fg` | `#E7F3FD` | `#0B5A8C` | `6.53:1` |
| `--tile-sage-bg` / `--tile-sage-fg` | `#E5F5EA` | `#17653A` | `6.28:1` |

### Typography, Radii, Elevation & Focus
- **Fonts**: `Inter` (`--font-sans`) for English and `IBM Plex Sans Arabic` (`--font-urdu`) for Urdu RTL. Numeric cells and stats use `tabular-nums`.
- **Global Controls**: `color-scheme: light`, `::selection` (`--brand-soft` bg / `--ink` text), `caret-color: var(--primary)`, `accent-color: var(--primary)`.
- **Focus Ring**: `2px solid var(--brand)` with `2px` offset on light surfaces; `2px solid var(--brand-highlight)` with `2px` offset on dark/gradient surfaces.
- **Radii**: `rounded-full` for buttons, pills, nav items, and segmented controls; `--radius-control` (`8px`), `--radius-surface` (`12px`), `--radius-dialog` (`16px`), public cards (`20px–28px`).

---

## 3. Unified AppShell & Component Architecture

All three logged-in portals (`/dashboard`, `/pro`, `/admin`) share one `AppShell` (`web/src/components/shell/app-shell.tsx`), `Sidebar`, `TopBar`, and `PageHeader` configured by `PORTAL_CONFIGS` (`portal-config.ts`), differing only in navigation items and role-specific top-bar controls.
- **Single source for status chips**: `web/src/components/ui/status-chip.tsx` maps every job, offer, application, report, and dispute status to `--info`, `--success`, `--warning`, `--danger`, or `--neutral` with both dot and text label.
- **In-app chat (`.chat-root`)**: Scopes Material Design 3 color role aliases (`--md-primary`, `--md-on-primary`, `--md-primary-container`, `--md-on-primary-container: var(--brand-deep)`, `--md-surface`, `--md-surface-container`, `--md-surface-container-high`, `--md-outline`, `--md-outline-variant`, `--md-error`, `--md-error-container`, `--md-on-surface`, `--md-on-surface-variant`) directly onto the semantic tokens above.

---

## 4. Theme Change Log (Forest Green -> Lahore Blue)

| Role | Old Token & Value | New Token & Value |
|---|---|---|
| Primary Brand | `--forest` / `--primary` `#0F6B3E` | `--brand` / `--primary` `#2043C4` |
| Brand Hover | `--forest-hover` / `--primary-hover` `#0B5632` | `--brand-hover` / `--primary-hover` `#1A37A0` |
| Brand Deep / Active | `--forest-deep` `#0A4F30` / `--forest-active` `#084626` | `--brand-deep` `#142B7E` / `--brand-active` `#10236A` |
| Brand Highlight | `--leaf` `#2FAE60` | `--brand-highlight` `#4F7BF2` |
| Brand Soft / Border | `--mint` `#E6F4EA` / `--mint-border` `#C5E6D0` | `--brand-soft` `#E8EEFF` / `--brand-soft-border` `#C9D6FB` |
| Warm Accent | `--accent` / `--gold` `#D97706` | `--accent` `#F5A524` (`--gold` removed) |
| Accent Ink / Badge / Soft | `#B45309` / `#9A3412` / `#FFEDD5` / `#FED7AA` | `#AD4F08` / `#8A3B0C` / `#FFF1D6` / `#F9D58A` |
| Secondary | `--secondary` `#0D9488` (teal) | `--secondary` `#F26B5B` (coral) |
| Secondary Deep / Ink / Soft / Border | `#0B5D5E` / `#0F5E59` / `#DFF7F5` / `#B2EBE6` | `#9C2F23` / `#B3382B` / `#FFE8E4` / `#FBC8C0` |
| Public Section Tints | `--surface-mint` `#F1FAF4` / `--surface-cream` `#FDF8EF` / `--surface-sky` `#F0F9FB` | `--surface-tint` `#F3F6FF` / `--surface-cream` `#FFF9EE` / `--surface-blush` `#FFF4F1` |
| Public Ink / Body / Muted | `#0C2A1B` / `#2D3F35` / `#4E6357` | `#0E1B3D` / `#2B3A5A` / `#56637F` |
| Footer / Dark Text | bg `#0C2A1B`, `--on-dark-muted` `#E2F5EC`, `--footer-fg` `#C3D5CA` | bg `#0E1B3D`, `--on-dark-muted` `#E3EAFF`, `--footer-fg` `#BFC9E6` |
| Portal Canvas / Muted / Borders | `#F5F7F4` / `#EEF2EC` / `#E1E6DE` / `#87968D` | `#F6F8FC` / `#EEF2FA` / `#E1E7F2` / `#818DAA` |
| Portal Text / Muted / Placeholder | `#17221B` / `#55655B` / `#617268` | `#111C38` / `#56637F` / `#626F8A` |
| Portal Accent / Charts | `--accent-dash` `#B8730E`, `--chart-1` `#0F6B3E`, `--chart-2` `#B8730E` | `--accent-dash` `#D98E04`, `--chart-1` `#2043C4`, `--chart-2` `#E39A12` |
| Status (Success / Warning / Danger / Info) | `#0F6E5C` / `#8A5B00` / `#B42318` / `#2563A6` | `#19733F` / `#945700` / `#B3261E` / `#2043C4` |

---

## 5. Trying Another Palette

1. Edit only the token values inside `:root` (and `.portal-root` if needed) in `web/src/app/globals.css`, plus `viewport.themeColor` in `web/src/app/layout.tsx`.
2. Because `.chat-root` maps all Material Design 3 `--md-*` role aliases directly onto `--primary`, `--brand-deep`, `--primary-soft`, `--surface`, `--bg`, `--surface-muted`, `--border`, `--danger`, and `--text`, updating `:root` automatically updates the M3 chat theme (if an external Material 3 generator script is later added, update its seed color to match `--brand`, regenerate `m3-theme.generated.css`, and pin `--md-sys-color-primary` to `--brand`).
3. Re-run `node web/scripts/check-contrast.mjs` to verify every text pair passes `>= 4.5:1` and every UI border/icon pair passes `>= 3.0:1`.
4. To recolor the PNG logos and favicons for a new brand hue, adjust `TARGET_RGB` / `TARGET_HUE` in `web/scripts/recolor-logo.py` and run it from an isolated temporary virtualenv against the preserved originals in `web/public/images/brand-original/`.

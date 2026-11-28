# ProLink Dashboard Design System

This document defines the unified design system for ProLink's three logged-in portals: Customer (`/dashboard`), Professional (`/pro`), and Admin (`/admin`). Public marketing pages (`/`, `/sign-in`, `/sign-up`, `/become-professional`) intentionally retain the expressive landing visual style and are outside this system.

---

## 1. Design Tokens & Contrast

All dashboard colors, radii, spacing helpers, and shadows live in `web/src/app/globals.css` inside `:root` and `.portal-root` (which maps `--border`, `--accent`, and `--accent-soft` cleanly so landing tokens are never disturbed). Components must reference CSS custom properties and must not hard-code hex or `rgb()` values.

### Surfaces & Lines
| Token | Value | Role |
|---|---|---|
| `--bg` | `#F5F7F4` | Page canvas |
| `--surface` | `#FFFFFF` | Cards, tables, dialogs, top bar, sidebar |
| `--surface-muted` | `#EEF2EC` | Hover states, table headers, disabled fields |
| `--border` (via `--border-dash`) | `#E1E6DE` | Hairline borders and dividers |
| `--border-strong` | `#87968D` | Focused/interactive control borders (`3.10:1` on white) |

### Typography & Hierarchy
Font family: `Inter` (`--font-sans` via `next/font/google`). Numeric cells, stat cards, and chart values use `tabular-nums`. Sentence case is used across headings, tabs, chips, and buttons.

| Token / Scale | Value / Size | Verified AA Contrast |
|---|---|---|
| `--text` | `#17221B` | `16.39:1` on `--surface`, `15.22:1` on `--bg` |
| `--text-muted` | `#55655B` | `6.18:1` on `--surface`, `5.74:1` on `--bg` |
| `--text-placeholder` | `#617268` | `5.10:1` on `--surface` |
| Page title (`h1`) | `24px`, `font-semibold` | — |
| Section / Card title (`h2`) | `16px`, `font-semibold` | — |
| Body / table text | `14px` (`15px` for long copy) | — |
| Helper / meta text | `13px` / `12px` muted | — |

### Brand, Accent & Semantic Status
| Token | Value | Purpose / Contrast |
|---|---|---|
| `--primary` | `#0F6B3E` | Landing brand green (`6.58:1` white on primary) |
| `--primary-hover` | `#0B5632` | Primary hover (`8.78:1` white on hover) |
| `--primary-soft` | `#E6F0E9` | Active nav fill (`5.64:1` `--primary` on soft) |
| `--accent` / `--accent-text` / `--accent-soft` | `#B8730E` / `#855200` / `#FBF1DC` | Urgent markers & max 1 page highlight (`5.84:1`) |
| `--info` / `--info-soft` | `#2563A6` / `#E6EEF8` | Informational & open/pending (`5.26:1`) |
| `--success` / `--success-soft` | `#0F6E5C` / `#E3F4EE` | Distinct teal-green success (`5.42:1`, never confused with `--primary`) |
| `--warning` / `--warning-soft` | `#8A5B00` / `#FFF4DB` | In progress / pending review (`5.37:1`) |
| `--danger` / `--danger-soft` | `#B42318` / `#FDECEA` | Disputed / suspended / destructive (`5.75:1`) |
| `--neutral` / `--neutral-soft` | `#3F4E45` / `#EEF2EC` | Draft / closed / rejected (`7.77:1`) |

### Radii, Elevation & Motion
- **Radii**: `rounded-full` (pill / circle) for buttons, icon buttons, sidebar nav items, segmented controls, and menu hover rows; `--radius-control` (`8px`) for text inputs, selects, and chips; `--radius-surface` (`12px`) for cards and tables; `--radius-dialog` (`16px`) for dialogs.
- **Shadows**: Zero shadows on cards and tables; `--shadow-popover` only on menus, popovers, drawers, and `<dialog>` modals.
- **Focus & Motion**: `2px solid var(--primary)` with `2px` offset via `:focus-visible`. Skeleton loaders use `.dash-skeleton` (`animate-pulse`), disabled automatically under `@media (prefers-reduced-motion: reduce)`.

---

## 2. Unified AppShell Architecture

All three portals wrap `AppShell` (`web/src/components/shell/app-shell.tsx`) and `AppShellFrame` supplied only by `PORTAL_CONFIGS` (`web/src/components/shell/portal-config.ts`). There is one `Sidebar` (`sidebar.tsx`), one `TopBar` (`top-bar.tsx`), and one `PageHeader` (`page-header.tsx`). Portals differ only by their navigation configuration and allowed top-bar mode switch.

| Breakpoint | Shell Layout | Content Padding |
|---|---|---|
| Desktop (`>= 1024px`) | `256px` fixed left sidebar + `64px` sticky top bar + independent scrolling `<main>` (`max-w-[1200px]` or `1280px` admin) | `32px` (`lg:px-8 lg:py-8`) |
| Tablet (`640px–1023px`) | `72px` icon rail with tooltips + `64px` top bar | `24px` (`sm:px-6 sm:py-6`) |
| Phone (`< 640px`) | Top bar menu trigger + slide-over `Drawer` + fixed bottom tab bar (max 5 items: 4 destinations + `More`) | `16px` (`px-4 py-4`, `pb-20`) |

Top bar controls: left side holds the mobile menu trigger, the sliding `Hire | Work` segmented switch (customers with approved pro status & pros; hidden for admin), and desktop sub-section label; right side holds the professional availability menu (when in `/pro`), Notifications bell popover (unread `CountBadge` when `> 0`, latest 5 items + link), and User menu (`Avatar`, name/email, Profile, Become a pro link when applicable, Switch portal, Support `mailto:`, Sign out).

---

## 3. Shared Component Catalog (`web/src/components/ui/`)

- **Actions**: `Button`, `ButtonLink`, `IconButton` (`primary`, `secondary`, `ghost`, `danger`; `sm`, `md`, `lg`).
- **Forms**: `FormField`, `Input`, `Textarea`, `Select`, `Checkbox`, `RadioGroup`, `Toggle`, `StickyFormBar`.
- **Surfaces & Data**: `Card`, `CardHeader`, `CardDivider`, `StatCard` (numeric `tabular-nums`, optional 1-line delta/note), `KeyValueList`, `Timeline`, `Progress`.
- **Status & Identity**: `StatusChip` (single portal-wide status map, `24px` height, `6px` dot + label), `UrgentMarker`, `Avatar`, `CountBadge`, `RatingDisplay` (renders `Star` icon only with real review metrics).
- **Navigation & Overlays**: `Tabs`, `SegmentedControl`, `Dialog` (native `<dialog>` with focus restoration), `Drawer`, `Popover`, `ActionMenu`, `ToastProvider` / `useToast`.
- **Feedback & States**: `Skeleton`, `SkeletonCard`, `SkeletonTableRows`, `SkeletonPage`, `EmptyState`, `ErrorState` (includes retry action), `InlineAlert`, `WakingServerAlert`.
- **Tables, Charts & Feeds**: `DataTable` + `Pagination` + `useDebouncedValue`, `BarChart` & `HorizontalBarChart` (accessible inline SVG up to `--chart-1`/`--chart-2`/`--chart-3` plus `<details>` data table), `NotificationRow`, `ConversationRow`.

---

## 4. Standard Page Templates

1. **Overview** (`/dashboard`, `/pro`, `/admin`): `PageHeader` (at most 1 primary CTA), concise `StatCard` strip (3–4 metrics), and up to two priority worklists or a live activity feed.
2. **Filterable List / Table** (`jobs`, `opportunities`, `offers`, `users`, `disputes`, `reports`, `audit`): `PageHeader`, filter bar (`Tabs` / `Select` / search input), unified `DataTable` or dense list `Card` rows with `StatusChip` and single action, `Pagination`, `EmptyState` / `ErrorState`.
3. **Split Detail View** (`/jobs/[id]`, `/opportunities/[id]`, `/admin/disputes/[id]`): Breadcrumb `PageHeader`, main narrative + `Timeline` column (`2fr`) paired with metadata `KeyValueList` / `Card` column (`1fr`).
4. **Messages Workspace** (`/dashboard/messages`, `/pro/messages`): Two-pane conversation inbox (`ConversationRow`) + thread pane (list-or-detail stack on phones).
5. **Create / Edit Form** (`/dashboard/jobs/new`, `profile`): Single-column constrained form `Card` (`max-w-[720px]`), `FormField` labels/hints, and `StickyFormBar` on long forms.

---

## 5. Rules & Theme Customization

- **Forbidden UI patterns**: No gradients, glassmorphism (`backdrop-blur`), neon/heavy shadows, rounded-2xl/3xl card bloat, rainbow stat icon tiles, sparkle/wand/AI motifs, decorative `Star` badges, emoji, exclamation-mark filler copy, uppercase tracked eyebrow labels, cards inside cards, fake search inputs, or duplicate actions (same link/CTA in header and card/sidebar).
- **Changing the palette**: Update only the token values inside `:root` and `.portal-root` in `web/src/app/globals.css`. Keep `--success` visually distinct from `--primary`, re-verify minimum `4.5:1` body text and `3:1` UI border contrast ratios (WCAG AA), and leave component classes untouched.

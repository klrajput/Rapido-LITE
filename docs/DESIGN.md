# Design system — Rapido-lite

The frontend was rebuilt around a small, consistent design system so the rider, captain and admin
experiences look like one product. This is the reference for future screens.

## Brand

| Token | Value | Usage |
|---|---|---|
| `brand` | `#FFD400` (+ 50…900 scale) | primary CTAs, active tabs, captain markers, brand chips |
| `ink` | `#0C0C0C` (`soft #2A2A2A`, `muted #6B6B6B`) | text, dark hero cards, sidebar active state |
| `surface` | `#F6F5F2` (`raised #FFFFFF`, `sunken #EFEDE7`) | page background / cards |
| `line` | `#E7E4DC` | 1px borders and dividers |
| `success` / `danger` / `route` | `#16A34A` / `#DC2626` / `#2563EB` | status, errors, route polyline |

Typography: **Inter Variable** (bundled with `@fontsource-variable/inter`, no external font requests).
Headings `font-black tracking-tight`; micro labels `text-[10px] font-bold uppercase tracking-[0.12em]`.

## Tooling / plugins installed

- `clsx` + `tailwind-merge` → `cn()` helper for conditional, conflict-free class names
- `tailwindcss-animate` → enter/exit animations (`animate-pop-in`, `animate-slide-up`, `animate-pulse-ring`)
- `@tailwindcss/forms` (class strategy) → clean native form controls
- `@fontsource-variable/inter` → self-hosted font (CSP-safe, offline-friendly)
- `framer-motion` → bottom sheets, modals, page transitions (already used by the app)
- `lucide-react` → icon set
- `recharts` → captain earnings chart

## Components (`client/src/components/ui/`)

`Button` (primary/dark/secondary/ghost/danger/success, `sm|md|lg`, `block`, `loading`, icons) ·
`Card` · `Badge` (brand/dark/soft/success/danger/warning/info/outline) · `Field` (label + input + inline
error/hint) · `Segmented` · `Sheet` (mobile bottom sheet → floating desktop panel) · `Modal` ·
`StatCard` · `AvatarMenu` (account menu with **Log out**).

Shared shell (`components/`): `Layout` (app bar + content + disclaimer footer), `AppHeader` (brand +
account menu), `SideNav` (desktop), `BottomNav` (mobile tabs), `Footer`, `RequireAuth`.

## Layout rules

- Mobile first: content max width 768 px, map screens use the full remaining height above the bottom
  tabs (`h-[calc(100dvh-60px-64px)]`); sheets use `44dvh` peek / `70dvh` expanded.
- Desktop (md+): permanent 248 px sidebar, floating 420 px map panels, two-column dashboards.
- Every page keeps the disclaimer: “Academic project. No real rides, payments or drivers.”
- Loading uses `.skeleton`, empty/error states are explicit, all touch targets ≥ 44 px.
- Verified at 390×844 and 1440×900 with `scripts/ui-screenshots.mjs`; no horizontal scrolling.

## Map look

Clean keyless OSM raster basemap (OSM Germany by default) with free fallbacks; yellow round captain
markers, green pickup dot / red drop pin, blue rounded route line, soft geohash6 “captains nearby”
dots, floating locate/zoom controls and a dark ETA pill. No paid map keys, no watermarked tiles.

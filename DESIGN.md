# Workforce Management System — Design System (`DESIGN.md`)

> **Aesthetic Direction:** Modern Industrial-SaaS Command Center  
> High-clarity field operations & ERP workspace designed for Field Employees, Supervisors, Directors, and Administrators.

---

## 1. Color Palette & Tokens

| Token | Hex | Usage |
|---|---|---|
| **Canvas Background** | `#F8FAFC` (`slate-50`) | Main application background |
| **Surface / Card** | `#FFFFFF` | Elevated cards, drawers, modals, tables |
| **Card Border** | `#E2E8F0` (`slate-200`) | Crisp `1px solid` structural borders |
| **Sidebar Surface** | `#0F172A` (`slate-900`) | Collapsible dark desktop navigation sidebar |
| **Sidebar Active** | `#1E293B` (`slate-800`) | Active nav item & hover highlight |
| **Primary Action** | `#4F46E5` (`indigo-600`) | Primary buttons, active indicators, focus rings |
| **Primary Hover** | `#4338CA` (`indigo-700`) | Hover state for primary actions |
| **Text Primary** | `#0F172A` (`slate-900`) | Headings, primary data values |
| **Text Secondary** | `#475569` (`slate-600`) | Labels, table metadata |
| **Text Muted** | `#94A3B8` (`slate-400`) | Placeholders, subtle captions |

### Semantic Status Pills
- **Emerald (`#10B981` / `emerald-50` bg, `emerald-700` text, `emerald-200` border):** Active, Approved, Completed, Paid, Regular, Within Geofence
- **Amber (`#F59E0B` / `amber-50` bg, `amber-700` text, `amber-200` border):** Pending, Draft, In Progress, Correction Required, Contract, Warning
- **Rose (`#EF4444` / `rose-50` bg, `rose-700` text, `rose-200` border):** Inactive, Rejected, Cancelled, Overdue, Out of Geofence
- **Indigo (`#4F46E5` / `indigo-50` bg, `indigo-700` text, `indigo-200` border):** Issued, Assigned, In Review
- **Slate (`#64748B` / `slate-100` bg, `slate-700` text, `slate-200` border):** Neutral / Archived

---

## 2. Typography

Loaded via Google Fonts in `index.html`:
- **UI & Headings:** `Plus Jakarta Sans` (`400, 500, 600, 700`)
- **Monospace / Numeric Data:** `JetBrains Mono` (`400, 500, 600`) with `font-variant-numeric: tabular-nums`

**Usage Rules:**
- Always apply `.font-mono-num` (`JetBrains Mono` + `tabular-nums`) for:
  - Employee codes (`EMP-001`)
  - GPS coordinates (`12.971599, 77.594566`)
  - Geofence radii (`150 m`)
  - Unit rates, currency amounts, quantities, and work order targets.

---

## 3. Layout Architecture (Dual-Mode Shell)

- **Desktop (`lg:` and above):**
  - Collapsible dark `#0F172A` left sidebar (`256px` expanded, `72px` collapsed) with role badge, grouped navigation, and quick collapse toggle.
  - Sticky `64px` top header (`bg-white/90 backdrop-blur border-b border-slate-200`) with page breadcrumbs, search/command hint, and user profile menu.
- **Mobile (`< lg`):**
  - Clean sticky top bar with app title & user avatar.
  - Native-style fixed bottom tab bar (`64px`) with primary role actions and "More" drawer trigger.

---

## 4. UX & Component Standards

1. **Slide-Over Drawers for Forms:** All Create / Edit workflows open in a right-hand `SlideOverDrawer` (animated via `framer-motion`) with sticky header, scrollable form body, and sticky footer actions. Never use full-page form reloads.
2. **Data Tables:** Use `DataTable` with built-in search, filter chips, loading skeletons (`Skeleton`), and rich `EmptyState` with icon + CTA.
3. **Feedback:** Every mutation triggers a `sonner` toast (`toast.success` / `toast.error`) and refreshes the list cleanly.
4. **Interactive Maps:** Geographic site selection uses Leaflet (`react-leaflet`) with click/drag marker placement and a live visual geofence radius circle (`L.Circle`).
5. **Reusable UI Kit (`frontend/src/components/ui/`):**
   - `Button` — Primary, Secondary, Ghost, Danger variants with loading spinner support
   - `Card` — Surface container with `1px solid #E2E8F0` and soft shadow
   - `Badge` — Semantic status pills
   - `SlideOverDrawer` — Animated right-hand drawer for Add/Edit
   - `DataTable` — Searchable, filterable, responsive table with skeleton & empty states
   - `StatCard` — KPI summary card with icon & trend/subtext
   - `EmptyState` — Polished zero-state with icon, message, and action button
   - `Skeleton` — Shimmer placeholders for tables and cards

---

## 5. Deployment Sync (Main v16 Bench)

`/home/nahusha/frappe-bench/apps/workforce_management` is symlinked to `/home/nahusha/Downloads/frappe-bench/apps/workforce_management`. At the end of every future phase (after migrating `workforce.localhost` and running `npm run build` in `frontend`), also sync the main v16 bench (`restaurant.local`) by running inside `/home/nahusha/frappe-bench`:

```bash
bench --site restaurant.local migrate && bench build --app workforce_management && bench --site restaurant.local clear-cache
```

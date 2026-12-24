# Workforce Management: Design System

**Direction: the site drawing.** The product checks people and work against places on a map, so it borrows from
blueprints: drawing ink, a fine grid, cobalt linework, and hi-vis yellow for whatever is live.

All tokens live in `frontend/src/index.css`.

## 1. Colour

| Token | Light | Dark | Use |
|---|---|---|---|
| `canvas` | `#F3F5FA` | `#070D1D` | Page background |
| `surface` / `bg-white` | `#FFFFFF` | `#0E1830` | Cards, drawers, fields |
| `ink` | `#0A1530` | same | Sidebar, hero bands, overlays, phone tab bar |
| `indigo-600` | `#1F4BE8` | `#8EADFF` text, `#2F5BF0` fill | Actions, links, focus |
| `hivis` | `#D6FF3F` | same | Live state and current location only, always on ink |
| `slate-*` | neutral | scale swaps ends | Text and borders |

- The Tailwind `indigo` scale is remapped to cobalt. Do not hard-code hex values in pages.
- Dark mode is the `.dark` class on `<html>`, stored in `localStorage.wf_theme`. The neutral and status scales swap
  ends there, so pages need no `dark:` classes. On an `ink` surface, use `text-white/70` or fixed colours, never
  `slate-*` or `amber-200/300`, which change with the theme.
- Status: emerald is good, amber is waiting, rose is a problem, cobalt is in progress. Always with a text label.
- Charts use `--chart-1` to `--chart-3`, checked for colour-blind separation in both themes. One y-axis per chart.

## 2. Type

Archivo Variable, bundled with the app (no Google Fonts request). `.page-title` and `.font-wide` use its width axis
for titles and headline figures. `.font-mono-num` gives tabular figures for codes, money, quantities and times.

## 3. Shell

- `.blueprint-soft` is the ink surface for panels that hold text: its grid fades before it reaches the words. The full
  `.blueprint` grid is for the sign-in artwork.
- Desktop: ink sidebar (264px, or 76px collapsed; exposed as `--sidebar-w`), 64px header with search and theme toggle.
- Phone: compact header and a floating tab bar with four role actions and the menu.
- Pages load on demand (`React.lazy`) and are guarded by role in `App.jsx`. The API enforces access as well.

## 4. Components (`frontend/src/components/ui/`)

- `Button`: primary, secondary, ghost, danger, quietDanger; `icon`, `iconRight`, `loading`
- `DataTable`: search, filters, sortable columns, 25 rows a page. Under 768px each row becomes a card: the column marked
  `mobile: 'title'` (or the first) heads it, `status` sits beside it, and `mobile: 'hide'` drops a column. Put a view
  switch in `tabs` and extra filters in `toolbarRight`, not in a separate card above.
- `SlideOverDrawer` for create and edit; `Modal` and `ConfirmDialog` for decisions; `Lightbox` for photos
- `StatGroup` holds `StatCard`s in one divided panel. Zeros are dimmed.
- `StatusBadge`: settled statuses are a dot and a word; only amber and rose ones get a filled pill.
- `Tabs`, `Badge`, `EmptyState`, `Skeleton`, `FormField`
- Outside `ui/`: `GeofenceRadar` (live position against the site boundary), `SitePlan` (sign-in artwork), `BrandMark`

Use `localDate()` for default dates; `toISOString()` gives yesterday in India before 05:30. Use `readImage()` for
photo uploads; it shrinks them first. Mark a printable block `print-sheet` and only that block prints.

---

## 5. Deployment Sync (Main v16 Bench)

`/home/nahusha/frappe-bench/apps/workforce_management` is symlinked to `/home/nahusha/Downloads/frappe-bench/apps/workforce_management`. At the end of every future phase (after migrating `workforce.localhost` and running `npm run build` in `frontend`), also sync the main v16 bench (`restaurant.local`) by running inside `/home/nahusha/frappe-bench`:

```bash
bench --site restaurant.local migrate && bench build --app workforce_management && bench --site restaurant.local clear-cache
```

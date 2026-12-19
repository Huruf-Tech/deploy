# Dashboard design system and redesign plan

The dashboard (`public/app`, thunder-ui) is a DevOps console: people scan it to see what's running, what's wrong and what changed, then act. This document is the plan for the redesign **and** the reference for every UI change after it. Read it before touching UI; update it when a rule changes.

Status: **built (D1–D6 done).** This is now the reference for every UI change; phases are kept in §9 as history.

---

## 1. Principles

1. **State first.** Every page answers "is anything wrong?" in its first screen: a status line, then the numbers that explain it.
2. **Dense, not cramped.** More fits on screen than today (smaller paddings, one-line rows, 13 px tables), but with a strict rhythm, so it still reads calmly.
3. **Color means something.** Surfaces are neutral. Color is reserved for status (ok, warning, critical, info), the one brand accent (primary actions, focus, selection) and chart series. No decorative gradients on content.
4. **One way to do each thing.** Every page uses the same header, stat, table, meter, status, chart and empty state, from the kit (§5). No one-off cards.
5. **Keyboard and screen readers are first-class.** Everything reachable by Tab, visible focus, ⌘K for navigation, labels on every control, color never the only signal.
6. **Fast and still.** Motion only where it explains a change (§7). Nothing animates on data refresh.

---

## 2. Framework boundaries (thunder-ui)

- **Never edit `src/core/`.** Restyle through tokens in `src/index.css` (ours), our own layout registered in `src/overrides/layouts.ts`, overrides in `src/overrides/`, pages in `src/pages/`, components in `src/components/`.
- **The shell** is our own layout, `console` (`src/layouts/console/`), registered under the name `navbar` in `src/overrides/layouts.ts`, so no env change is needed. It reads routes with `getNavRoutes(useLayout().router.routes)`, like core's layouts, so permissions and route visibility keep working.
- **Generated CRUD screens** (users, plans, envs and other core modules) are styled by tokens and our card and view overrides. They aren't rewritten unless they're a real problem.
- **Components:** shadcn/ui (`base-luma`, Base UI) first. New primitives come from the shadcn registry; charts from **bklit** (§6).
- **i18n and RTL:** every string goes through `t()` with English and Arabic. Layouts use logical properties (`ms-`, `pe-`, `start`/`end`) so RTL mirrors correctly.

---

## 3. Foundations (tokens in `src/index.css`)

### The Huruf theme (from huruftech.com, keep it)

The dashboard wears Huruf's own theme, taken from the site's stylesheet. These values are the source of truth; anything below refines around them, never replaces them.

| | Light | Dark |
|---|---|---|
| Background | `oklch(100% 0 0)` (white) | `oklch(0% 0 0)` (black) |
| Foreground | `oklch(0% 0 0)` | `oklch(98.5% 0 0)` |
| Card / popover | `oklch(100% 0 0)` | `oklch(13% 0 0)` |
| Secondary | `oklch(96.7% .001 286.375)` | `oklch(17% 0 0)` |
| Muted / accent surface | `oklch(97% 0 0)` | `oklch(15% 0 0)` / `oklch(20% 0 0)` |
| Muted foreground | `oklch(52% 0 0)` (the site's 55.6% fails AA on muted surfaces: 4.2:1) | `oklch(70.8% 0 0)` |
| Border / input | `oklch(92.2% 0 0)` | `oklch(100% 0 0 / .1)` / `/ .15` |
| Sidebar | `oklch(98.5% 0 0)` | `oklch(10% 0 0)` |
| **Primary (Huruf orange)** | `oklch(70.5% .213 47.604)` (≈ #FF6900) | same |
| Primary foreground | `oklch(14.5% 0 0)` (near-black, owner's decision §8; the site uses `oklch(98% .016 73.684)`) | same |
| Destructive | `oklch(58% .22 27)` | `oklch(70.4% .191 22.216)` |
| Charts 1–5 | `oklch(83.7% .128 66.29)`, `oklch(70.5% .213 47.604)`, `oklch(64.6% .222 41.116)`, `oklch(55.3% .195 38.402)`, `oklch(47% .157 37.304)` (the orange ramp) | same |
| Radius | `.625rem` | |

- **Neutrals are achromatic** (zero chroma): no blue-grey tints anywhere.
- **Fonts:** Geist for UI and headings, Geist Mono for code, ids and numbers, Noto Sans Arabic for Arabic, Instrument Serif only for rare display accents (e.g. an empty state's headline), never in data UI. Geist Mono and Noto Sans Arabic are added as `@fontsource-variable` packages (bundled, offline-safe like core's fonts).
- **Chart series** use `--series-1…5`: Huruf orange first, then blue, violet, teal and pink, far apart so lines can be told apart (the orange ramp was too close). Past five, neutral grey; never the status colors. The `--chart-1…5` ramp is for single-series fills and scales.
- **Status colors** (success green, warning amber, info blue, plus the destructive red above) are the only other hues. Warning amber is kept clearly yellower than the brand orange so the two never read as the same thing.
- The dashboard's current darker orange (`oklch(55.3% …)`, chart 4 of the ramp) was a drift from the brand. It's only used where contrast requires it (see the primary-button note under §8).
- **`APP_THEME` (thunder-core branding) overrides these tokens inline, in both themes**, for the dashboard and the sign-in pages alike. Set only theme-independent tokens there, with the values above: `APP_THEME="--primary=oklch(0.705 0.213 47.604)&--primary-foreground=oklch(0.145 0 0)"`. Never `--secondary`, `--background` or other tokens that differ between light and dark. The sign-in pages need it: their own primary is indigo. `APP_DISPLAY_NAME=Huruf Deploy` and `APP_LOGO=/logo.png` name and mark both apps.

### Color roles

| Token | Use |
|---|---|
| `--background` | App canvas: Huruf's white / black. |
| `--card` | Panels: white in light (separated by hairlines), `13%` in dark. |
| `--popover` | Popovers, sheets, sticky headers (with a soft shadow in light). |
| `--border`, `--input` | Hairlines (1 px) between rows and around panels; inputs one step stronger. |
| `--muted-foreground` | Secondary text. At least 4.5:1 contrast on `--surface`. |
| `--primary` | Huruf orange: primary buttons, links, focus ring, selection, active nav. Never used for status. |
| `--success`, `--warning`, `--danger`, `--info` (+ `-soft`, `-foreground`) | Status only: dots, badges, meter fills, banners. One hue each, tuned for both themes and AA contrast. |
| `--chart-1…5` | Huruf's orange ramp for chart series. |
| `--brand-text` | Orange as text (links, active nav icon): the ramp's darker step in light, a lighter one in dark, so it stays AA. |
| `--ring` | Focus ring: Huruf orange. |

Hues identify kinds of resources only where the kit says so: CPU, memory and disk meters have fixed hues (sky, violet, emerald), as today. Everything else is neutral.

### Type

- Geist for UI and headings, Geist Mono for ids, hashes, hostnames, code and numbers in tables (Huruf's fonts); all numbers use `tabular-nums`.
- Scale: 12 (captions, table meta), **13 (tables, dense lists, the default)**, 14 (body, forms), 16 (section titles), 20 (page titles), 28 (single hero numbers only).
- Arabic uses Noto Sans Arabic, as on huruftech.com (replacing core's Cairo through our `--font-sans` stack).

### Space, size, radius

- 4 px grid. Page gutters 16 px (mobile) / 24 px (desktop). Panel padding 12–16 px. Gaps 8 / 12 / 16.
- Controls 32 px high (`h-8`); compact toolbar controls 28 px. Table rows 36 px. Touch targets are still 40 px on coarse pointers.
- Radius: 6 (inputs, badges), 8 (buttons), 10 (panels), 12 (sheets and dialogs). Panels get a hairline border, not a shadow; shadows only on floating layers.
- Content is centred up to 1600 px, the same for core's generated pages and ours: core's `Container` (`max-w-6xl`) is widened through `--container-6xl` in `index.css`, our `Page` uses that `Container`, and the shell adds the side gutter (`md:px-4` on `#main`) for every page. Never give a page its own width or side padding. Readable maxima inside: forms 640 px, prose 720 px.

### Elevation and depth

Flat by default: canvas → card (hairline border) → popover (border + soft shadow). No glass effects on content; the shell may use core's `glass` utility for the top bar.

---

## 4. The shell (`console` layout)

```
┌──────────┬──────────────────────────────────────────────────────────┐
│ ◆ Huruf  │ Projects / shop / Deployments        ⌘K  ☾  🔔  (avatar) │  48 px top bar
│ [Tenant▾]├──────────────────────────────────────────────────────────┤
│          │                                                          │
│ Overview │  Page header: title · status · actions                   │
│ Projects │  Tabs (when the page has them)                           │
│ Servers  │                                                          │
│ …        │  Content                                                 │
│ ── Build │                                                          │
│ Templates│                                                          │
│ …        │                                                          │
│          │                                                          │
│ (user)   │                                                          │
└──────────┴──────────────────────────────────────────────────────────┘
  232 px, collapses to a 56 px icon rail (remembered), a sheet on mobile
```

- Built in `src/layouts/console/` (`index.tsx`, `command-menu.tsx`, `shell-dock.tsx`). Sidebar 232 px / 56 px rail, **open by default**, remembered per browser (`localStorage` `console-sidebar`; core's `sidebar_state` cookie is ignored), ⌘B toggles it.
- **Nav sections:** top-level pages and route groups with a single page sit unlabelled at the top (e.g. Overview, Projects, Wallet); only groups with two or more pages get a label.
- **Shell dock:** a 32 px bar at the bottom of every page (with `streams.openHostTerminal` + `projects.placementInfo`). It opens a panel, you pick an online server, and get a root terminal; Ctrl/⌘ + ` toggles it, ⌘K has "Open a shell on a server". xterm loads on first open.
- **Sidebar:** the Huruf mark alone on top, no name beside it (owner's decision; "Huruf Deploy" is its alt text). Switch tenant from the account menu. Then nav grouped by route group (Applications, Infrastructure, Build, Configuration, Monitoring, Administration) with small group labels, active state as a filled pill, and counts or status dots where useful (e.g. servers offline, open alerts). Account and theme sit at the bottom.
- **Top bar:** the breadcrumb (core's `useBreadcrumbTitle` keeps working), the **command palette** (⌘K / Ctrl K: jump to any page, project or server, and run quick actions), notifications and the theme toggle.
- **Mobile:** the sidebar becomes a sheet, and the top bar keeps the breadcrumb's last item and the menu button. Safe-area utilities come from core.

---

## 5. Component kit (`src/components/console/`)

| Component | What it is |
|---|---|
| `PageHeader` | Title, optional status badge, one-line description, actions on the end side, optional tabs underneath. Every page starts with it. |
| `StatusDot`, `StatusBadge` | One mapping from states (online, offline, pending, healthy, building, deploying, failed, cancelled, active…) to the status tokens, with text, never color alone. Replaces today's scattered pills. |
| `Stat` | A compact KPI: label, value, optional hint, optional link. Used in strips of 3–6. |
| `Meter` | Usage bar with its value as text and threshold coloring (warning at 80 %, danger at 95 % unless `level`, `warnAt` or `critAt` say otherwise), a `role="meter"` whose value is clamped to its range. `layout`: `stacked` (default), `row` (label, bar, value on one line, for cards) or `compact` (table cells; the label is only the accessible name). |
| `Panel` | A bordered surface with an optional header (title, description, actions) and dense body. Replaces ad-hoc `Card` usage. |
| `DataTable` | The default for lists: 36 px rows, sortable columns, selection, row actions menu, empty and loading states, client filter box. The header doesn't stick: the table scrolls sideways inside its rounded wrapper, which makes that wrapper the scroll container. Card grids remain only where a visual summary helps (servers have both). |
| `KeyValue` | Two-column facts list (label → value, copyable mono values). For detail pages. |
| `Toolbar` | Search, filters, view toggle and primary action above lists, one line. |
| `EmptyState` | Icon, one sentence, one action. |
| `CodeBlock` | Mono, copy button, wraps or scrolls. For DNS records, commands and logs. The code is a focusable, labelled region (its `label`, else "Code") so it scrolls from the keyboard. |
| `CopyText` (`components/console/copy-text.tsx`) | A labelled outline "Copy" for live text: build logs, container logs, terminal output. Reads the text when clicked (`text: () => string`), so a long or streaming log is never held twice. Every log or terminal view has one beside its status line. |
| `Timeline` | Deployment and event history: dot, label, time, details on expand. |
| `UptimeBars` (`components/console/uptime-bars.tsx`) | The last 90 days, one bar a day: success, warning below 99.9%, danger below 99%, muted before the project existed. Each bar's title names its day and percent; the strip's label gives the lowest. |
| `ConfirmDialog` (`components/confirm-dialog.tsx`) | Asks before a destructive action: title, what happens, the destructive button (disabled while it runs) and, with `reasonLabel`, an optional reason passed to `onConfirm`. Every destructive confirmation on our pages uses it. |

Kit props worth knowing: `DataTable` takes `isSelected` (selected-row highlight), `onRowClick` and `limit` (first N rows after sorting, then "Show N more"; use it for long secondary lists); its wrapper clips to the radius so the header can't square the corners. **Groups and nesting** (2026-12-04): `groups` (`TRowGroup`: id, rows, `select`, `content`, `actions`, `selected`) are collapsible rows above the rest, closed at first; `subRows` nests a row's children under it, open at first; `expandAll` opens everything (while a filter is on). Both indent in `treeColumn` (`name` by default) with a chevron button (`aria-expanded`) and keep the table's sorting inside each level. A group row spans the columns between `select` and the sticky end column, and a click anywhere on it toggles it. `GroupCheckbox` (`components/selection-bar.tsx`) is a group's checkbox: checked, partial or empty from what's inside, selecting or clearing all of it. The sticky end cell tints for an open menu by `data-popup-open` (Base UI's trigger attribute), not `aria-expanded`, which expand buttons use too. `CodeBlock` takes `lang` (`shell`, `yaml`, `dockerfile`: every command and template file is highlighted, via `highlight.tsx`, theme tokens only) and `maxHeight` (the code scrolls, the copy button stays); `PageHeader` wraps a string title in the page's `h1`, while a custom title (an inline rename) renders its own.

Files: `page-header`, `status` (`StatusDot`, `StatusBadge`, `toneOf`, `stateLabel`: a state's translation key, `pastDue` → "Past due"), `stat` (`Stat`, `StatStrip`), `meter`, `panel`, `data-table` (`DataTable`, `TColumn`), `key-value`, `toolbar`, `empty-state`, `code-block`, `timeline`, `kbd`. Status tokens come as a fill (`bg-success`), text (`text-success-foreground`) and soft background (`bg-success-soft`), likewise `warning`, `info` and `destructive`.

Shared helpers outside the kit:

- **Data:** every cached read is defined once in `src/lib/queries.ts` and read with `useCached` (`src/hooks/use-cached.ts`). The SDK keeps its cache in localStorage with no expiry and keeps the first callback registered for a key, so a key defined twice can read the wrong thing and a cached copy can outlive a reload. `useCached` shows the cached copy at once and refetches on mount; `reload` refetches after a change. Never call `ThunderSDK.useCaching` from a page. (`useCapacity` is the exception: capacity reads stream from every server, so they're kept for the session and refreshed on demand.)
- **Formatting:** `src/lib/format.ts` has the one rule for sizes (`mb`, `bytes`, `gbOfMb`, `sizeText`), cents in inputs (`toCents`, `toDollars`; display with `money` from `lib/plans.ts`) and dates in the UI language (`day`, `dateTime`, `ago`, which wraps core's locale-aware `timeAgo`). Don't format dates with a bare `toLocaleString()` or date-fns without a locale: Arabic would read English.

Rules: pages compose these; new patterns get added here first, then used. The kit lives in our own folder, so core syncs never touch it. `DataTable` selection and row menus are columns for now; they become built-in when a second page needs them.

---

## 6. Charts (bklit)

[bklit](https://github.com/bklit/bklit-ui) (MIT, shadcn registry `@bklit`, built on Visx 4 and Motion) has every chart we need:

| Need | bklit |
|---|---|
| Time series (requests, latency, CPU, memory, DB ops, the server's live metrics) | `line-chart` with `grid`, `x-axis`, `y-axis`, `chart-tooltip` |
| Usage of a whole (disk, quota) | our `Meter` (§5) |

Only what pages use is installed. Other bklit charts (`area-chart`, `bar-chart`, `live-line-chart`, `gauge`, `ring-chart`, `sparkline`, legends, patterns) were removed unused; add one through the CLI when a page first needs it, with a preset.

- Installed through the CLI into `src/components/charts/` (registry `@bklit`: `https://bklit.com/r/{name}.json`; the old `ui.bklit.com` redirects). The CLI overwrites `src/lib/utils.ts`: restore ours after any `shadcn add @bklit/...`. It also appends `--chart-*` / `--legend*` variables to `src/index.css`; ours map them onto Huruf's neutrals. Its dependencies (`@visx/*`, `d3-*`, `@number-flow/react`; `motion` we have) are justified: they replace `recharts` once every chart is migrated, and `recharts` is then removed.
- `recharts` and `ui/chart.tsx` are gone; bklit's d3 types come from `@types/d3-shape` and `@types/d3-array`. bklit's vendored files are excluded from eslint (presets are linted).
- `TimeSeries` draws monotone curves (no overshoot); its time axis is evenly spaced in time (`tickMode="domain"` with our `formatTick`, a small marked addition to the vendored `x-axis.tsx`: keep it when updating bklit), shows 24-hour times up to two days and dates beyond, and leaves the first tick blank so it never sits on the y axis' bottom label; and expects rows with `date: Date`; thin long series to about 240 points first. A null bucket is carried forward by the caller (the control plane does this).
- Presets live in `src/components/charts/presets.tsx` (`TimeSeries`, `SERIES` colors); other presets are added there when a page first needs them. Defaults: compact margins, no entry animation on refresh (only on first draw, and none under reduced motion), tooltips with units, `--chart-*` colors, and time axes in the viewer's locale.

---

## 7. Motion and feedback

- Durations 120–200 ms, ease-out `cubic-bezier(0.23, 1, 0.32, 1)`; no ease-in; nothing over 300 ms in the UI.
- Animate: sheets and dialogs (enter/exit), popovers (from their trigger), toasts, a pressed button (`scale(0.98)`), skeleton → content (fade only).
- Don't animate: data refreshes (numbers and rows just update), keyboard actions, the command palette, table sorting.
- `prefers-reduced-motion`: opacity only.

---

## 8. Accessibility checklist (every page)

- Contrast AA (4.5:1 text, 3:1 large text and UI parts) in both themes; status always has text or an icon besides color.
- **Text on Huruf orange (owner's decision):** primary buttons keep the brand orange fill with **near-black labels** (`--primary-foreground: oklch(14.5% 0 0)` or darker), about 8:1, passing AA. huruftech.com's light labels (about 2.6:1) aren't used. Orange *text* on white uses the ramp's `55.3%` step so links stay readable.
- One `h1` per page (`PageHeader`), headings in order, landmarks (`nav`, `main`, `aside`).
- Visible focus ring (2 px, accent) on every interactive element; logical tab order; Esc closes overlays; focus returns to the trigger.
- Tables use real `table` markup with header cells and an accessible name; icon-only buttons have `aria-label`; live regions announce async results (deploy started, check finished).
- Works at 320 px width and 200% zoom without sideways scrolling; RTL mirrors.

---

## 9. Phases

Each phase ends with screenshots (light, dark, phone, Arabic), the app's checks (`tsc`, `eslint`, build) and the owner's review before the next.

1. **D1 — Foundations:** tokens (§3), the `console` shell with ⌘K (§4), the kit (§5), bklit installed with chart presets (§6). Pages are untouched except that they inherit the new tokens and shell.
2. **D2 — Overview and Servers:** Overview rebuilt as a console home: status line, KPI strip, servers table with meters, recent deployments, open alerts, the AI prompt as a slim command bar, and the control plane mini panel. The servers list (table by default, cards optional), server detail (KeyValue facts, live metrics chart, containers table, setup steps), and add, accept and remove server flows.
3. **D3 — Projects:** list (table), new project (a stepped form), project detail (header with status and Deploy, Overview / Deployments / Logs / Variables / Domains / Settings), the deployment sheet (timeline + log), domains, and the AI fix and create flows.
4. **D4 — Build and configuration:** templates (list, detail, editor), variables (scopes table), GitHub, registries, storage, private network.
5. **D5 — Monitoring and administration:** alerts (rules and history), control plane (bklit charts, machine meters), billing and plans, roles and policies, users and envs (token and card styling of core screens).
6. **D6 — Cleanup:** remove `recharts` and orphaned components, run an accessibility pass with axe on every page, and update this document with anything learned.

---

## 9b. Projects, servers and folders

Project groups are **folders on the Projects page**, not a nav item, and since 2026-12-04 they are **rows in the one projects table**, not cards with a page of their own (the owner: bulk actions across folders, no going back and forth). Each folder is a collapsible row above the projects in none: its checkbox selects everything in it (the header's select-all covers every folder too), then the folder icon, name, count, description and failed/building badges, and a menu in the sticky end cell with New project here (`./new?group=<id>`), Rename and Delete folder… (a `ConfirmDialog`; its projects move out first). Searching looks in every folder, opens them all and hides those with no match; it matches server names too. Every project row has "Move to folder", and the bulk move ticks the folder all the selected projects share. Under each project's name is where it runs (its servers, then `:<public port>`), not its slug.

**Server groups work the same on the Servers page** (one set of components, `pages/projects/folders.tsx`, with `kind: "servers"`): folder rows in the servers table with offline/pending badges and Rename and Delete (the API takes its servers out), a sticky "Move to folder" column and a bulk move. The list comes unfiltered by folder, grouped in the page (per page of core's list, 100 by default); a label filter opens every folder and hides those without a match. **A machine's partitions nest under it** (`subRows`, open at first) when both are in the same folder or both in none; a partition in another folder than its machine shows in its own folder, saying "Partition of <machine>". Phones get cards: a native `<details>` per folder (its menu in the summary), then the servers in none.

**Maintenance** (project Settings, `pages/projects/MaintenanceEditor.tsx`): a panel with its switch in the header, like Autoscale. "Restart on a schedule" picks Every day / Every week (a native time input, weekday names from `Intl`) or a cron expression, a time zone (a searchable combobox, the browser's zone by default) and, on projects with several servers, which ones (all checked means all; the last one can't be unchecked). Below, the last restart per server with its result. It saves with the form's Save. When a chosen server's agent is older than 0.1.22 (it ignores schedules), a warning above the form names it, linked to its page to update the agent. Later scheduled jobs go in this panel.

**Watched paths** (project Settings → Source and network, GitHub projects with Deploy on push): a monospace textarea, one path per line, under the Deploy on push switch; hidden while it's off. A push deploy that was refused shows in Deployments as failed with its reason, like any failed deploy.

**Template** (project Settings, `pages/projects/TemplateVersion.tsx`, projects built from a template): a project stays on the template version it was made with. The panel says which version it's on and, when a newer one exists, "Update to version N" saves it at once (outside the Settings form); it applies on the next deploy. **Change template** opens a dialog listing the other templates of the same kind (an app's for an app, a service's for a service, as the API requires), with "Yours" on the workspace's own; it says what the next deploy changes (the Dockerfile, or the compose file with its own volumes) and saves at once, at the new template's latest version.

**Stop and start** (project header, `pages/projects/StopProject.tsx`): "Stop project…" is the last item in the Deploy menu, after a separator, destructive, through `ConfirmDialog`; only once something is live. A stopped project shows a neutral "Stopped" `StatusBadge` in its header and in the Projects list's Last deployment column, and its Deploy button group is replaced by one "Start" button.

**Domains per server and logins** (`pages/projects/DomainAccess.tsx`): with more than one server, the Add domain row gets a "Served from" select (All servers / Only <server>) and the table a Served from column that saves on change. Each domain row has a lock button: open (dimmed) for no login, closed for one. Its dialog asks for a user name, then shows the generated password once in a code block with copy; "New password" replaces it and "Remove the login" turns it off. The reachability map says "Only <server>" and "Login" under a domain's name. Edit server has the Internal name field.

**Reach it, by server** (`pages/projects/ServerAddresses.tsx`): with several servers, the facts list keeps the project-wide addresses (internal name, domains) and a "By server" list follows: each server's name, then its own `.srv.internal` name (full, wrapping at its dots, with copy), its public-port URL and its autoscaled replicas. No repeated "Public port" or per-server labels, and the part of a name that differs is never cut off. One server: the plain facts list as before.

## 9e. Security (PLAN §31)

- **Attack mode:**
  - **Banner** (`layouts/console/attack-mode.tsx`): a `role="alert"` line on every page, `bg-destructive-soft`, above the card banner. It reads "Attack mode is on." with what is paused and the reason. The admins listed in `ATTACK_MODE_ADMINS` get Turn off, which asks for a 2FA code.
  - **Turning it on:** they turn it on from the account menu ("Turn on attack mode…", a `ConfirmDialog` with a reason).
  - **State** comes from `useAttackMode` (`hooks/use-attack-mode.ts`), refreshed every minute.
- **Fresh 2FA** (`lib/step-up.ts` + `components/step-up.tsx`, the dialog mounted once in the shell):
  - Wrap a request that opens a shell, reveals a secret or changes anything cloud in `withStepUp(() => …)`. On `STEP_UP_REQUIRED` it asks once, then runs the request again.
  - The dialog offers **Use a passkey** first when the account has one (and the browser speaks WebAuthn's JSON forms), with the authenticator code beside it as "Or the code"; closing the browser's passkey prompt just says so.
  - With neither a passkey nor 2FA, the dialog links to the account's Security tab instead.
  - New shell, secret or cloud actions use `withStepUp`; never ask for the code on the page itself.

## 9f. Members and access (PLAN §32)

- **`useAccess()`** (`hooks/use-access.ts`, from `GET /access/api/me`, refreshed every minute) says what the caller may do: the owner everything; a member per server (see, use, deploy, shell) and project (view, deploy, secrets). The server checks everything; the dashboard only hides what would be refused. While unknown it answers as the owner. `isOwnerNow()` serves nav `display` checks (Private network and Alerts are the owner's).
- **What hides for members:** folder menus, Move to folder and New folder (the owner's alone); Deploy and its menu without Deploy on the project; terminals and the shell dock without Shell on that server; Add and Import variables and row edits without Deploy (shared variables: without Can change shared variables); secret values read "Secret" without Secrets.
- **Outside working hours** the layout shows one notice instead of the page (`layouts/console/working-hours.tsx`): "Outside your working hours", with when access opens next.
- **Members** (Configuration → Members, `pages/members/`): the owner sees everyone, a lead their own team, anyone else a note that the owner and leads manage access. The list: member, role (Team lead or Member, and who they report to), access count, working hours, 2FA, membership expiry. Invite sends a thunder-core invite (the owner picks Team lead or Member; a lead invites Members).
- **A member's page:** 2FA status (a warning when Shell or Secrets wait for it), **Access** (a table of grants with Shell, Secrets, Without its projects and Can share badges, expiry and Take back), **Denied** (what they get none of, whatever Access gives; Deny opens the same dialog without levels), **Give access** (Servers or Projects; several at once in `TargetPicker`, a searchable multi-select with chips: All, folders, machines with their partitions, servers or projects; Put projects on it, View or Deploy, explained under the select; Include its projects for server Deploy; Shell or Secrets; Can share for the owner; an optional end date), **Working hours** (a switch for any time; a time zone and windows of day toggles and from/to times; Allow now for 1, 4 or 8 hours), **Shared variables** (the owner's switch), and Remove (a `ConfirmDialog`: their team goes with them).
- **`TimeZoneField`** (`components/time-zone-field.tsx`) is the time-zone combobox of Maintenance and working hours.

## 9g. Clouds (PLAN §33)

- **Clouds** (Infrastructure → Clouds, `pages/clouds/`) lists the user's own connections (they're the user's, not the workspace's); when no plan of theirs includes cloud machines it shows that instead, with a link to plans. **Connect AWS** offers Role (recommended) or Access keys.
- **A connection's page keeps the provider apart from each feature** (owner, 2026-12-05): **Connection** is the sign-in (finishing a role: Open CloudFormation or Download the template, its parameters as copyable values, then the RoleArn) and nothing about servers; **Servers** is its own panel with its switch and defaults. A later feature (registry, storage, DNS) is another panel like Servers, never fields mixed into Connection.
- **Add server → Cloud** (`pages/servers/CloudLaunch.tsx`): New machine (name, region, processor, size with its monthly price, disk, Run apps directly, and a closed "Network and power schedule"); Existing machine (the owner's: a region's machines with Link to a matching server or Install the agent). A cloud operator with Launch sees only Cloud. Progress is a timeline; a machine that doesn't join offers its console output and Terminate.
- **The server page's machine panel** (`CloudPanel.tsx`): state badge, facts, Start / Stop / Reboot (Start outside the schedule asks for how long), Keep running for 1, 4 or 8 h, the power schedule with "About $X a month saved" and warnings (partitions, projects with domains that run only there), and a menu (Change size, Grow the disk, Unlink, Terminate with the name typed and fresh 2FA) for the connection's owner.
- **Stopped is not Offline:** a cloud machine stopped on purpose reads **Stopped** or **Stopped by schedule** (neutral), sorts after online servers, and isn't counted offline on the Overview.
- **`ScheduleWindows`** (`components/schedule-windows.tsx`, helpers in `lib/weekly.ts`) is the one weekly-windows editor: members' working hours and machines' power schedules.

## 9h. Audit log (PLAN §35)

- **Monitoring → Audit log** (`pages/audit/index.tsx`): the owner sees everyone's activity in the workspace, everyone else their own (the server decides; the page only words its description to match). A **Workspace / Your account** toggle switches to the user's own account entries (API keys, cloud connections, workspaces they made).
  - **Filters**, in the toolbar as 28 px selects: Person (the owner only: Everyone, You, each member), Action (grouped by area, each with "All of <area>" first), Way in, Outcome, Time (24 h, 7 d, 30 d, or a custom range as two native date inputs). All live in the URL (`user`, `area`/`action`, `via`, `outcome`, `range`, `since`/`until`, `ref`, `view=account`), so links land filtered; a `ref` from elsewhere shows as a removable "One item's history" button.
  - **Export CSV** (the header's action, both pages): the entries the filters show, at most 31 days at a time (the last 31 days without a time filter) or 100,000 rows, ten exports an hour. It downloads through the SDK (`responseType: "text"`), so the workspace header goes with it.
- **`AuditTable`** (`pages/audit/AuditTable.tsx`) is the one table, filtered, used everywhere: time (relative, exact on hover), person with a role badge ("Deleted user" when the account is gone), action as a sentence (`×N` on folded reads), target (a link while the server or project exists, its kind under it), way in, outcome (`StatusBadge`: Done, Refused, Failed), IP. A row opens a sheet: the exact time, impersonation, the raw action, status and code, how many times and when last, field names sent, detail, IP and browser. The first page is a cached query (`queries.auditEvents`); **Load more** follows the server's cursor. `compact` drops the IP, `bare` sits inside a `Panel` without its own border.
  - Used on a project's **Activity** tab (after Settings), a server's **Activity** panel (under live data), a cloud connection's **Activity** panel (its account entries), and the member page's **See their activity** (the owner only), which opens the log filtered by that person.
- **Admin → Audit log** (the same page with `admin`, from `auditAdmin.list`): what platform admins changed on the admin routes, staff entries that never appear in a customer's log. No workspace toggle or person list; the action filter lists the admin areas (`ADMIN_AREAS`).
- **Labels** (`pages/audit/labels.ts`): one map from action to sentence (`ACTIONS`), areas for the filter (`AREAS`), target kinds, way in (`viaLabel`: "Dashboard", "API key ci-deploy", "Claude (OAuth)", "Claude · deploy_project") and outcome. An action without a label shows raw, so a new route still reads as something; add its sentence (English and Arabic) when you add the route.

## 9i. AI access (PLAN §34.6)

- **Configuration → AI access** (`pages/ai-access/`), for anyone who may use the MCP server:
  - **Connect an assistant:** the server URL (copyable) and three tabs: claude.ai or ChatGPT (add a custom connector, paste the URL, sign in and choose), Claude Code (the `claude mcp add` command), and with an API key (a dialog: name and the tiers as checkboxes, then the secret shown once with the full command).
  - **Connected apps:** each app, "Unverified app" for self-registered ones, its tiers as badges, last used, Revoke (a `ConfirmDialog`).
  - **Keys for assistants:** API keys with an `mcp.*` scope, with Delete.
  - **What assistants did:** `AuditTable` filtered to `via: mcp`.
- Tiers read the same everywhere (`pages/ai-access/scopes.ts`): See and debug, Deploy, restart, roll back, Create, change, delete, and Run commands, after you give it a 2FA code (never checked by default, PLAN §34.10).

## 9j. Emails

- **Every email goes through one layout** (`lib/emails/brand.ts`, installed in `serve.ts`): the logo (`/app/logo-light.png`) and "Huruf Deploy", a white card with an orange accent bar, the headline, the words, an orange button with near-black text, the link spelled out under it, why they got it, and a footer with the host. Table-based with inline styles, for email clients. English only for now.
- **thunder-core's account emails** (verification, email change, password reset, sign-in link, invite, account deletion) use our words from `COPY`. An invite names the workspace and the inviter.
- **Our own notices** stay plain subject and text where they're sent (`Mailer.send({ to, subject, text })`). The layout adds the design, keeps the words, and makes links clickable. An email that brings its own `html` goes out as it is.
- A rendering failure sends the unbranded email. A person always gets their link.

## 9k. Uptime and status widgets (PLAN §39)

- **Monitoring → Uptime:** a status badge (all up / N down), a strip (projects up, down now, average 30-day uptime), then one table: project (with why it's down), status, `UptimeBars`, 24 h / 30 / 90 days, response time, and a widget button. Status widgets are a panel below it (copy the embed code, open, remove).
- **The widget dialog:** what it shows (checkboxes in display order), title, theme, and "Match your site" (transparent background, four colors, font, corners). After making it: the `<iframe>` as a `CodeBlock`, the JSON link as a second one (for a site's own UI), and a live preview. The widgets table lists both links.
- **The widget page itself** isn't the dashboard: plain HTML from `lib/monitoring/widget.ts`, system font, status colors only for the dot and bars, the site's own colors when given.

## 9c. Private network

"Who reaches whom" is a React Flow graph (`src/pages/network/ReachGraph.tsx`, lazy): servers on a circle, one edge per pair (green both ways, red dashed one way, red no link, grey dotted not in the mesh), the registry host starred. The old matrix stays in the DOM, visually hidden, for screen readers.

## 9d. Reachability map

The project Overview's "Reachability" panel is a React Flow graph (`src/pages/projects/ReachMap.tsx`, lazy), left to right: domains and the public port, Traefik, each server's edge proxy, its app. A line takes its worst hop's color (green and animated works, amber a warning, red stops, grey dotted not checked because an earlier hop stops it), and a red line is labelled with the hop that stops it. Below it, the failing hops with why, in words; the full list of hops stays in the DOM, visually hidden, for screen readers.

## 9a. Known gaps (core screens)

axe (WCAG 2 A/AA + best practices) is clean on our pages in both themes. What remains comes from `src/core/`, which we don't edit:

- Core's generated list pages (servers, plans, roles, policies, users, envs) have no `h1` and an unlabelled select-all checkbox, and their card/table toggle switches to core's generic table (our card override is the designed view).
- Core's breadcrumb renders the home crumb as a bare icon link; the shell labels it ("Home") after each navigation (`src/layouts/console/index.tsx`).
- Base UI tooltips and popovers portal outside the landmarks (axe "region", best practice only).

Raise these upstream with thunder-ui rather than patching core.

## 10. Rules for future changes

- Start every page with `PageHeader`; build with the kit; add new patterns to the kit (and to §5) first.
- No hard-coded colors (`text-sky-600`, `bg-[#…]`) outside `lib/hues.ts` and the tokens; status always through `StatusBadge` or `StatusDot`.
- Lists are `DataTable` unless a card grid is clearly better; dense rows, 13 px.
- **Folders and parents live in the list's own table** (owner, 2026-12-04): a folder is a collapsible group row (`groups`) whose checkbox selects everything in it, with the folder's menu in the sticky end cell; an item with children (a machine's partitions) expands in place (`subRows`). No folder cards above a list and no separate folder page or `?folder=` view; selection, bulk actions and search work across folders. Apply this to any list that gains folders or parent/child items.
- Charts only through `src/components/charts/` presets.
- Reads only through `src/lib/queries.ts` + `useCached`; sizes, money inputs and dates only through `src/lib/format.ts`.
- Each control is gated on its own permission: a panel readable with one permission still hides (or disables) the actions that need others.
- Counts go through i18next plurals: `t("{{count}} projects", { count })` and `_zero`, `_one`, `_two`, `_few`, `_many` beside the key (the key itself is the "other" form). Arabic uses all of them; English uses `_zero` and `_one` and repeats its plural in the rest, so both files keep the same keys.
- Check light, dark, phone and Arabic before calling a UI change done; run axe on the page (both themes).
- No palette colors (`text-amber-700`, `bg-sky-500/10`) on content: status tokens (`bg-warning-soft text-warning-foreground` …) and `text-brand-text` for orange text.
- Panels `rounded-[10px]`, inner boxes `rounded-lg`; no gradients, glass or large icon tiles on content.

---

## 11. Lessons from the redesign (don't repeat these)

Each of these shipped, was caught after the redesign, and was fixed. Check new UI against this list.

### Base UI and shadcn primitives

- **Menu labels live inside a group.** `DropdownMenuLabel` outside `DropdownMenuGroup` throws Base UI error #31 and takes the whole route down ("Unexpected Application Error"). Same for `SelectGroupLabel` / `CommandGroup` headings: use the parent the primitive expects.
- **`CommandDialog` needs a `<Command>` inside it** (this shadcn version doesn't add one); without it cmdk crashes on open.
- **Clicks inside a portal bubble through React, not the DOM.** A menu opened from a table cell is portalled to `body`, yet its item clicks reached the row's `onClick` and opened the project (a 404 at `/projects/p1/p1`). `DataTable` rows now ignore events whose target isn't inside the row; any other clickable container holding a menu, dialog or popover needs the same `currentTarget.contains(target)` check.
- **Menus must offer a way forward.** "Move to folder" with no folders showed a dead end; it now has "New folder…", which creates the folder and moves the projects into it. Hide actions that do nothing in the current state ("Take out of the folder" only inside a folder).
- **One page frame for core and custom screens.** Our pages were 1600 px with 24 px sides while core's were 1152 px centred, so Servers looked indented next to Private network. Width comes from core's container token, gutters from the shell; pages set neither.
- **Size overrides must match the primitive's selector.** `SelectTrigger` sets its height with `data-[size=sm]:h-8`, which beats a plain `h-7`; override with `data-[size=sm]:h-7` (same for radius and padding). In a 32–36 px bar, controls are 28 px (`h-7`) with `rounded-md`, never the default pill.
- **Every page must scroll** (2026-12-09: Servers, Wallet and core's other lists didn't). The shell is one screen tall and clips; our `Page` scrolls itself, and `#main` scrolls whatever doesn't. `Refresher` (core's pull-to-refresh) renders no wrapper in the browser: its wrappers are `height: 100%; overflow: hidden` and clipped everything below the fold. Check a long list on every new page.
- **Terminals copy with Ctrl+Shift+C** (Ctrl+C is the shell's interrupt), and "Copy output" takes the selection, else the whole scrollback.
- **Rounded containers clip their children** (`overflow-hidden`), or a sticky/colored header paints square corners over the border (it happened on every `DataTable`).
- **Don't duplicate a control core already renders.** Core's list toolbar has its own cards/table toggle; a second toggle in our card override confused the page. Check what the core screen already shows before adding to it.
- **Never format vendored code.** Running prettier on `src/components` reformatted all of bklit's files; format only the files you changed, and keep vendored edits small and marked.
- **`shadcn add` from another registry may overwrite our files** (`@bklit` replaced `src/lib/utils.ts`): dry-run first, then restore anything it overwrote.

### Layout and navigation

- **Persisted UI state uses our own key and a sensible default.** The sidebar read core's `sidebar_state` cookie, which held core navbar's closed default, so it started collapsed for everyone. Own `localStorage` key, open by default, every read/write in `try/catch`.
- **No lonely sections.** A route group with one page renders that page unlabelled at the top, not as a labelled section of one; loose pages stay together at the top instead of landing between groups.
- **Touch targets in the icon rail:** at least ~6 px between 32 px icons (WCAG 2.5.8). Density is for rows of text, not for icon-only targets.
- **Text beside actions needs a basis, not just `flex-1`.** A `min-w-0 flex-1` title next to actions in a wrapping row never wraps: on a phone the actions keep their width and the title shrinks to "Ov…" with its description one word per line. `PageHeader` and the notice banners give the text `flex-[1_1_16rem]`, so the actions drop to their own line instead. Check every new header or banner at 390 px.
- **Things that organize a page belong on that page.** Project groups were a nav item; they're folders on the Projects page. Before adding a nav entry, ask whether it's a page of its own or a way to arrange another page.

### Permissions

- **`get` is not "manage".** Members hold `accessControlPolicies.get` for utility reads, which showed them the admin Policies page. Gate admin pages on a write permission (`create`/`update`) as well as the read one; check what a plain member's role actually holds before relying on a permission for visibility.

### States and data

- **An empty primary list must not hide the rest of the page.** With no projects, the "Deploy your first project" state hid the folders. Empty states replace only what's empty, and their text must match the situation ("No projects yet" vs "Every project is in a folder").
- **Guard every ratio:** `total > 0 ? … : "—"`. Zero totals rendered "Infinity%".
- **Long secondary lists get `limit`** ("Show N more"); a page shouldn't scroll for a minute past a table nobody asked to see in full.
- **Count words:** don't render "1 projects"; use a singular key or i18next plurals.

### Content

- **Every command, config or template is a `CodeBlock` with `lang`** (shell, yaml, dockerfile): highlighted, copyable, `dir="ltr"`. No bare `<pre>`/`<code>` for anything a user copies.
- **Deep links say where they go:** links into the auth app carry the exact tab (`/account?tab=personal` for email verification).
- **Charts:** monotone curves (no overshoot), time-spaced ticks with 24-hour times for short ranges, a blank first tick, enough left margin for unit labels, at most ~240 points, and series hues far apart.
- **Live data needs history on open.** A chart that starts empty every visit hides what just happened: the agent keeps the last 15 minutes at 5-second resolution (beside the 24-hour minute history), and the server chart opens on that window with a 15 min / 24 h toggle.
- **A stream message must fit one chunk when chunks are parsed one by one** (2026-12-13). The metrics history went out as one JSON array; past 32 KB (about 15 minutes of an agent's uptime) the chunker cut it mid-JSON, the chart dropped it and started flat every time. The agent now sends it in batches of 100 samples. Streams read whole (the capacity report) join their chunks first.
- **Contrast:** muted text on muted surfaces needs the darker `--muted-foreground` (52%); verify with axe, don't eyeball.

### How we check

- **See it with data.** Pages were "verified" on an account with no projects, an offline server and no network, so menus, moves and graphs went untested. When the test account lacks data, mock the API in Playwright (`page.route`) and open every menu, dialog and row action, not just the page.
- **Check phones on every page, not one.** Collect the pages from the sidebar and visit each at 390 px: no horizontal page scroll, titles on one line, descriptions at full width.
- **Click every new control once** (menus, toggles, row actions) in the browser before calling it done; a page that renders can still crash on first click.
- **Delegated work is reviewed like our own:** screenshots plus a click-through of each changed page, in light, dark, phone and Arabic, and axe.
- **Local runs use `ENV_TYPE=test`**, including `deno task generate:sdk`.

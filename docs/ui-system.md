# Directwerk UI system

All Next.js apps in this monorepo (`directwerk-studio`, `directwerk-admin`,
`directwerk-web`, `homepage`) share the `@directwerk/ui` package. It is built on
**React Spectrum S2** (`@react-spectrum/s2`) with the S2 `style()` macro,
React Aria primitives, and a warm editorial palette in
`packages/ui/src/styles/base.css`. There is no Tailwind or shadcn layer.

Open findings and the typography/icon consultation live in
[`design-audit.md`](design-audit.md).

## Principles (Design of Everyday Things / Don't Make Me Think)

1. **One primary action per page.** `PageHeader` holds the title and primary
   action; `SectionHeader` holds secondary actions. Ghost/secondary buttons stay
   visually quiet.
2. **Signifiers and feedback.** Interactive controls have visible hover, active,
   and focus states. Never suppress the focus outline without replacing it
   (`.dw-focus-ring` or S2's built-in focus ring).
3. **Obvious state.** Selected items use both a subtle fill (`accent-subtle`)
   and a 2px `accent-900` outline in list and grid mode — no hardcoded blue.
4. **Constraints over instructions.** Destructive actions use `destructive`
   buttons plus `ConfirmDialog`; disabled actions explain why with a hint or
   empty state, not a toast.
5. **Recognition over recall.** Empty, loading, and error states are explicit:
   `EmptyState` with a next action, `Skeleton`/loading text, and `Alert` with a
   retry button.
6. **Self-evident layout.** Consistent page gutters and vertical rhythm make it
   obvious where a page starts and what belongs together.

## Setup

Every app imports the shared theme in `app/globals.css`:

```css
@import '@directwerk/ui/base.css';
```

`base.css` provides:

- S2 page CSS import and low-level resets
- Shared warm palette tokens (`--background`, `--foreground`, `--border`, …)
- Spacing, radius, border, field, and focus tokens (`--dw-*`)
- Shared utilities: `.dw-page-container`, `.dw-focus-ring`, `.dw-link`,
  `.dw-nav-link`, `.dw-select`, `.dw-dl`, `.dw-glass`, `.dw-neo`, `.dw-sheet*`,
  `.dw-skeleton`, `.content-prose`, `.dw-brand*`

App `globals.css` files should hold **app-specific** rules only (studio
`.editor-surface`, web/homepage hero and player effects). Do not redefine shared
palette tokens or `.dw-focus-ring` per app.

`BrandTheme` validates six-digit tenant hex colors, overrides `--dw-primary`,
`--dw-secondary` (and legacy `--primary`/`--secondary`). Put `className="dw-brand"` on `BrandTheme` to enable the tenant
brand wash and glass chrome.

## Tokens

### Color

| Role | Token(s) |
|------|----------|
| Palette | `--dw-primary`, `--dw-secondary`, `--background`, `--foreground`, `--card`, `--muted`, `--muted-foreground`, `--border` |
| Brand glass | `--dw-brand-ink`, `--dw-brand-glass`, `--dw-brand-glass-border`, `--dw-edge-highlight` |
| Borders | `--dw-border-subtle` (dividers), `--dw-border-default` (fields), `--dw-border-strong` (emphasis) |
| Fields | `--dw-field-bg`, `--dw-field-text`, `--dw-field-placeholder`, `--dw-text-muted` |
| Focus | `--dw-focus-ring` (matches S2's blue focus ring; `Highlight` in forced colors) |

In TSX with the S2 macro, use S2 tokens (`layer-1`, `neutral-subdued`,
`accent`, `accent-subtle`, `negative`, `gray-200`, `gray-300`, `'focus-ring'`).
In plain CSS, use the `--dw-*` variables. Never hardcode raw `rgb()`/hex values
except inside a token definition.

### Spacing (4px base)

| Token | px | Typical use |
|-------|----|-------------|
| `--dw-space-1` | 4 | Icon/label micro-gap |
| `--dw-space-2` | 8 | Tight stacks, inline actions |
| `--dw-space-3` | 12 | Control padding, compact card gaps |
| `--dw-space-4` | 16 | Default grid/stack gap, compact panel padding |
| `--dw-space-5` | 20 | Standard panel/card padding (Card, FeatureCard, StatCard) |
| `--dw-space-6` | 24 | Prominent panel padding (AuthCard, EmptyState), section spacing |
| `--dw-space-8` | 32 | `PageStack` gap, page section spacing |
| `--dw-space-10` | 40 | Empty-state vertical padding, large margins |
| `--dw-space-12` | 48 | Auth page vertical padding |
| `--dw-space-16` | 64 | Marketing section spacing |

Page gutters share one responsive token: `--dw-gutter` = 16 / 24 / 32
(mobile / >=40rem / >=64rem, matching S2's `sm`/`lg` breakpoints).
`.dw-page-container`, `AppShell` main and mobile bar, `SiteShell` header, and
the homepage container all use it via `.dw-page-gutter` / `var(--dw-gutter)`.

Rules of thumb:

- Panel padding: **20** standard (`Card`, `FeatureCard`, `StatCard`), **16**
  compact rows (`ListPanelRow`, `EntityListToolbar`), **24** prominent
  (`AuthCard`, `EmptyState`). Panel inner gaps use **16**. Do not invent 28/40
  spacing between sections.
- `PageStack` owns vertical page rhythm (`gap: 32`). `PageHeader` and
  `SectionHeader` add no bottom margin of their own.
- Table cells and alerts use 12px horizontal / 8px vertical padding.
- Native controls use 12px horizontal / 8px vertical padding with 8px radius.

### Radius and elevation

| Token | Value | Use |
|-------|-------|-----|
| `sm` | 4px | Small badges/chips, tiny thumbnails |
| `default` | 8px | Controls (button, input, select), small thumbs |
| `lg` | 12px | Inline notices, segmented containers |
| `xl` | 16px | Cards, panels, dialogs, sheets |
| `full` | 9999px | Pills, round icon badges |

- Panels use `xl`, `layer-1`, and `shadow: elevated` consistently.
- Do not put `elevated` shadow on form controls/selects; border + surface is
  enough.
- Borders are 1px. Use a 2px accent outline only for selected/focus states.
- `corner-shape: squircle` is not currently applied globally; keep radii as
  tokens rather than one-off values.

### Typography

`--s2-font-family-sans` is set to the system UI stack in `base.css`:

```css
system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif
```

S2 components, plain DOM (`body`), and the VitePress docs all use this stack.
The Next.js apps ship no web font. Always set type with the S2 macro `font:` (never
`fontSize:`) so family, size, weight, line-height, and color stay on the ramp.
Raw CSS sizes multiply by `var(--s2-scale, 1)` so touch devices scale like S2.

| Role | S2 token | Where |
|------|----------|-------|
| Page title | `heading-2xl` | `PageHeader` h1, `AuthCard` title, `LegalArticle` title |
| Section title | `heading-lg` | `SectionHeader` h2, `FeatureCard` title |
| Card/panel title | `title` | `CardTitle`, `EmptyState` title, `DialogTitle` |
| Stat value | `title-2xl` | `StatCard` value, admin storage totals |
| Eyebrow/meta | `detail-sm` uppercase bold | `PageHeader`, `StatCard`, `FeatureCard` |
| Body / secondary | `body`, `body-sm`, `ui-sm`, `ui-xs` | copy, metadata, labels, fields |

Compact/marketing variants: `heading` for `SectionHeader` h3 subheads, `title`
for compact card titles, `body-lg` for lead paragraphs, and `heading-3xl` for
marketing hero/section titles. Do not introduce other size tokens.

Weights: `medium` for labels and navigation, `bold` only for titles/eyebrows
(the `font:` shorthand already supplies the role weight).

### Motion

- Durations and easing come from tokens: `--dw-duration-fast` (150ms) and
  `--dw-ease-out`. CSS transitions default to ease-out; springs are reserved
  for direct manipulation.
- Honor `prefers-reduced-motion`: `base.css` disables smooth scrolling, the
  skeleton shimmer, and link transitions; app-specific CSS must do the same.

## Links

- Inline and action text links use `.dw-link` (underlined with a 1px tinted
  underline, full underline on hover, 2px focus ring, ease-out transition).
- Navigation links use `.dw-nav-link` (quiet at rest, underline on hover,
  2px focus ring). `ButtonLink` stays for button-shaped navigation.
- Never suppress the focus ring; custom controls keep `.dw-focus-ring`.

## Icons

Use `@react-spectrum/s2/icons/*` for all functional icons. Do not import an
icon package or hand-draw SVGs for standard actions.

- Brand artwork (the Directwerk waveform mark) and decorative illustrations
  (`HomeHeroMotif`) stay custom SVG.
- S2 buttons size and color their icon child automatically — pass the icon
  directly (`<Play aria-hidden="true" />`).
- Standalone icons default to 20px; use 16px inside compact links/controls via
  `UNSAFE_style={{width: 16, height: 16}}` (the S2 `styles` type currently
  rejects `size`).
- Icon-only controls need an `aria-label` and `title`; mark decorative icons
  `aria-hidden="true"`. Typographic punctuation (`·`, `—`, `…`) stays text.

## Layout and content utilities

- `PageStack` — vertical page rhythm (`gap: 32`); use on every page.
- `PageHeader` — page title, description, primary action.
- `SectionHeader` — section title/description/action (`h2` or `h3`).
- `.dw-page-container` — public-site content width (`max-width: 1152px`,
  padding-inline `var(--dw-gutter)`), used by `directwerk-web`.
- `.content-prose` — sanitized HTML bodies from articles/episodes/shownotes.
- `.dw-select` — native `<select>` styling; grows to a 44px touch target on
  coarse pointers.
- `.dw-focus-ring` — focus ring for custom controls that clear the UA outline.
- `.dw-link` / `.dw-nav-link` — shared text and navigation link affordances;
  add `.dw-focus-ring-inverse` when a link sits on an accent-colored surface.
- `.dw-page-gutter` — applies the responsive `--dw-gutter` inline padding.
- `.dw-control-44` — raises the S2 control height to a 44px touch target.
- `.dw-icon-button` — fixed 44×44 icon-only control (mobile triggers, dialog close).

Each Next.js config includes:

```ts
transpilePackages: ['@directwerk/ui']
```

## Component choices

- `SiteShell`: public tenant sites and subscriber surfaces, responsive header
  navigation.
- `AppShell`: authenticated application areas with responsive sidebar.
- `PageHeader`, `PageStack`, `SectionHeader`: page framing.
- `Card`, `FeatureCard`, `StatCard`, `ListPanel`, `EntityListSection`: panels
  and lists.
- `EmptyState`: empty collections and first-run guidance with a next action.
- `AuthCard`: login, registration, invitation, password flows.
- `ResponsiveTable` + `Table`: horizontally scrollable tables.
- `Alert`, `Dialog`, `Sheet`, `ConfirmDialog`: feedback and blocking flows.
- `Skeleton`, `Progress`: loading feedback.

Use direct imports to preserve bundle splitting:

```tsx
import {Button} from '@directwerk/ui/components/button'
```

Do not create a package barrel file.

## Migration checklist

1. Replace unscoped global element styles and raw colors with tokens.
2. Replace native/ad-hoc controls with shared components where behavior is
   unchanged.
3. Preserve accessible names and existing test semantics.
4. Verify keyboard focus, narrow-screen layout, loading, errors, and empty data.
5. Run `pnpm test`, `pnpm typecheck`, and `pnpm build` from the repo root (see
   [`.github/workflows/ci.yml`](../.github/workflows/ci.yml)).

New pages: [`frontend-pages.md`](frontend-pages.md).

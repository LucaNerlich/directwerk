# Design consistency audit — all frontend apps

Scope: `directwerk-studio`, `directwerk-admin`, `directwerk-web`, `homepage`,
shared `packages/ui`, and the VitePress docs site (`directwerk-docs`).

Method: scanned every `.tsx`/`.css` file (excluding `node_modules`/`.next`) for
S2 `style()` macro usage, raw CSS, hardcoded colors, radii, borders, fonts, and
icons; read the shared components, app shells, layouts, and representative
pages. Counts below are from that scan.

Principles used: *The Design of Everyday Things* (affordances, signifiers,
feedback, constraints, conceptual model) and *Don't Make Me Think*
(self-evident pages, obvious clickability, clear hierarchy, no needless
choices).

---

## 1. What was inconsistent

### 1.1 Spacing (margins, padding, gaps)

The S2 macro uses a 4px grid, but app code picked arbitrary steps:

| Property | Values found (usage count) |
|----------|----------------------------|
| Panel `padding` | 16 (29×), 20 (15×), 12 (12×), 24 (8×), 4 (5×), 8 (4×) |
| `paddingX` | 12 (33×), 16 (23×), 8 (16×), 4 (16×), 24 (3×) |
| `paddingY` | 8 (33×), 12 (16×), 2 (12×), 4 (8×), 40 (6×), 32 (4×), 48 (3×) |
| `gap` | 8 (377×), 16 (162×), 12 (136×), 4 (81×), 24 (33×), 20 (20×), 32 (9×), 2 (5×) |
| `marginTop` | 12 (33×), 4 (31×), 8 (27×), 16 (17×), 40 (7×), 24 (6×), 32 (5×) |

Concrete defects fixed:

- **Double header spacing**: `PageHeader` had `paddingBottom: 24` and every page
  wrapped it in `PageStack` (`gap: 32`), producing 56px below every page title
  (138 usages). `PageHeader` now contributes no margin; `PageStack` owns rhythm.
  A leftover `paddingBottom: 0` override in `episode-detail-client.tsx` was
  removed.
- **Panel padding mismatch**: `Card` used 16 while `FeatureCard`/`StatCard` used
  20 for the same surface. Standard panels are now 20; compact rows/toolbars
  stay 16; prominent flows (auth/empty) use 24.
- **Table density**: table cells used `padding: 8`, tighter than every other
  row primitive. Now 12px horizontal / 8px vertical, matching alerts and fields.
- **Page gutters** previously differed (`AppShell` main 16/24/32px,
  `.dw-page-container` 16/24px, homepage `.marketing-container` 20/32px).
  Later redesign passes unify them on `--dw-gutter` 16/24/32px.
- **Dead Tailwind classes**: `TeamClient.tsx` still used
  `className="flex flex-wrap gap-2"` with no Tailwind installed, so the buttons
  had no gap or wrap. Replaced with an S2 macro.

### 1.2 Borders, radii, elevation

- **Hardcoded selection color**: `EntityListView` grid selection used
  `outlineColor: 'blue-600'`, ignoring tenant branding and differing from list
  selection (`accent-subtle` fill). Both modes now use a 2px `accent-900` inset
  outline; list rows keep the `accent-subtle` fill.
- **Raw colors duplicated**: `base.css`, `directwerk-web/app/globals.css`, and
  `homepage/app/globals.css` each re-declared the same warm palette; `.dw-select`
  and story `.editor-surface` hardcoded `rgb()` pairs that did not match S2's
  `gray-300` field border. All are now `--dw-*` tokens in `base.css`.
- **Focus ring split**: `.dw-focus-ring` lived in `directwerk-studio/app/globals.css`
  only, and used system `Highlight` while S2 uses `#4b75ff/#4069fd`. Moved to
  `base.css` with `--dw-focus-ring` matching S2 (and `Highlight` in forced
  colors). `AppShell`'s sidebar collapse button had no focus ring and a 32px hit
  area; now 36px (matches nav links) with `.dw-focus-ring`.
- **Select drift**: `LevelSelect.tsx` styles a native select with a 36px
  transparent, elevated, `gray-400` field while every other select uses
  `.dw-select` (32px, solid field, 12px padding). Now uses `.dw-select`.
  `.dw-select` also gains a 44px touch target under `pointer: coarse`.
- **Close button overlap**: `DialogHeader` did not reserve space for the
  absolutely positioned close button; long titles could run underneath it.
  Header now reserves 44px end padding.
- **Radius/z-ordering**: radii are 4/8/12/16/full (`sm/default/lg/xl/full`) with
  controls at 8, notices/segments at 12, panels at 16. No `sm`/`pill` one-offs
  remain in shared components.
- **Ghost/link button variants** map to S2 `secondary` + `outline` + borderless
  (`.dw-btn-ghost`). They work visually, but `link` is not a text link and
  `ghost` still carries outline-button semantics. See backlog.

### 1.3 Typography

- `body` used `'adobe-clean-spectrum-vf', 'Adobe Clean', system-ui, sans-serif`
  while S2 emits `var(--s2-font-family-sans, adobe-clean-spectrum-vf),
  adobe-clean-variable, adobe-clean, ui-sans-serif, system-ui, sans-serif`.
  Plain DOM and S2 components could fall back to different system fonts. Body
  now uses the exact S2 stack.
- **The Adobe Clean font is not shipped anywhere** — no `@font-face`, no font
  package, no font files in the repo. The stack falls back to system UI in all
  apps. The VitePress docs override `--vp-font-family-base` to system UI
  directly. So the real rendered font is already the platform system font.
- Mixed `font:` (sets family/size/line-height/weight) and `fontSize:` (inherits
  family/line-height) across 200+ calls; `fontWeight: 'bold'` (75×) vs
  `'medium'` (176×) used interchangeably for labels/titles.
- Raw CSS sizes ignore S2's responsive scaling (`--s2-font-size-base` is 14px
  on fine pointers and 17px on touch, `--s2-scale` 1.25). Fixed `rem`/`px`
  values in `.dw-select`, `.dw-dl`, `.content-prose`, `.editor-surface` do not
  scale on touch devices.
- Type roles are inconsistent: page title `heading-2xl` vs stat value
  `title-2xl` vs dialog `title-xl` vs auth `heading-xl` vs card `title`; eyebrow
  is `detail-sm` uppercase bold in shared components, while homepage uses
  `SectionLabel`/`dw-hero-brand` with custom clamp sizes.

### 1.4 Icons

- S2 icons are used in only ~20 places (editor toolbar, view toggle, theme
  toggle, mobile menu, dialog close). **417 S2 icons are available** and include
  replacements for every custom glyph in the repo.
- Custom inline SVGs: `directwerk-web/components/player/PlayerIcons.tsx`
  (Play/Pause filled, Close stroked — mixed styles, Close duplicates S2 `Close`),
  `HeaderSearch.tsx` (stroke search glyph; S2 has `Search`),
  `MarketingHeader.tsx` (ExternalIcon stroke; S2 has `OpenIn`; plus the brand
  waveform mark which is legitimately custom).
- Unicode glyph as a control: `AppShell` sidebar collapse uses text `‹`/`›`
  (S2 has `ChevronLeft`/`ChevronRight`). Other unicode (`·`, `—`, `…`) is
  typographic punctuation in prose, which is fine.
- Custom icon sizes 14/16/20 without a rule; interactive icon buttons rely on
  S2 button sizing while web uses `.dw-icon-button`/`.dw-control-44`.

### 1.5 Docs drift

- `docs/ui-system.md` described Tailwind CSS v4, shadcn/ui, and style files
  (`theme.css`, `app-base.css`, `content.css`, `layout.css`, `forms.css`,
  `brand-atmosphere.css`) that no longer exist. Rewritten to match the actual
  S2 + `base.css` architecture.
- `docs/frontend-pages.md` told authors to use Tailwind tokens (`bg-card`,
  `text-muted-foreground`, `border-border`) and `page-container`, none of which
  exist. Corrected to S2 tokens and `dw-page-container`.

---

## 2. Changes applied in this pass

- `packages/ui/src/styles/base.css`: added spacing/radius/border/field/focus
  tokens, centralised warm palette tokens, S2-aligned body font stack, shared
  `.dw-focus-ring`, tokenized `.dw-select`/`.content-prose`/`.dw-dl`/
  `.dw-skeleton`, 44px coarse-pointer select height.
- `directwerk-studio/app/globals.css`: `.editor-surface` uses field/radius/
  focus tokens; removed local `.dw-focus-ring`.
- `directwerk-web/app/globals.css`, `homepage/app/globals.css`: removed
  duplicated `:root` token blocks (now inherited from `base.css`).
- Shared components: `Card` padding 20; `PageHeader` no bottom padding; `Table`
  cell padding 12/8; `DialogHeader` reserves close-button space; `EntityListView`
  semantic selected outline in both modes; `AppShell` rail button 36px + focus
  ring.
- App fixes: `TeamClient` dead Tailwind class → S2 macro; `LevelSelect` →
  `.dw-select`; episode detail removed stale `PageHeader` override.
- Typography (§3) and icons (§4) decisions implemented — system UI stack,
  `font:` migration, type-ramp alignment, S2 icon consolidation.
- Docs: rewrote `ui-system.md`, fixed `frontend-pages.md`, added this audit.

Verified: `@directwerk/ui` tests (64 passed) and typecheck, plus typecheck for
all four Next.js apps; web player/search tests (9 passed) and homepage header
tests (3 passed).

---

## 3. Typography — decision adopted and implemented

**Decision: system UI everywhere, one S2 `font:` ramp.**

- `--s2-font-family-sans` in `base.css` is now
  `system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial,
  sans-serif`; `body` and every S2 component use it, matching the docs site.
  The unshipped Adobe Clean stack was removed. The Next.js apps ship no web
  font.
- All 655 `fontSize:` macro usages across 154 files were migrated to the `font:`
  shorthand. `fontFamily: 'code'` was reordered after `font:` where needed so
  code samples keep the mono stack; explicit `color`/`fontWeight` stay after
  `font:` so they win over the shorthand defaults.
- Type ramp (S2 tokens):

| Role | S2 token | Where |
|------|----------|-------|
| Page title | `heading-2xl` | `PageHeader` h1, `AuthCard` title, `LegalArticle` title |
| Section title | `heading-lg` | `SectionHeader` h2, `FeatureCard` title |
| Card/panel title | `title` | `CardTitle`, `EmptyState` title, `DialogTitle` |
| Stat value | `title-2xl` | `StatCard` value, admin storage totals |
| Eyebrow/meta | `detail-sm` uppercase bold | `PageHeader`, `StatCard`, `FeatureCard` |
| Body / secondary | `body`, `body-sm`, `ui-sm`, `ui-xs` | copy, metadata, labels, fields |

Compact/marketing variants allowed: `heading` for `SectionHeader` h3 subheads,
`body-lg` for lead paragraphs, `heading-3xl` for marketing hero/section
titles. Redundant one-off overrides were removed (Analytics and pricing
`CardTitle` font overrides; web list group headings now use `heading`).
- Raw CSS sizes in `.dw-select`, `.dw-dl`, `.content-prose` multiply by
  `var(--s2-scale, 1)` so touch devices scale like S2.
- Weights: `medium` for labels/nav, `bold` only for titles/eyebrows.

## 4. Icons — decision adopted and implemented

**Decision: one icon library — `@react-spectrum/s2/icons` — for all functional
icons.**

- Deleted `directwerk-web/components/player/PlayerIcons.tsx`; the web player
  now uses S2 `Play`, `Pause`, `Close`.
- Header search trigger uses S2 `Search`; marketing external link uses S2
  `OpenIn`; marketing mobile menu uses S2 `MenuHamburger` / `Close`; `AppShell`
  sidebar collapse uses S2 `ChevronLeft` / `ChevronRight` (16px inside the
  control).
- Only two inline SVGs remain: the Directwerk waveform brand mark in
  `MarketingHeader` and the decorative `HomeHeroMotif` illustration.
- S2 buttons size their icon child automatically (pass the icon directly).
  Standalone icons default to 20px; 16px inside compact links/controls uses
  `UNSAFE_style={{width: 16, height: 16}}` because S2's `styles` type rejects
  `size`.
- Icon-only controls keep `aria-label` + `title`; decorative icons are
  `aria-hidden="true"`. Typographic punctuation (`·`, `—`, `…`) stays text.

---

## 5. Recommended backlog (not applied here)

| Priority | Item | Why |
|----------|------|-----|
| P1 | Fix `link` button variant: render as underlined text link rather than borderless button; audit `ghost` usages | Affordance/signifiers (DMMT) |
| P2 | Make `.dw-page-container` and `AppShell` share a single gutter token (16/24/32) | Removes three gutter scales |
| P2 | Replace remaining ad-hoc panel `style({borderRadius:'xl', backgroundColor:'layer-1', boxShadow:'elevated'})` blocks with `Card`/`FeatureCard` (12 sites) | One panel primitive |
| P2 | Consolidate `SettingsTabs` + `HubSubnav` + `DeskSwitcher` tab patterns | Duplicate tab implementations |
| P2 | Audit homepage-only palette (`--dw-hero-brand`, `.contact-*`) against tokens | Last unshared visual layer |
| P3 | Add visual regression coverage (Playwright screenshots) for shell/panel/table spacing | Prevent drift on future edits |
| P3 | Document dark-mode behaviour per app (homepage follows OS, studio/web use ThemeProvider, admin is light only) | Predictable theming |


---

## 6. Redesign pass — shared foundation (2026-12-30)

Scope: `packages/ui` (tokens, utilities, shared primitives). App layers follow
in separate stacked PRs.

### Before / after

| Area | Before | After | Why |
| --- | --- | --- | --- |
| Page gutters | Web container 16/24, AppShell 16/24/32 | One `--dw-gutter` token 16/24/32 + `.dw-page-gutter` on shells | One responsive gutter scale across shells and pages |
| Text links | Ad-hoc `textDecoration: 'underline'` or no affordance | `.dw-link` / `.dw-nav-link` with hover + 2px focus ring | Obvious clickability and keyboard feedback |
| Input focus targets | Mobile nav triggers 32px; dialog close 32px | 44×44 `.dw-icon-button` hit targets; header reserves 56px | Touch target and close-button overlap |
| Auth card rhythm | Mixed 20px inner gap | 16px step | Consistent 4/8pt scale |
| Headings | Uncontrolled wrapping | `text-wrap: balance` / `pretty` | Balanced headlines, fewer orphans |
| Motion | Ad-hoc timings, no global reduced-motion fallback | 150ms ease-out tokens; reduced-motion rules | Predictable, accessible motion |
| List title links | Plain title text | Underlined via `.dw-link` | Recognizable link affordance |

---

## 7. Redesign pass — directwerk-studio (2026-12-30)

### Before / after

| Area | Before | After | Why |
| --- | --- | --- | --- |
| Hub tabs | `HubSubnav` and `SettingsTabs` duplicated the same `<nav><ul><li><LocaleLink>` markup | Shared `SubnavTabs` primitive, both screens use it | One tab navigation implementation |
| E-mail templates page | Bare `<h1>` and `<p>` outside `PageStack`; inactive module was a plain paragraph | `PageStack` + `PageHeader` + `EmptyState`; platform-disabled warning is an `Alert` notice inside the page | Consistent page framing and explicit empty state |
| Sidebar "Mehr…" | Text-only toggle with `aria-expanded` but no visual state | `ChevronDown` / `ChevronUp` S2 icons, space-between row | Obvious disclosure state |
| Overview empty states | Underlined text links as the next action | `ButtonLink` actions | One clear primary action, obvious clickability |
| Inline links | 15 one-off `textDecoration: 'underline'` styles | Shared `.dw-link` utility | Consistent hover and focus-visible feedback |

---

## 8. Redesign pass — directwerk-admin (2026-12-30)

### Before / after

| Area | Before | After | Why |
| --- | --- | --- | --- |
| Sidebar navigation | Five text-only destinations | S2 `Home`, `UserGroup`, `UserLock`, `History`, `Clock` icons beside each label | Recognition over recall at a glance |
| Storage totals | Three bespoke panel `<div>`s with duplicate padding/shadow | Three `StatCard` primitives | One statistics surface across admin |
| Loading skeletons | Ad-hoc stat/form/table panel styles | `Card` containers for stat, form, and table skeletons | One panel surface for loading states |
| Analytics error | Bare red `<p role="alert">` | Destructive `Alert` with description | Consistent destructive feedback |
| Action links | Unstyled Next `<Link>`s in overview/jobs/audit/header | Shared `.dw-link` (hover + focus ring) | Obvious clickability and keyboard feedback |
| Brand/legal links | No focus styling / mixed underline macros | `dw-focus-ring` and `.dw-link` | Accessible focus and one link affordance |

---

## 9. Redesign pass — directwerk-web (2026-12-30)

### Before / after

| Area | Before | After | Why |
| --- | --- | --- | --- |
| Panel surfaces | 6 components repeated ad-hoc `layer-1`/radius/shadow style blocks | `Card` used for catalog tiles, feed strip, onboarding, locked panels, how-to, account panels | One panel primitive; consistent radius, padding, elevation |
| Episode locked state | Locked panel nested inside a second player panel | One `Card` per state; player/locked/no-audio are siblings | Removes nested panel borders and double padding |
| Account access lists | Separate `ul`/`li` panels with 16px padding | `ListPanel` + `ListPanelRow` rows | Two list surfaces share one list primitive |
| Inline & action links | Mixed ad-hoc underline macros or no affordance | `.dw-link` / `.dw-nav-link` with hover + focus ring | Obvious clickability and keyboard feedback |
| Search hits | Mouse hover did not highlight rows | `onMouseEnter` syncs the active row with keyboard selection | One selection model for pointer and keyboard |
| Hero & skeleton rhythm | 40/56px gaps, 40px offsets | 32/48px gaps, 32px offsets | Back on the spacing scale |
| Mini player | 12/16px padding, 10px safe area, 40px dismiss | 16/24/32px gutter, 8px safe area, 44px dismiss target | Aligns with page gutter and touch target |
| CSS tokens | Hardcoded 999px radii and 16px radius | `--dw-radius-full` / `--dw-radius-xl` | No magic radius values |

---

## 10. Redesign pass — homepage (2026-12-30)

### Before / after

| Area | Before | After | Why |
| --- | --- | --- | --- |
| Container & section rhythm | 20/32px gutters, 64/80px section padding | `--dw-gutter` 16/24/32, 48/64px sections | One gutter scale; tighter, consistent rhythm |
| Off-grid spacing | 28px padding/gaps, 40px section offsets, 20px top margin | 24/32px steps, 32px offsets | Back on the 4/8pt scale |
| Hero play glyph | Unicode `▶` text | S2 `Play` icon | One icon library |
| FAQ affordance | Text `+`, no focus styling on summary | S2 `Add` icon with same rotation, `dw-focus-ring` on summary | Cohesive icons and keyboard visibility |
| Feed builder controls | Raw `<button>` chips and copy pill | Shared `Button` (selected/default, outline) | Hover, focus, pressed and disabled states from S2 |
| Developer bullets | Unicode `→` | S2 `ChevronRight` | Cohesive icon style |
| Contact form CSS | Raw hex/light-dark values, 8px radii | Field/background/radius tokens | Dark mode and token alignment |
| Footer/header links | No hover affordance or min height | `.dw-nav-link` / `.dw-link`, 32px footer rows | Consistent navigation and action link states |
| Brand shell | Duplicated primary/secondary hex constants | `BrandTheme` defaults | One source of brand tokens |
| Docs CTA padding | Card padding plus `CardContent` 24px inner padding (44px total) | Card's 20px panel padding only | One panel inset; `title` type role |

---

## 11. Redesign pass — directwerk-docs (2026-12-30)

### Before / after

| Area | Before | After | Why |
| --- | --- | --- | --- |
| Palette | Separate oklch ramp unrelated to the shared warm tokens | Exact shared warm palette values (light + dark) | Docs, marketing page, and apps read as one product |
| Home feature icons | Per-feature emoji (🏠 🎛️ 📡 🔐 🇪🇺 🧩) | Six cohesive 24px line SVG icons using `currentColor` | One icon language; no mixed emoji style |
| CTA / button radii | 10px one-off, 36px CTA height | 8px control radius, 32px CTA (44px in mobile sheet) | Token-aligned controls matching S2 buttons |
| Feature cards | Seamless same-color border, 0.2s ease | Hairline `--vp-c-divider`, 150ms ease-out, reduced-motion respected | Quiet separation and predictable motion |
| Banner | 36px tall, 13px type, 6px dot | 32px tall, 14px type, 8px dot | On the 4/8pt scale and readable |
| Focus states | No custom focus rings on banner link / CTA / cards | 2px brand focus-visible ring with offset | Keyboard users can see where they are |
| Reading rhythm | Unbalanced headings, default transitions | Balanced headings, pretty paragraphs, reduced-motion opt-out | Calmer reading experience; SPA route jumps stay instant |
| Theme color | `#3a3226` meta | `#3f352b` matching the shared brand token | Browser chrome matches the brand |

# DESIGN.md — cod-commerce design system

The look and feel of the merchant dashboard and the default storefront. Structure and feel follow a large commerce
platform's public design language (calm neutral canvas, ink text, one strong action per view, pill buttons, hairline
cards, soft layered shadows); no third-party name, logo or artwork is used (CLAUDE.md §3a.18).

**Who it is for.** Algerian cash-on-delivery shoppers, mostly on phones, in Arabic (RTL), French and English; and the
merchants who run the stores, often from a phone too. Every rule below starts from a 375 px screen.

## 1. Where the design lives (data, not constants)

| Layer | Where | Who changes it |
|---|---|---|
| Per-store theme: colours, radius, font, page section order and settings | theme JSON v0 — `packages/shared/src/storefront/theme/` (`themeSchema`, `DEFAULT_THEME`, `COMPACT_THEME`) | the theme author; the builder in P8, per store |
| Section components | `apps/storefront/src/theme/registry.ts` (`SECTION_REGISTRY`) | a new section = one schema entry + one registry entry |
| Storefront system scale (type, space, shadow, motion, derived colours) | `apps/storefront/src/theme/styles/tokens.css` (imported by `theme.css` with `layout.css`, `catalog.css`, `checkout.css`), computed from the theme JSON tokens | this file first, then the CSS |
| Dashboard colours | `apps/server/src/config/dashboard-theme.vite.ts` (`DASHBOARD_THEME`, light and dark), given to `vendureDashboardPlugin({ theme })` | this file first, then the data module |

Rules:
- A colour a merchant can choose is theme data. Components never name a hex value; they read a token.
- The storefront derives every other colour (surface, hairline, muted text, focus ring) from the three theme colours
  with `color-mix()`, so a second theme (`STOREFRONT_THEME=compact`, or a P8 store theme) restyles everything without
  a code change.
- The only fixed colours are the semantic ones (danger, success, warning). The label on the primary colour
  (`--color-on-primary`) is computed by the renderer (`onPrimaryColorOf`): white or ink, whichever contrasts more with
  the theme's `colorPrimary`, so a light primary a merchant picks still gets a readable order button.
- Styles use logical properties only (`inline`/`block`, `start`/`end`), so one stylesheet serves RTL and LTR (ADR 0005).
- Frontends hold no business rules (ADR 0017): design changes never move a price, a rule or a validation into the UI.

## 2. Colour

### Default theme (theme JSON `DEFAULT_THEME.tokens`)
| Token | Value | Use |
|---|---|---|
| `colorPrimary` | `#0b6b4f` deep green | the one action per view (Buy now, Confirm order), links that act, focus ring, selected option |
| `colorText` | `#1a1a1a` ink | all text; derived greys come from it |
| `colorBackground` | `#fbfbf5` warm off-white | the page canvas |

Contrast: primary on canvas 6.3:1, white on primary 6.5:1, ink on canvas 16.8:1, muted on canvas 6.3:1.

### Derived (storefront CSS, from the three above)
| CSS token | Formula | Use |
|---|---|---|
| `--color-surface` | background mixed with 3% text | cards, the order summary, the form panel |
| `--color-raised` | `#ffffff` mixed 70% with background | inputs, product cards |
| `--color-hairline` | text at 14% on background | 1 px borders, dividers |
| `--color-control` | text at 50% on background | input borders (3:1 non-text contrast) |
| `--color-muted` | text at 70% on background | secondary text, old price, helper copy (≥ 4.5:1) |
| `--color-primary-soft` | primary at 10% on background | selected option fill, success band |

### Semantic (fixed)
| Token | Value | Use |
|---|---|---|
| `--color-danger` | `#b42318` | field errors, failed notices (6.3:1 on canvas) |
| `--color-success` | `#067647` | confirmation, "delivery available" |
| `--color-warning` | `#93370d` | soft warnings (price changed) |
| `--color-on-primary` | `#ffffff` or `#1a1a1a`, by the primary's luminance | label on the primary button |

### Dashboard (`DASHBOARD_THEME`)
Light: canvas `oklch(0.965 0.004 100)` (warm off-white), raised cards white, ink primary `oklch(0.2 0 0)` (the black
pill), brand green `oklch(0.47 0.1 165)` for brand marks, accents and the focus ring, hairline borders
`oklch(0.89 0.004 100)`. Dark: canvas `oklch(0.16 0.004 160)`, raised `oklch(0.21 0.004 160)`, primary near-white,
brand green lifted to `oklch(0.72 0.12 165)`. The dashboard's radius scale is fixed by its own design tokens (the
`radius` override only reaches a few controls). Status dots are 3:1 or more on the canvas and on a card in both schemes, so
`DASHBOARD_THEME` sets the defaults that were not, plus an orange (`chart-5`) and a pink (`chart-4`); status words in a
badge use the subtle foregrounds (4.5:1). `apps/server/tests/unit/dashboard-theme.test.ts` measures both.

## 3. Typography

Font: **IBM Plex Sans Arabic** (bundled, weights 400 and 600; it covers Latin too) for every store language; the
compact theme uses the system stack. The dashboard uses its own UI fonts with Plex Arabic in Arabic (merchant-shell
`rtl.css`). Two weights only: 400 regular, 600 strong. No thin display cuts: they break down in Arabic.

| CSS token | Size | Line height | Use |
|---|---|---|---|
| `--text-xs` | 0.8125rem (13 px) | 1.5 | badges, fine print |
| `--text-sm` | 0.875rem (14 px) | 1.5 | helper copy, captions, footer |
| `--text-base` | 1rem (16 px) | 1.6 | body, inputs (16 px stops iOS zoom on focus) |
| `--text-lg` | 1.125rem (18 px) | 1.5 | prices, card titles |
| `--text-xl` | 1.25rem (20 px) | 1.4 | section headings, store name |
| `--text-2xl` | clamp(1.5rem → 2rem) | 1.25 | page titles (product name) |
| `--text-display` | clamp(1.75rem → 2.75rem) | 1.15 | the hero headline |

Numbers (prices, order numbers) use `font-variant-numeric: tabular-nums` and sit in a left-to-right isolate inside
Arabic sentences (already done by the formatters).

## 4. Space, size, radius, elevation, motion

- **Space** (4 px base): `--space-1` 4 · `--space-2` 8 · `--space-3` 12 · `--space-4` 16 · `--space-5` 24 ·
  `--space-6` 32 · `--space-7` 48 · `--space-8` 64. Page gutter 16 px on phones, 24 px from 48rem; content max
  width 72rem; reading column 40rem.
- **Target size**: every control is at least 44 × 44 px (`--control-height`), beyond WCAG 2.2's 24 px floor, because
  buyers tap with thumbs.
- **Radius**: the theme token (`none` 0, `sm` 6 px, `lg` 16 px) for cards, inputs and images. Buttons and chips are
  pills — `calc(var(--radius) * 100)` — so a `none` theme gets square buttons and every other theme pill buttons.
- **Elevation**: 0 flat (default) · 1 `--shadow-card` (hairline + two tiny layered shadows: a soft paper halo) ·
  2 `--shadow-overlay` (sticky bars, popovers). No heavy drop shadows.
- **Motion**: `--duration-fast` 120 ms (hover, press), `--duration-base` 200 ms (reveal), easing
  `cubic-bezier(0.2, 0, 0, 1)`. Only colour, opacity and transform animate. `prefers-reduced-motion: reduce` sets the
  durations to 0.

## 5. Components and states

Every interactive component has: rest, hover (pointer devices only), focus-visible (2 px ring in `--color-focus`,
2 px offset, never removed), active/pressed, disabled (opacity 0.5, `not-allowed`), and where it loads, a busy state
(`aria-busy`, label kept, width kept).

| Component | Shape | Notes |
|---|---|---|
| Primary button `.button` | pill, primary fill, white label, 44 px min height, 600 weight | one per view; full width on phones inside the COD form |
| Secondary button `.button-secondary` | pill, transparent, primary outline and label | remove, apply code, secondary actions |
| Text link | ink, underline on hover/focus | |
| Input / select / textarea | radius token, `--color-raised` fill, `--color-control` border, 16 px text, 44 px height | error: danger border + message below, linked with `aria-describedby`, `aria-invalid` |
| Option chip (variant) | pill, hairline border; selected = primary border + `--color-primary-soft` fill, `aria-pressed` | |
| Delivery option | full-width radio card, price at the inline end; checked = primary border + soft fill | |
| Product card | image (1:1, radius token), name (2 lines max), price, old price struck in muted, sold-out badge | whole card is one link |
| Card / panel | `--color-surface`, hairline, radius token, `--shadow-card` optional | order summary, COD form panel |
| Notice | inline block with a start border: danger / warning / success | `role="alert"` for errors, `aria-live="polite"` for updates |
| Announcement bar | primary fill, white, 14 px, centred | |
| Header | store name at the inline start, nav at the inline end, sticky on scroll, 56 px tall on phones | |
| Footer | muted text, hairline top border | |
| Dashboard data table | stock dashboard table; on phones it scrolls inside its card, never the page | plugin pages wrap wide tables in a scroll container |

### States every screen must handle
- **Loading**: skeleton or keep the last content with `aria-busy`; never a blank page. Buttons keep their width.
- **Empty**: one sentence saying what is missing and one action (e.g. cart empty → "Continue shopping").
- **Error**: says what happened and what to do, in the store language; a retry where retrying helps.
- **Success**: the order number, what happens next (the call to confirm), in a success band.

## 6. Layout

- Mobile-first; breakpoints `48rem` (tablet) and `64rem` (desktop), container queries where a section lives in
  different columns.
- Product page: gallery then info then the COD form on phones; gallery and info side by side from 64rem with the
  form under the info.
- Grids: product cards 2 columns on phones, 3 from 48rem, 4 from 64rem (or the section's `columns` setting).
- The COD checkout is one column inside a raised panel (max 36rem): fields, delivery cards, then the order summary
  right above the confirm button, so the buyer sees the total before confirming. DOM order is reading order; CSS never
  reorders it.

## 7. Voice

Short, warm, direct; the buyer is addressed as "you" (French: "vous"). Say what happens next ("We will call you to
confirm your order"), never blame ("Enter a 10-digit phone number", not "Invalid phone"). Same terms everywhere:
"Cash on delivery", "Order", "Delivery". Copy lives in the message catalogues (`packages/shared/src/storefront/i18n`,
dashboard `.po` files), never in components.

## 8. Accessibility checklist (WCAG 2.2 AA)

- Text 4.5:1, large text and UI parts 3:1, in light and dark.
- Targets ≥ 24 px (we ship 44 px).
- Visible focus on every control; focus never hidden under the sticky header (`scroll-padding-block-start`).
- Errors in text, not colour alone; linked to their field.
- `lang` and `dir` on the page root; logical properties only.
- Motion respects `prefers-reduced-motion`.
- No horizontal page scroll at 320 px.

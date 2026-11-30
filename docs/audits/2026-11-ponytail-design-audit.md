# Repo audit 2026-11: ponytail code audit + Shopify-inspired design audit

Umbrella issue: [#389](https://github.com/ChematWalid/cod-commerce/issues/389). Baseline: `main` @ `4a8cf6b3` (P3 merged, P4 not started).

## What this repo does
A multi-tenant cash-on-delivery commerce SaaS for Algeria: a Vendure 3.8.1 backend with one plugin per feature, a
Next.js 16 storefront that renders a data-driven theme, and a merchant dashboard built on Vendure's dashboard.
**Assumed load:** many stores and many concurrent shoppers (ad-spike traffic behind shared carrier IPs), several API
and worker processes sharing Postgres (via PgBouncer) and Valkey.

## How it was done
- **Code (ponytail audit):** three read-only passes, each going deep where a mistake costs most: (1) money and order
  path (order-intake, offers, delivery-pricing, storefront-api, storefront checkout, shared contracts); (2) tenancy,
  auth, rbac, team, rate-limit, platform-* and apps/server; (3) catalog, catalog-import, catalog-packs,
  collections-rules, geo, merchant-shell and every plugin dashboard. Extra rules from the user: every unit does one
  thing (single-purpose), and hand-written code that an installed library already provides is flagged
  "replace with library". New dependencies are a user decision.
- **Design:** the storefront default and compact themes (theme JSON tokens, `render-page.tsx`, `theme.css`, sections)
  and the admin UI (merchant-shell + plugin dashboard CSS) compared with a Shopify-inspired DESIGN.md reference for
  structure and feel only (no third-party names, logos or trademarks). WCAG contrast computed for every pair.
- **Dedupe:** every finding was checked against the open issues; already-filed items are listed per area below and
  not re-filed.
- **Fix policy (user decision: safe fixes only):** fix now = dead code, duplication, clear local bugs, small
  simplifications. Schema/migration, API contract, tenant isolation, money and auth changes, and new dependencies are
  deferred (`after-P3`). UI, styles, theme tokens, `DESIGN.md` and frontend components belong to the **app-design-ux**
  session, which takes the design findings.

## Verdict
Healthy core. Tenant isolation, quote tokens, the intake transaction, secrets, webhook dedupe, the SSRF guard and
upload parsing held up under review. Fix first: **T1** (duplicate ids after a clock step back), then **M1** (possible
duplicate COD order on a retry without localStorage) and **T2** (one slow Valkey command opens a rate-limit gap). The
storefront's accessibility gaps (**D1-D3**: text on light primaries, no focus style, small touch targets) come first
on the design side. Totals: 15 fix-now here, 18 fix-now for
app-design-ux, 18 deferred.

## Ranked findings
Ranked by severity, then by cost of the failure. Ids keep the area prefix: **M** money path, **T** platform,
**C** catalog and dashboards, **D** design.

| # | Id | Severity | Area | Finding | Call | Issue |
|---|---|---|---|---|---|---|
| 1 | T1 | high | tenancy | Snowflake generator re-leases the same worker id after a clock jump back and repeats ids | fix-now (audit session) | [#390](https://github.com/ChematWalid/cod-commerce/issues/390) |
| 2 | T2 | medium | rate-limit | Rate limiter drops its Valkey socket on one slow command, failing every in-flight check | fix-now (audit session) | [#391](https://github.com/ChematWalid/cod-commerce/issues/391) |
| 3 | M1 | medium | storefront | Storefront without localStorage sends a new device id on every submit, so a retry after a lost 201 can place a second order | fix-now (audit session) | [#392](https://github.com/ChematWalid/cod-commerce/issues/392) |
| 4 | M2 | medium | order-intake | Every abandoned-checkout send runs a full signed pricing quote only to read unavailable variants | defer | [#393](https://github.com/ChematWalid/cod-commerce/issues/393) |
| 5 | M3 | medium | storefront-api | The COD form runs two full cart quotes per change (2x load on the per-IP quote bucket) | defer | [#394](https://github.com/ChematWalid/cod-commerce/issues/394) |
| 6 | T3 | medium | platform-outbox | Outbox sweeper holds 500 row locks in an open transaction across Valkey calls that block during an outage | defer | [#395](https://github.com/ChematWalid/cod-commerce/issues/395) |
| 7 | C1 | medium | collections-rules | Automatic collection rebuild inserts members one row at a time under the store lock | defer | [#396](https://github.com/ChematWalid/cod-commerce/issues/396) |
| 8 | D1 | high | storefront-theme | Hard-coded white text on the primary colour breaks contrast for light primaries | fix-now (app-design-ux) | [#397](https://github.com/ChematWalid/cod-commerce/issues/397) |
| 9 | D2 | high | storefront-theme | No focus-visible style in the storefront; "selected" looks the same as "focused" | fix-now (app-design-ux) | [#398](https://github.com/ChematWalid/cod-commerce/issues/398) |
| 10 | D3 | high | storefront-theme | Touch targets under 44 px on the mobile checkout | fix-now (app-design-ux) | [#399](https://github.com/ChematWalid/cod-commerce/issues/399) |
| 11 | D4 | medium | storefront-theme | Disabled button shown only by opacity .5 (label 2.15:1) | fix-now (app-design-ux) | [#400](https://github.com/ChematWalid/cod-commerce/issues/400) |
| 12 | D5 | medium | storefront-theme | Old price at opacity .6 fails AA (4.06:1) | fix-now (app-design-ux) | [#401](https://github.com/ChematWalid/cod-commerce/issues/401) |
| 13 | D6 | medium | storefront-theme | Error colour hard-coded; no success colour | fix-now (app-design-ux) | [#402](https://github.com/ChematWalid/cod-commerce/issues/402) |
| 14 | D7 | medium | storefront-theme | Buttons have no hover/active state; white text declared twice | fix-now (app-design-ux) | [#403](https://github.com/ChematWalid/cod-commerce/issues/403) |
| 15 | D8 | medium | storefront-theme | No spacing or type scale in theme.css, only magic numbers | fix-now (app-design-ux) | [#404](https://github.com/ChematWalid/cod-commerce/issues/404) |
| 16 | D9 | medium | storefront-theme | Input border is full text colour; no hairline token; no input focus style | fix-now (app-design-ux) | [#405](https://github.com/ChematWalid/cod-commerce/issues/405) |
| 17 | D10 | medium | storefront-theme | Sold-out badge is 12 px Arabic with no vertical padding | fix-now (app-design-ux) | [#406](https://github.com/ChematWalid/cod-commerce/issues/406) |
| 18 | D13 | medium | dashboard | Admin warning text fails AA (2.90:1) | fix-now (app-design-ux) | [#407](https://github.com/ChematWalid/cod-commerce/issues/407) |
| 19 | D11 | low | storefront | Leftover global stub stylesheet sets a body colour that does not match the theme | fix-now (app-design-ux) | [#408](https://github.com/ChematWalid/cod-commerce/issues/408) |
| 20 | D14 | low | dashboard | Plugin CSS duplicates RTL rules the merchant shell already applies | fix-now (app-design-ux) | [#409](https://github.com/ChematWalid/cod-commerce/issues/409) |
| 21 | D15 | low | dashboard | Admin radii hard-coded instead of the dashboard's radius variables | fix-now (app-design-ux) | [#410](https://github.com/ChematWalid/cod-commerce/issues/410) |
| 22 | C3 | low | dashboard | The money formatter `formatDzd` is copied five times across dashboards | fix-now (app-design-ux) | [#411](https://github.com/ChematWalid/cod-commerce/issues/411) |
| 23 | C5 | low | dashboard | `LtrRun` is copied in eight plugins | fix-now (app-design-ux) | [#412](https://github.com/ChematWalid/cod-commerce/issues/412) |
| 24 | C6 | low | dashboard | List pager, delete-confirm dialog and page maths are near-copies across dashboards (already drifting) | fix-now (app-design-ux) | [#413](https://github.com/ChematWalid/cod-commerce/issues/413) |
| 25 | C7 | low | dashboard | Three whole-number parsers disagree on the integer cap (offers has none) | fix-now (app-design-ux) | [#414](https://github.com/ChematWalid/cod-commerce/issues/414) |
| 26 | D12 | low | storefront-theme | One radius for everything; no pill shape for CTAs/badges | defer | [#415](https://github.com/ChematWalid/cod-commerce/issues/415) |
| 27 | T4 | low | platform | `describeFailure` and the last-attempt rule are copied in outbox and webhooks instead of reusing platform-jobs | fix-now (audit session) | [#416](https://github.com/ChematWalid/cod-commerce/issues/416) |
| 28 | T5 | low | platform-webhooks | `header()` and `readBody()` duplicated in both webhooks middlewares | fix-now (audit session) | [#417](https://github.com/ChematWalid/cod-commerce/issues/417) |
| 29 | T9 | low | deps | Unused declared dependencies (`@swc/core`, `unplugin-swc`, `@cod/testing`, `@nestjs/core`) | fix-now (audit session) | [#418](https://github.com/ChematWalid/cod-commerce/issues/418) |
| 30 | M6 | low | shared | Deprecated `storefront/order-submit.ts` re-export shim is dead | fix-now (audit session) | [#419](https://github.com/ChematWalid/cod-commerce/issues/419) |
| 31 | M8 | low | offers | Offers normalises discount codes in two places (cart hash vs engine) | fix-now (audit session) | [#420](https://github.com/ChematWalid/cod-commerce/issues/420) |
| 32 | M9 | low | storefront | The storefront client log helper is copy-pasted in 12 files | fix-now (audit session) | [#421](https://github.com/ChematWalid/cod-commerce/issues/421) |
| 33 | M10 | low | storefront | Duplicated JSON-parse and Retry-After guards in the storefront (already disagreeing) | fix-now (audit session) | [#422](https://github.com/ChematWalid/cod-commerce/issues/422) |
| 34 | M11 | low | offers | `PricingService.quote()` and `verifyQuote()` have no production caller | fix-now (audit session) | [#423](https://github.com/ChematWalid/cod-commerce/issues/423) |
| 35 | M13 | low | storefront | `handle-store-api.ts` mixes the province cache read path with the generic relay | fix-now (audit session) | [#424](https://github.com/ChematWalid/cod-commerce/issues/424) |
| 36 | C2 | low | geo | geo's place-name matching is dead code and a second Arabic normaliser | fix-now (audit session) | [#425](https://github.com/ChematWalid/cod-commerce/issues/425) |
| 37 | C9 | low | catalog-import | `IMAGE_CLEANUP` provider is registered but nothing injects it | fix-now (audit session) | [#426](https://github.com/ChematWalid/cod-commerce/issues/426) |
| 38 | C10 | low | catalog-import | `isBlank` is duplicated and the second copy filters nothing | fix-now (audit session) | [#427](https://github.com/ChematWalid/cod-commerce/issues/427) |
| 39 | M4 | low | offers | Pricing snapshot loader awaits 6-7 independent DB reads one after another | defer | [#428](https://github.com/ChematWalid/cod-commerce/issues/428) |
| 40 | M5 | low | storefront-api | Two different commune-code patterns make the shipping quote and the cart quote disagree | defer | [#429](https://github.com/ChematWalid/cod-commerce/issues/429) |
| 41 | M7 | low | offers | Two near-identical cart-to-pricing-request builders must hash the same cart | defer | [#430](https://github.com/ChematWalid/cod-commerce/issues/430) |
| 42 | M12 | low | offers | `PricingService` mixes pricing, token verification and order re-pricing | defer | [#431](https://github.com/ChematWalid/cod-commerce/issues/431) |
| 43 | M14 | low | storefront | Storefront geo and quote fetch caches are hand-written (React Query would replace them) | defer | [#432](https://github.com/ChematWalid/cod-commerce/issues/432) |
| 44 | T6 | low | platform-webhooks | `rawBodyMiddleware` re-implements `express.raw()` | defer | [#433](https://github.com/ChematWalid/cod-commerce/issues/433) |
| 45 | T7 | low | platform | The fail-fast Valkey client is copied in rate-limit, platform-jobs and platform-flags | defer | [#434](https://github.com/ChematWalid/cod-commerce/issues/434) |
| 46 | T8 | low | auth/rbac | Session-cache eviction with timeout duplicated in auth and rbac (already drifting) | defer | [#435](https://github.com/ChematWalid/cod-commerce/issues/435) |
| 47 | T10 | low | platform-webhooks | PlatformWebhooksPlugin also owns the Shop API request-signing guard | defer | [#436](https://github.com/ChematWalid/cod-commerce/issues/436) |
| 48 | T11 | low | rate-limit | Hand-written IPv6 parsing in the rate-limit key; ipaddr.js is installed | defer | [#437](https://github.com/ChematWalid/cod-commerce/issues/437) |
| 49 | T12 | low | tenancy/rate-limit | Two hand-rolled LRU/TTL maps; lru-cache is installed transitively | defer | [#438](https://github.com/ChematWalid/cod-commerce/issues/438) |
| 50 | C4 | low | dashboard | Currency symbol and locale hard-coded in dashboard translations and code | defer | [#439](https://github.com/ChematWalid/cod-commerce/issues/439) |
| 51 | C8 | low | geo | geo's `LruAvailabilityCache` is a hand copy of tenancy's `LruHostCache` | defer | [#440](https://github.com/ChematWalid/cod-commerce/issues/440) |

### Needs a user decision (new dependency)
- **T12 / C8:** declare `lru-cache` (installed transitively) to replace three hand-written LRU/TTL caches, or move
  one in-house class to `packages/shared` without a new dependency.
- **T11:** declare `ipaddr.js` (installed transitively) for the rate-limit IPv6 key.
- **T6:** declare `express` in platform-webhooks to use `express.raw()`.
- **M14:** `@tanstack/react-query` in the storefront: recommendation is **not** to add it (bundle size on mobile).

### Comment added to an existing issue
- #247 widened: the collections image card has the same newest-100-images limit
  (`plugins/collections-rules/dashboard/queries.ts:135`).

## Not checked
Read only for callers or skimmed: most of offers (dashboard, admin services, engine stages), delivery-pricing CSV and
carrier sync, storefront-api catalog/search/projection, order-intake visitors/spool internals, team and most of
rbac/auth flows, platform-health/metrics/partitions, packages/config and packages/testing sources, apps/server env,
seeds and migrations, catalog write adapters, catalog-import export and HTML parsing. Nothing was run during the
audit; findings come from reading and grepping the whole tree. Touch-target sizes are computed from CSS, not measured.

## Appendix A: money and order path (full findings)

Scope: plugins/order-intake, plugins/offers, plugins/delivery-pricing, plugins/storefront-api, apps/storefront/src (checkout, cart, store-api relay), packages/shared/src (intake, pricing, storefront contracts). Read-only audit, 2026-11-29.

Overall: the core money path (quote token sign/verify, cart hash, intake decision, intake transaction, Vendure writer, usage counters, delivery quote) holds up. I found no wrong-total bug in it. The intake transaction design (advisory locks, claim re-check, unique index, total check against Vendure) is sound, and most edge cases are already filed in #326, #335 and #343. The new findings below sit at the edges: storefront retries, load multipliers, and duplicated helpers.

### New findings

#### M1. A storefront without localStorage sends a new device id on every submit, so a retry after a lost 201 places a second order
- **Where:** `apps/storefront/src/checkout/device-id.ts:15`, called from `apps/storefront/src/checkout/use-submit-order.ts:84` (and `use-abandoned-checkout.ts:40`)
- **Severity:** medium. **Category:** bug
- **Case:** a buyer is in an in-app webview with storage blocked, so `browserCartStorage()` returns null. They tap "Confirm" and the order is placed (201), but the answer is lost in transit (the network drops), so the form shows "failed". They tap again with the same held token. `deviceIdOf(null)` makes a new uuid. On the server, `replaysClaim` (`plugins/order-intake/domain/replay.ts:103`) sees a different device and answers `used`. The storefront then re-quotes (`submit-order.ts:67`) and asks the buyer to confirm again. They confirm, and a second pending COD order is placed for the same cart. The D3409 replay window exists for exactly this double tap, and it is defeated.
- **Smallest fix:** keep one fallback id per page in module memory, the way `islandDeviceId` (`apps/storefront/src/visitors/visitor-beacon.ts:89`) already does. Fold that helper into `deviceIdOf` so both callers share it, which also removes the near-copy.
- **SAFE-FIX:** fix-now. Local client bug; no contract, schema or money change.
- **Related:** #343 notes the abandoned-checkout extra rows from the same cause, but not the duplicate-order effect.

#### M2. Every abandoned-checkout send runs a full pricing quote just to learn which variants the store sells
- **Where:** `plugins/order-intake/application/abandoned-checkout.service.ts:114`
- **Severity:** medium. **Category:** scale/speed
- **Case:** a buyer types their name, phone, wilaya and commune. That is 4 debounced sends (`ABANDONED_DEBOUNCE_MS`). Each one runs `pricing.quote(..., 'assume_new_buyer')`: the variant gate, collection memberships, the store's whole active offer set, every offer's `configSchema.safeParse`, the engine pipeline, and an HMAC token signature. All of it is thrown away except `unavailableVariantIds`. During an ad spike this sits on top of the live quotes (see M3) and is bounded only by the 600/min/store bucket. In other words, up to 600 full engine runs a minute per store for nothing.
- **Smallest fix:** add a small `SellableVariantsPort` in order-intake, backed by the offers' existing `VARIANT_GATE` / `UnitPriceSource.pricesOf`, which is already one query. Use it instead of the quote.
- **SAFE-FIX:** defer. It needs a new cross-plugin port and export from offers.

#### M3. The COD form runs two full, signed cart quotes for every change
- **Where:** `apps/storefront/src/checkout/cod-form.tsx:79-93` (`useQuotes`: `selected` plus `other`)
- **Severity:** medium. **Category:** scale
- **Case:** the second quote exists only to print the price on the radio button that is not selected (D3301). Each debounced change of phone, wilaya, commune or delivery type therefore costs 2 engine runs plus 2 snapshot loads, and both count against the same 120/min `storefront-quote` per-IP bucket. Example: 30 buyers behind one carrier CGNAT address during an ad spike each make 3 changes in a minute. That is 180 quotes, over the 120 cap, so buyers see "could not compute the price" and cannot submit (`quoteVerdict` → `quoteFailed`). With one quote per change it would be 90, under the cap.
- **Smallest fix:** have the cart quote return the other method's delivery price, after the engine's waiver, as one extra field (for example `delivery.otherMethodPrice`). The radios then read one quote.
- **SAFE-FIX:** defer. It changes the public quote contract.
- **Related:** #326 (line 93) records that the per-IP bucket is shared across stores. This finding is the 2x multiplier on top of that.

#### M4. The pricing snapshot loader awaits 6–7 independent DB reads one after another
- **Where:** `plugins/offers/application/pricing-snapshot.loader.ts:104-115`, and `plugins/delivery-pricing/infrastructure/typeorm-fee-group.repository.ts:152-158` (group → rate → commune)
- **Severity:** low. **Category:** speed
- **Case:** one cart quote waits on unit prices, then memberships, then active offers, then codes, then shipping (store settings → group → rate → commune → town → weights), then buyer count, then per-buyer usage. Active offers, codes and shipping depend only on the request and the prices, not on each other. At about 1–2 ms per pooled round trip, a storefront quote waits roughly 10 serial round trips where 4 levels would do. Intake runs 2 of these per order (`intake.service.ts:206`), and the form runs 2 per change (M3).
- **Smallest fix:** `Promise.all` over offers, codes and shipping in `load()`. In `quoteRows`, read rate and commune in parallel or in one query.
- **SAFE-FIX:** defer. Inside the intake transaction the reads share one connection and gain nothing, so measure the gain on the storefront path first. #325 (snapshot cache) is complementary, not the same fix.

#### M5. Two different `TOWN_ONS_PATTERN`s make the shipping quote and the cart quote disagree on the same commune text
- **Where:** `packages/shared/src/storefront/checkout-constants.ts:6` (`/^\d+$/`) vs `plugins/delivery-pricing/domain/constants.ts:25` (`/^[1-9]\d{0,5}$/`). The conversion is `plugins/storefront-api/infrastructure/delivery-quote.adapter.ts:154` (`Number(body.townOns)`) vs `plugins/delivery-pricing/infrastructure/offers-shipping-quote.adapter.ts:320` (`townOnsOf`).
- **Severity:** low. **Category:** bug (callers disagree)
- **Case:** a client sends `townOns: "01601"` for Algiers commune 1601.
  - `POST /store/shipping-quote` accepts it, reads `Number("01601") = 1601`, and answers resolved with a price.
  - `POST /store/cart-quote` passes the shared schema too, but `townOnsOf("01601")` fails the delivery pattern, so the delivery is unresolved and the form says "not delivered".
  - The web storefront always sends `String(codeOns)`, but ADR 0017 mobile clients may not.
- **Smallest fix:** one pattern in `packages/shared` (`^[1-9]\d{0,5}$`), used by both schemas and by `townOnsOf`. `deliveryRequestOf` should use the same parser.
- **SAFE-FIX:** defer. It tightens a public input contract.
- **Related:** #335 T5 (the `communeOns` integer range).

#### M6. The deprecated `storefront/order-submit.ts` re-export shim is dead
- **Where:** `packages/shared/src/storefront/order-submit.ts:1-15`, re-exported by `packages/shared/src/storefront/index.ts:13`
- **Severity:** low. **Category:** lean
- **Case:** its TSDoc says it stays "until it imports the intake module (plan Task 11)". The storefront now imports these names from `@cod/shared`, which also gets them through `./intake`. The whole tree (apps, plugins, packages, scripts) has no import of `storefront/order-submit` except `packages/shared/tests/intake/intake-contracts.test.ts:19` (`legacySubmit`). It is a second export path for 9 names that must stay in sync.
- **Smallest fix:** delete the file, its line in `storefront/index.ts`, and the `legacySubmit` assertions.
- **SAFE-FIX:** fix-now. Dead code; the root export surface is unchanged.

#### M7. Two near-identical "engine request of a storefront cart" builders must hash the same cart
- **Where:** `plugins/storefront-api/infrastructure/offers-cart-pricing.adapter.ts:107` (`pricingRequestOf`) and `plugins/order-intake/domain/intake-request.ts:84` (`intakeQuoteRequestOf`)
- **Severity:** low. **Category:** lean (near-copies that must change together)
- **Case:** the quote token's cart hash is checked by rebuilding the request at intake. The two builders already differ in one detail: storefront omits `codes` when undefined, intake always sends `[]`. Today the hash agrees only because `tokenCartOf` maps `undefined` to `[]`. Adding a field to one builder (for example order-form add-ons) and not the other would make every storefront order fail verification with `cart_mismatch` and loop on 409.
- **Smallest fix:** one exported `pricingRequestOfCartBody(body)` in `packages/shared/src/intake/order-draft.ts`, next to `quoteRequestOfDraft`, used by both plugins.
- **SAFE-FIX:** fix-now. Pure move; the request and the hash stay byte-identical (cover it with the existing cart-hash tests).

#### M8. The offers plugin normalises discount codes in two places
- **Where:** `plugins/offers/domain/token/cart-hash.ts:68-69` (`normalisedCodes`: `trim().toUpperCase()`) re-implements `plugins/offers/domain/engine/codes.ts:14` (`normaliseCode`), which the engine and `typeorm-offer-code.repository.ts:88` use.
- **Severity:** low. **Category:** lean
- **Case:** if `normaliseCode` changes (for example to fold Arabic-Indic digits, so `عيد٢٠` matches the stored `عيد20`), the engine accepts the code but the cart hash still keys it the old way. Two spellings of one code then give two hashes for the same cart, which breaks "code spelling does not matter" (D2406) in the token.
- **Smallest fix:** `[...new Set(codes.map(normaliseCode))].sort()`.
- **SAFE-FIX:** fix-now. Identical output today.
- **Related:** the storefront's third copy (`code-feedback.ts:12`) is already filed in #326 (line 59).

#### M9. The storefront client log helper is copy-pasted 13 times
- **Where:** `error instanceof Error ? error.name : typeof error` plus `console.warn(JSON.stringify({ level, event, errorClass }))` in 12 files: `checkout/{use-submit-order,live-quote,relay-order-port,device-id,last-order,use-provinces,attribution,abandoned-checkout}.ts`, `client/cart-store.ts`, `visitors/visitor-beacon.ts`, `store-api/handle-store-api.ts`, `revalidate/handle-revalidate.ts`
- **Severity:** low. **Category:** lean (duplicated helper)
- **Case:** a change to the log shape, for example adding `storeId` or sending the logs to Sentry (already a dependency), means 13 edits. Missing one leaves that event out of whatever ingest filter is built on the new shape.
- **Smallest fix:** one `logClientIssue(level, event, error?)` module in `apps/storefront/src`, used by all 12 files.
- **SAFE-FIX:** fix-now.

#### M10. Duplicated JSON-parse and Retry-After guards in the storefront
- **Where:** `parsedJson` in `apps/storefront/src/checkout/last-order.ts:45` and `apps/storefront/src/store-api/relay-policy.ts:62`. `RETRY_AFTER_SECONDS = /^[1-9][0-9]*$/` in `checkout/relay-order-port.ts:22` vs `RETRY_AFTER_SECONDS_PATTERN = /^[1-9][0-9]{0,3}$/` in `store-api/constants.ts:40`.
- **Severity:** low. **Category:** lean
- **Case:** the two Retry-After checks already disagree. The browser accepts `Retry-After: 99999` where the relay would drop it. Today only the relay's output reaches the browser, so nothing breaks, but the bound lives in two places.
- **Smallest fix:** export one `parseJsonOrUndefined` and one Retry-After pattern, and import them in both places.
- **SAFE-FIX:** fix-now.

#### M11. `PricingService.quote()` and `PricingService.verifyQuote()` have no production caller
- **Where:** `plugins/offers/application/pricing.service.ts:123` and `:146`
- **Severity:** low. **Category:** lean (dead code)
- **Case:** I grepped plugins, apps and scripts. Every production caller uses `quoteForScope`, `verifyQuoteForScope` or `verifyQuoteSignature` (storefront-api adapter, order-intake adapter, `OrderAddonService`, and `apps/server` isolation tests through `quoteForScope`). The active-store variants are used only by about 30 call sites in `plugins/offers/tests/unit/pricing-service*.test.ts` and `pricing-snapshot-source.test.ts`. They are a second public entry to token verification that no API surface uses.
- **Smallest fix:** delete both methods and point the unit tests at `quoteForScope` / `verifyQuoteForScope`.
- **SAFE-FIX:** fix-now. Dead code; mechanical test edits.
- **Not flagged:** `repriceOrder*` and `OrderAddonService`, which are unused too but are seams planned for P4.S3/P4.S1.

#### M12. `PricingService` mixes three use cases
- **Where:** `plugins/offers/application/pricing.service.ts:119-272`
- **Severity:** low. **Category:** single-purpose
- **Jobs mixed:**
  1. pricing and signing a cart (`quote*`, `price`, `evaluate`);
  2. verifying a token (`verify*`, which only delegates to `QuoteSigner`);
  3. re-pricing an existing order's edit (`reprice*`, with `parseOrderUsage` / `parseStoredTotal`, the P4 order-edit use case).
- **Case:** a change to the P4 order-edit flow (for example adding the delta rule for add-on lines) edits the same class that storefront checkout and intake depend on, and its tests are spread over 7 `pricing-service-*.test.ts` files that all build the full service.
- **Smallest fix:** move `reprice*` into an `OrderRepriceService` that shares `evaluate`, and let intake/storefront call `QuoteSigner` for verification through a small `QuoteVerifier`.
- **SAFE-FIX:** defer. It changes an exported class used by 3 plugins.

#### M13. `handle-store-api.ts` mixes the province cache read path with the generic GET/POST relay
- **Where:** `apps/storefront/src/store-api/handle-store-api.ts:84-112` (province allow-list and cache) vs `:121-184` (generic relay)
- **Severity:** low. **Category:** single-purpose
- **Case:** the cached province reads with their per-code allow-list (D3314) and the signed generic relay share one module. The two open #326 bugs on this file (lines 16 and 24: the body read outside `guarded`) are in the relay half, and fixing them means re-testing the province half's deps too.
- **Smallest fix:** move `storeListsProvince` and `provincesAnswer` into `store-api/provinces-answer.ts`.
- **SAFE-FIX:** fix-now. File split, no behaviour change.

#### M14. The storefront's geo and quote fetch caches are hand-written
- **Where:** `apps/storefront/src/checkout/use-provinces.ts:14-64` (module `Map` cache, listeners, retry on failure) and `apps/storefront/src/checkout/live-quote.ts:147-248` (debounce, abort, stale-answer drop)
- **Severity:** low. **Category:** replace-with-library, **needs-new-dependency**
- **Case:** about 150 lines re-implement what `@tanstack/react-query` provides (dedupe per key, abort, retry, stale answers). React Query is installed in the workspace (offers and delivery-pricing dashboards) but is not a dependency of `apps/storefront`.
- **Recommendation:** keep the current code. Both pieces are small and tested, and the storefront bundle size matters on Algerian mobile. Listed only because the brief asks for every replace-with-library case.
- **SAFE-FIX:** defer (needs-new-dependency, user decision).

### Already filed (not repeated)
- Cart-quote phone read by `phoneE164Schema` vs the draft's `buyerPhoneSchema` (landline or foreign phone priced, then the draft is refused): #326 lines 69 and 73.
- The storefront copies the engine's code normalisation (`code-feedback.ts:12`): #326 line 59.
- The per-IP `storefront-quote` bucket is shared across stores and both quote endpoints: #326 line 93 (M3 adds the 2x multiplier).
- No per-store pricing snapshot cache (each quote, and both intake quotes, reload the offer set): #325.
- `perBuyerUses` loads every order row of the phone: #335 T7.
- Guest customer per business vs buyer lock per store, and the unsalted guest email hash: #335 T6/T8.
- `bh` signed from the requested option, not from what was read: #335 T3.
- Replay 201 rebuilt from the replaying draft: #335 T8/T9.
- Held duplicate answering 201 without an order number: #334.
- `communeOns` integer range vs the 16-digit `townOns`: #335 T5 (related to M5).
- Abandoned rows multiplied without localStorage: #343 (related to M1, which is the duplicate-order consequence).
- Product card and product page prices formatted with a hardcoded `'DZD'` (`formatDzd`, `packages/shared/src/storefront/i18n/catalogue.ts:97`) while checkout uses `quote.currency`; `ORDER_COUNTRY_CODE = 'DZ'` (`plugins/order-intake/domain/constants.ts:115`); `ALGERIA_COUNTRY_CODE` in the quote phone reader: the data-driven country/currency work in #304.
- Overweight from product weight only on the shipping quote vs packs: #361.

### Checked and found sound (no finding)
- Quote token: HMAC verified before the payload is trusted, constant-time compare, an expiry that fails closed, business/store/cart-hash binding, and a phone keyed by HMAC.
- Intake: the request is rebuilt server-side (channel forced to `storefront`, add-ons forced to empty), and the decision rules a–e. The transaction does the quote lock, claim re-check, buyer lock and snapshot re-check, then the Vendure order. Vendure's `totalWithTax` is checked against the token total, and the quote custom fields are `public: false, readonly: true`. The COD payment is restricted to intake contexts through a WeakSet.
- Usage counters: guarded `UPDATE ... WHERE usageCount < limit`, scoped to the store.
- Delivery quote: invalid or negative stored prices are refused, overweight is in integers, and a buyer can never set `waive`.
- Storefront: no price is kept in the cart or computed in the browser. The summary only formats quote fields. The relay strips `storeId`/`businessId`, checks the origin, and caps the body.

### Not read (or only skimmed)
- `plugins/offers`: the dashboard UI, offer admin/lifecycle/stats/codes-generation/app-type services, `kinds/*` other than `bxgy`, most of `domain/engine` (pipeline, candidates, combine, eligibility, hints, line-stage, schedule), the repositories other than codes and usage.
- `plugins/delivery-pricing`: CSV import/export, carrier sync, the fee-group save/duplicate/delete services, defaults converge, the dashboard, town availability.
- `plugins/storefront-api`: catalog, search, projection, revalidation, CDN purge (not money path).
- `plugins/order-intake`: visitors, the cod-order list/query resolvers, spool Valkey internals and Lua, rate-limit/Turnstile screening adapters, the purge tasks, the hold writer, `intake-error-mapping`, `cod-order-record`.
- `apps/storefront`: theme sections (except price formatting), views, tenancy, revalidate, attribution, abandoned-checkout client, Turnstile frame, cart page UI.
- `packages/shared`: catalog, delivery, i18n catalogue (except `formatMoney`), geo; the auth phone reader only around `phoneE164Schema`.
- Tests: read only to check callers, not reviewed for coverage.


## Appendix B: platform, tenancy, auth (full findings)

Scope read in depth: tenancy (TenantRepository, query lock, host resolve/cache/invalidator, snowflake lease, store lookup, storefront guard), auth (account tokens + repo, OAuth sign-in + controller, session terminator), platform-outbox (service, relay, delivery runner, sweeper, due scan, store), platform-webhooks (gateway, processor, controller, raw-body + internal-only middlewares, plugin wiring), platform-secrets (service, envelope, KEK ring, rotation), platform-jobs (reconciler, semaphore, valkey client, catch-up task, job-attempt), platform-flags (service, valkey cache), rate-limit (valkey limiter, in-process bucket, client ip/address), rbac (member-access service, permission decorator, session flusher), team (accept-invitation), apps/server (plugins.config, redis config/url, main-api, healthcheck), package.json deps of every package in scope.

Overall: tenant isolation (TenantRepository + lockToTenant), token single-use/OTP counting, envelope encryption and webhook dedupe are solid. Findings below are mostly races at the edges, a fragile reconnect, and duplication.

### New findings

#### T1. A clock jump back makes the generator re-lease the same worker id and repeat ids it already issued
- File: plugins/tenancy/infrastructure/valkey-snowflake.generator.ts:71-84 (next), :137-143 (relinquish), :163-170 (acquire)
- Severity: high. Category: bug, test
- Case: the process issued ids at wall time T with worker id 0. NTP steps the clock back 2 s, so the next `next()` throws `ClockMovedBackwardsError` and `relinquish()` runs. It releases key 0, then `acquire()` scans from `firstWorkerId` and takes the lowest free id, which is 0 again. The new lease builds `new SnowflakeGenerator(0)` with `lastMs = -1`. It issues ids for ms T-2s..T with sequence starting at 0, the same (ms, worker, seq) triples it issued before the jump. The result is duplicate primary keys (insert failures) or, where ids are not unique-indexed (outbox `aggregateId`, job ids), two entities sharing one id. No test covers the clock-backwards path: the generator's tests only cover leases.
- Smallest fix: never hand a new generator a floor lower than the old one. Either keep the old `lastMs` and pass it to the next `SnowflakeGenerator` (a `startAfterMs` constructor argument), or skip the id just released on re-acquire. Add a unit test: issue at T, step the clock to T-10 ms, and assert the next ids are greater than every earlier id.
- SAFE-FIX: fix-now. The bug is local to the generator, the fix is a small test-first change and touches no schema. Add a dated handoff note, because ADR 0003 describes the re-lease.

#### T2. The rate limiter drops its Valkey socket on any single error, failing every in-flight check
- File: plugins/rate-limit/infrastructure/valkey-rate-limiter.ts:247-262 (`viaValkey`, `disconnect(true)` at :258)
- Severity: medium. Category: bug, scale
- Case: under load, one command exceeds the 250 ms `commandTimeout`, or one Lua call errors. `viaValkey` then calls `redis.disconnect(true)` because the status is `ready`. A reconnect rejects every other command in flight on that socket. Each of those requests then falls back for the next 2 s: `open` policies such as `register-ip` allow everything, `in-process` ones limit per process (N× the limit), and `lockout()` counts in memory only. One slow command therefore opens a window for distributed brute force and sign-up abuse. platform-jobs already fixed this exact problem (valkey-client.ts:139-145: reconnect only after `VALKEY_HUNG_SOCKET_TIMEOUTS` consecutive timeouts, and only on timeouts), with a comment explaining why one slow command is not a hung socket.
- Smallest fix: port `replaceHungSocket` (count consecutive "Command timed out" errors, reset on success, reconnect at 5) into `viaValkey`. Test: one timeout must not disconnect, five in a row must.
- SAFE-FIX: fix-now. The bug is local to rate-limit, there is a proven sibling implementation, and no auth flow changes.

#### T3. The outbox sweeper holds 500 row locks and an open DB transaction across Valkey round trips that block during an outage
- File: plugins/platform-outbox/infrastructure/outbox-due-scan.ts:33-55 (`FOR UPDATE SKIP LOCKED` at :48, then `await work(rows)` inside the transaction); plugins/platform-outbox/application/outbox-sweeper.ts:40-42, :49-68
- Severity: medium. Category: scale
- Case: for each of up to 500 locked rows, `work` makes 2-3 Valkey calls in sequence (`stateOf`, `remove`, `queues.add`). The BullMQ connection runs with `maxRetriesPerRequest: null` and an offline queue (apps/server/src/config/redis.config.ts:17), so during a Valkey outage `queue.add` waits until Valkey returns instead of failing. The sweeper's transaction then stays idle in transaction for the whole outage. It holds a pooled connection (PgBouncer transaction pooling) and row locks on those `outbox_event` rows. Relay jobs that reach them later block on `lockEvent` (`FOR UPDATE`, no SKIP) until `lock_timeout`, then fail and retry. The 40 s budget is checked only between batches, so it does not bound this. Even without an outage, 500 × 3 round trips run inside one transaction.
- Smallest fix: read the batch without a lock and outside a transaction, then enqueue after. The relay is already idempotent on job id and event status (outbox-relay.service.ts header), and the scheduler runs the sweep on one worker, so the lock buys nothing.
- SAFE-FIX: defer. It changes outbox concurrency, so land it with an integration test that simulates a Valkey outage.

#### T4. `describeFailure`, the attempt type and the last-attempt rule are copied in outbox and webhooks instead of reusing platform-jobs
- Files: plugins/platform-outbox/application/delivery-runner.ts:19-23 and plugins/platform-webhooks/application/inbound-processor.ts:18-22 (the same function, only the max-length constant differs); delivery-runner.ts:97 `job.attempts > job.retries` and inbound-processor.ts:86 `job.attempts <= job.retries` re-implement `isLastAttempt` (plugins/platform-jobs/application/platform-queues.ts:13, exported from the package index and already used by catalog-import); `JobAttemptInfo` (platform-outbox/application/ports.ts:13) and `InboundJobAttempt` (inbound-processor.ts:9) re-declare `JobAttempt`.
- Severity: low. Category: lean
- Case: the meaning of `attempts` was normalised once in `jobAttemptOf` (BullMQ counts finished runs, in-memory counts the current one). If that rule changes, `isLastAttempt` changes but the two inline copies do not. Outbox and webhooks would then mark the last delivery `failed` one attempt early or late.
- Smallest fix: import `isLastAttempt` and `JobAttempt` from `@cod/plugin-platform-jobs` (both plugins already depend on it). Keep one `describeFailure(error, maxLength)` in one of them, or in `@cod/shared` next to `DomainError`.
- SAFE-FIX: fix-now (removes duplication, no behaviour change).

#### T5. `header()` and `readBody()` are duplicated verbatim inside platform-webhooks
- Files: plugins/platform-webhooks/infrastructure/raw-body.middleware.ts:29-55 and plugins/platform-webhooks/api/internal-only.middleware.ts:41-77 (`DRAIN_CEILING_FACTOR` is duplicated too)
- Severity: low. Category: lean
- Case: the drain-then-413 logic is subtle (it keeps the socket alive so the 413 is not lost as a reset). A fix to one copy, for example handling `content-length` that is not a number (`Number('abc')` gives NaN, which passes the `> limit` check and is then read anyway), would leave the other copy behind.
- Smallest fix: move both into one `infrastructure/bounded-body.ts` and import it from both middlewares.
- SAFE-FIX: fix-now. It is a pure move within one plugin, and both middleware suites cover it.

#### T6. `rawBodyMiddleware` re-implements `express.raw()` (installed body-parser 2.4)
- File: plugins/platform-webhooks/infrastructure/raw-body.middleware.ts:1-114
- Severity: low. Category: replace-with-library
- Case: express 5.3 / body-parser 2.4 (both installed; express 5 is Vendure's) handle `express.raw({ type: () => true, limit, inflate: true })` gzip, deflate and br. They enforce `limit` on the inflated body, answer 415 for an unknown encoding and 400 for a corrupt one, and refuse an announced oversized `Content-Length` early. That is the same contract as the 114 hand-written lines. The hand-written version must also track zlib error codes itself (`ERR_BUFFER_TOO_LARGE`).
- Smallest fix: use `express.raw(...)` for `WEBHOOK_ROUTE_PREFIX`. Declare `express` (already installed) in the plugin's package.json.
- SAFE-FIX: defer. This is a trust-boundary middleware: body-parser passes errors to `next(err)` instead of answering empty bodies, so the 413/415/400 responses and logging need checking.

#### T7. The fail-fast Valkey client is copied across rate-limit, platform-jobs and platform-flags, and the limiter mixes connection health with limiting
- Files: plugins/rate-limit/infrastructure/valkey-rate-limiter.ts:17-24, :66-81, :114-139, :246-278 vs plugins/platform-jobs/infrastructure/valkey-client.ts:46-161 (the same 250 ms / 2 s / 30 s / 1 s constants, the same `onApplicationBootstrap` wait, `quit().catch(disconnect)`, and throttled `report`); plugins/platform-flags/infrastructure/valkey-flag-cache.ts:139-146, :259-265 (a third copy of connect + throttled report)
- Severity: low. Category: lean, single-purpose
- Case: T2 exists because the fix landed in one copy (platform-jobs) and not in the other. `ValkeyRateLimiter` does two jobs: outage and back-off management, and token-bucket/lockout logic. The outage behaviour cannot be tested apart from the limits.
- Smallest fix: one `FailFastValkey` (connect options, `run`, `runCleanup`, hung-socket rule, throttled report) in a shared infrastructure home. `PlatformValkey` already is that class, so it could move to `@cod/shared` server-side or to a small package. The limiter and the flag cache then wrap it.
- SAFE-FIX: defer. It is cross-plugin and needs a home that the layer rules allow.

#### T8. The session-cache eviction with a timeout is duplicated in auth and rbac
- Files: plugins/auth/infrastructure/session-terminator.ts:65-81 and plugins/rbac/infrastructure/role-session-flusher.ts:47-70; `SESSION_CACHE_DELETE_TIMEOUT_MS = 1000` is in both plugins/auth/domain/constants.ts:45 and plugins/rbac/domain/constants.ts:54
- Severity: low. Category: lean
- Case: both are the revocation path (sign-out-everywhere, a role change). If one copy is tuned (timeout, redelete, logging) and the other is not, revocation behaves differently depending on which flow revoked. rbac already re-deletes after `SESSION_REDELETE_DELAY_MS` and auth does not (its row-first ordering covers it), so the copies have already started to drift.
- Smallest fix: one exported `evictSessions(tokens)` helper, for example on the rbac flusher (auth already depends on rbac ordering), or in a shared Vendure-side module.
- SAFE-FIX: defer. It touches the session revocation and auth flow.

#### T9. Unused declared dependencies
- Files: apps/server/package.json:73,80 (`@swc/core`, `unplugin-swc`: only `packages/config/vitest/vendure.ts` imports `unplugin-swc`, and packages/config declares both itself; no plugin declares them, and plugins use the same preset); plugins/rate-limit/package.json:26 (`@cod/testing`, never imported); `@nestjs/core` devDependency in plugins/platform-flags, platform-outbox, platform-secrets and platform-webhooks package.json (nothing in those packages imports it)
- Severity: low. Category: lean
- Case: extra install and lockfile churn, and Dependabot alerts on packages nothing uses.
- Smallest fix: remove them, then run `pnpm install && pnpm -r test` to confirm that no vitest preset resolves them from the consumer.
- SAFE-FIX: fix-now, after the test run.

#### T10. PlatformWebhooksPlugin also owns the Shop API / `/store` / `/_internal` HMAC guard
- File: plugins/platform-webhooks/platform-webhooks.plugin.ts:80-86 (doc), :170-182 (the internal-only middleware is pushed onto every Shop API prefix); package description "The internal-only guard ... and the idempotent inbound webhook gateway"
- Severity: low. Category: single-purpose
- Case: inbound provider webhooks and the platform's own storefront-to-API request signing are unrelated jobs in one plugin. Tenancy's `StorefrontStoreGuard` (`req.internalAuth`) and rate-limit's signer buckets depend on a middleware that only exists while the *webhooks* plugin is registered. A config, test harness or future split that drops or replaces inbound webhooks silently removes the guard in front of the Shop API: Shop GraphQL becomes reachable unsigned. The `/store` routes fail closed (404), but the Shop API is protected only by this middleware (D112).
- Smallest fix: move `internalOnlyMiddleware`, `internalOnlyPrefixes` and `InternalAuthContext` into their own small plugin (or into tenancy, which consumes `internalAuth`), registered by the server on its own.
- SAFE-FIX: defer. It touches the request-auth boundary and plugin ordering.

#### T11. Hand-written IPv6 parsing in the rate-limit key; ipaddr.js is installed
- File: plugins/rate-limit/api/client-address.ts:11-52
- Severity: low. Category: replace-with-library
- Case: about 40 lines of `::` expansion, zone stripping, IPv4 tails and v4-mapped detection. Every limiter key depends on them. `ipaddr.js@1.9.1` is installed (through express's `proxy-addr`) and does `parse()`, `isIPv4MappedAddress()`, `toIPv4Address()` and `.parts`.
- Smallest fix: `ipaddr.process(a)` for the v4-mapped case and `parts.slice(0, 4)` for the /64 key, keeping the exact output format (`x:x:x:x::/64`) so existing buckets keep their keys.
- SAFE-FIX: defer. It needs-new-dependency in the sense of declaring an installed transitive package (`ipaddr.js`) in rate-limit's package.json, and the key format must be proven unchanged.

#### T12. Two hand-rolled LRU/TTL maps; lru-cache 11 is installed
- Files: plugins/tenancy/infrastructure/lru.ts (LruHostCache), plugins/rate-limit/infrastructure/in-process-bucket.ts:22-42 (`prune`)
- Severity: low. Category: replace-with-library
- Case: both re-implement "Map insertion order as LRU plus a TTL plus a size cap". `prune` scans every entry for expiry on each insert once the map is full. With 10 000 keys under a flood during a Valkey outage, that is an O(n) walk per request on the hot path. `lru-cache@11.5.3` (installed transitively, not declared) gives `max` + `ttl` with O(1) eviction.
- Smallest fix: `new LRUCache({ max, ttl })` in both places.
- SAFE-FIX: defer. It needs-new-dependency: `lru-cache` is installed only transitively and must be declared. Low value.

### Already filed (not repeated)
- #223: the legacy host cache key and unnamespaced channel in `ValkeyHostCache.delete/publish` (plugins/tenancy/infrastructure/valkey-host-cache.ts).
- #197: the snowflake clock range guard (before epoch / past 41 bits). This is different from T1, which is the re-lease after a backward jump.
- #231: the failed-login bucket keyed by email lets anyone trigger a victim's lockout.
- #129: the `as unknown as RequestContext` casts (`requestContextOf` in auth's account-token repository and session terminator).
- #205: invalidate hosts when a business is suspended (the host cache serves a suspended store until TTL/invalidation).

### Checked, no finding
- `lockToTenant` covers `where`/`orWhere`/`*InIds`/`*Exists`/`setParameter(s)` (TypeORM 0.3 propagates Brackets parameters to the parent's overridden `setParameter`), `clone`, and the write builders.
- OTP attempt counting is a single conditional UPDATE. Token consume uses `UPDATE … RETURNING`, and `replaceOpen` takes an advisory xact lock.
- Secrets: AAD binds the business, provider, ref and kid. Rotation rewraps under a row lock and the DEK is unchanged.
- Webhook dedupe key and row are written in one transaction, then enqueued after commit, and the reconciler covers lost jobs.
- Flags: the 500 ms redelete covers the read-before-commit race. The session cache is shared (RedisCachePlugin), so cross-process eviction works.

### Not read
team (except accept-invitation), most of rbac (roles, converge, activity log, grant preview, escalation rules), most of auth (register, password reset, change email, email queue/SMTP, Turnstile, OAuth HTTP/providers), platform-health, platform-metrics, platform-partitions (except `describeFailure`), platform-jobs pooled strategy and breaker, packages/config sources (only package.json and the vitest preset), packages/testing, plugins/_template, apps/server env/auth-env/seeds/email/roles/migrations, all `dashboard/` folders.


## Appendix C: catalog, collections, geo, dashboards (full findings)

Worktree: `<repo>` (read-only). Paths are relative to it.

### Summary

The risky paths are in good shape. I checked these in depth and found no defect:
- SSRF guard: `catalog-import/domain/ssrf.ts`, `ip-address.ts`, `infrastructure/link-hop.ts`, `http-link-scraper.ts`. It checks every hop and every lookup, uses no proxy or agent reuse, and refuses IPv6, 6to4 and NAT64 addresses.
- Upload parsing:
  - `zip-inspect.ts`, `zip-local-headers.ts` and `xml-guard.ts` handle zip bombs, lying central directories and DTD/entity XML.
  - `xlsx-reader.ts`, `csv-reader.ts` and `sheet-limits.ts` enforce the caps and the deadline.
  - exceljs `colCache` already caps columns at 16384.
- Object keys and presign: the PUT signs content-type and content-length, and the ETag is pinned on read.
- Import run idempotency and failure marking.
- Pack recompute: no loop, and it runs on the delivery's own connection.
- Collection rule evaluation: the matching is memoised. The cost lives in the walks and writes around it (C1 and #264).

The new findings are mostly lean work (dead code and copies across dashboards), plus one scale item and one data-over-constants item.

### New findings

#### C1. Automatic collection rebuild inserts members one row at a time under the store lock
- **File:** `plugins/collections-rules/infrastructure/typeorm-collection-member.repository.ts:85-106` (insert loop :101-103, single-row `insert` :178-193)
- **Severity:** medium. **Category:** scale.
- **Case:** a store has 5 000 products and the merchant saves an automatic collection "price ≤ 5000 DZD".
  - `RecomputeMembershipService.forStore` calls `replaceMembers`.
  - That runs 5 000 separate INSERTs, each wrapped in a FK/unique error translation, in one transaction holding `lockStore`.
  - The nightly or version reconcile repeats this for every automatic collection of the store, which is K × 5 000 single INSERTs after a normal-form bump.
  - Meanwhile every `product.changed` delivery of that store, for example an import running at the same time, queues on the store lock.
- **Smallest fix:** one multi-row `INSERT … ON CONFLICT DO NOTHING` per chunk of about 1 000 rows. `TenantRepository.insert` (`plugins/tenancy/infrastructure/tenant-repository.ts:37`) takes one row only, so it needs an `insertMany`. This is the same gap as #270 item 6 and #309.
- **SAFE-FIX:** defer. It needs a new tenancy seam (tenant-isolation layer).

#### C2. geo's place-name matching is dead code and a second copy of the shared text normaliser
- **File:** `plugins/geo/domain/place-name.ts:1-51` (`fold`, `matchesPlaceName`, `filterByName`), its constants `plugins/geo/domain/constants.ts:1-46` (`LATIN_COMBINING_MARKS` … `NAME_SEPARATORS`), and `plugins/geo/tests/unit/place-name.test.ts`.
- **Severity:** low. **Category:** lean / replace-with-library (in-house).
- **Case:**
  - A grep over `plugins`, `apps` and `packages` finds callers only in `place-name.test.ts`. No service, controller or storefront code imports it.
  - The province routes filter nothing by name.
  - Meanwhile `packages/shared/src/collections/text-normal.ts:37` (`normalForMatch`) and `packages/shared/src/text/` already fold Arabic marks, tatweel and letter variants.
  - When the storefront commune search (D3127) is built, a developer will find two Arabic folders that disagree: geo maps ة→ه and ى→ي, the shared one does not. Search results would then differ by screen.
- **Smallest fix:** delete `place-name.ts`, its test and the 10 constants it alone uses. When name search is built, add the ة/ى folds to the shared normaliser.
- **SAFE-FIX:** fix-now (dead code).

#### C3. The money formatter `formatDzd` is copied five times across dashboards
- **Files:**
  - `plugins/catalog/dashboard/model/list-view.ts:69`
  - `plugins/catalog-packs/dashboard/model/format-dzd.ts:2`
  - `plugins/collections-rules/dashboard/model/list-view.ts:59`
  - `plugins/team/dashboard/labels.ts:56`
  - `plugins/offers/dashboard/model/list-view.ts:92` (`formatWhole`, same body)
- **Severity:** low. **Category:** lean.
- **Case:** the bodies are identical (`Intl.NumberFormat(language === 'ar' ? 'ar-DZ' : 'en', { numberingSystem: 'latn' })`).
  - #304 makes currency and locale data, and a French store language is coming.
  - Each copy must change together. One missed copy means the same price prints differently on the product list and the pack preview: French grouping in one, English grouping in the other.
- **Smallest fix:** export one `formatAmount(amount, language)` from `@cod/plugin-merchant-shell/shell-api`, the one module a dashboard may import (D83), and delete the five copies.
- **SAFE-FIX:** fix-now. It is display only, with no money arithmetic, contract or schema change.

#### C4. Currency symbol and locale are hardcoded in every dashboard's translations and code
- **Files:**
  - Translation catalogs: `catalog.currency` (`plugins/catalog/dashboard/i18n/*.po:95`), `catalog-import.currency` (`plugins/catalog-import/dashboard/i18n/*.po:359`), `packs.currency` (`plugins/catalog-packs/dashboard/i18n/*.po:91`), `offers.currency` (`plugins/offers/dashboard/i18n/*.po:119`).
  - Literal `currency: 'دج'` in `plugins/offers/dashboard/model/preview-copy.ts:16`.
  - `'ar-DZ'` in the five C3 formatters.
- **Severity:** low. **Category:** data-over-constants.
- **Case:** #304 adds a platform currency setting. These screens would keep printing "دج"/"DZD" next to amounts until four catalogs, one literal and five formatters are hand-edited. The offers Arabic preview never reads a catalog at all.
- **Smallest fix:**
  - The shell formatter from C3 takes the platform currency and locale from a shell-provided setting, or from `Intl.NumberFormat` `style: 'currency'` with the ISO code.
  - Drop the four `*.currency` keys and the literal.
- **SAFE-FIX:** defer. It goes with #304 (platform currency setting). It adds the dashboard half to #304, which names only the backend helpers.

#### C5. `LtrRun` is copied in eight plugins
- **Files:** `plugins/{catalog,catalog-packs,collections-rules,delivery-pricing,offers,platform-flags,rbac,team}/dashboard/components/ltr-run.tsx`. The catalog and collections-rules copies are byte-identical; the others differ only in the comment.
- **Severity:** low. **Category:** lean.
- **Case:** an RTL fix, such as the `unicode-bidi: isolate` vs `display: inline-block` wrapping issue, lands in one plugin. The other seven keep the bug, and the same SKU or price renders reversed on some screens only.
- **Smallest fix:** one `LtrRun` in `merchant-shell/dashboard/shell-api.ts`. Delete the eight copies.
- **SAFE-FIX:** fix-now.

#### C6. List paging and delete-confirm components are near-copies across dashboards
- **Files:**
  - `ListPager`: `plugins/catalog/dashboard/components/list-pager.tsx` vs `plugins/offers/dashboard/components/list-pager.tsx`. They differ only in i18n keys and `LtrRun` vs `<span dir="ltr">`.
  - `DeleteDialog`: `plugins/{catalog,collections-rules,delivery-pricing}/dashboard/components/delete-dialog.tsx`. They differ only in the entity type and the i18n keys.
  - Page maths:
    - `pageCountOf` / `clampPage` in `plugins/catalog/dashboard/model/list-search.ts:53,61` and `plugins/offers/dashboard/model/list-search.ts:46,54`
    - `pageWithin` in `plugins/collections-rules/dashboard/model/list-view.ts:64`
    - `pageCountOf` in `plugins/team/dashboard/member-paging.ts:4`
- **Severity:** low. **Category:** lean.
- **Case:** these copies have already drifted:
  - Collections' `DeleteDialog` wraps the name in `isolatedText` (bidi-safe). Catalog's passes `product.title` raw, so a Latin product name inside the Arabic sentence can reorder.
  - Offers' pager uses a bare `dir="ltr"` span without isolation.
- **Smallest fix:** a `ListPager` with label props, a generic `ConfirmDeleteDialog({ title, body, … })` and one `pageCountOf` in shell-api. The plugins pass only their message ids.
- **SAFE-FIX:** fix-now.

#### C7. Three whole-number parsers disagree on the integer cap
- **Files:**
  - `plugins/catalog/dashboard/model/editor-form.ts:79` (`wholeNumberOf`, caps at `INT_COLUMN_MAX`)
  - `plugins/offers/dashboard/model/kind-editors.ts:49` (`wholeNumberOf`, no cap)
  - `plugins/catalog-packs/dashboard/model/pack-form.ts:82` (`isAmount`, caps)
- **Severity:** low. **Category:** bug (UX) / lean.
- **Case:** a merchant types `99999999999` as an offer's fixed price or tier value.
  - The offers form accepts it, so no inline error appears.
  - The server refuses it, and the merchant gets the generic save error instead of the field message the catalog and pack forms show for the same input.
- **Smallest fix:** one `wholeNumberOf(text, max = INT_COLUMN_MAX)` in shell-api, used by all three.
- **SAFE-FIX:** fix-now. It is client-side validation only, and the server still checks.

#### C8. `LruAvailabilityCache` is a hand copy of tenancy's `LruHostCache`
- **File:** `plugins/geo/infrastructure/lru-availability-cache.ts:21-50` vs `plugins/tenancy/infrastructure/lru.ts:18`. Its TSDoc says "copied from tenancy's LruHostCache".
- **Severity:** low. **Category:** replace-with-library / lean.
- **Case:** a TTL/LRU bug fixed in one copy stays in the other. For example, `get` deletes before the expiry check, so an expired read is fine, but a future "refresh on read" change would have to be made twice.
- **Smallest fix:** `lru-cache` (`LRUCache({ max, ttl })`) does exactly this. It is in `node_modules` only as a transitive dependency (`lru-cache@11.5.3`) and is declared by no workspace package, so this is **needs-new-dependency**. The no-new-dependency alternative is to move the one class to `packages/shared`.
- **SAFE-FIX:** defer (needs-new-dependency, or a cross-package move; user decision).

#### C9. The `IMAGE_CLEANUP` provider is registered but nothing injects it
- **Files:**
  - `plugins/catalog-import/infrastructure/link-import-providers.ts:45`
  - `plugins/catalog-import/infrastructure/identity-image-cleanup.ts`
  - `plugins/catalog-import/application/ports/image-cleanup.port.ts`
  - `plugins/catalog-import/application/tokens.ts:21`
  - `plugins/catalog-import/tests/unit/identity-image-cleanup.test.ts`
- **Severity:** low. **Category:** lean.
- **Case:** a grep finds no `@Inject(IMAGE_CLEANUP)` and no reader of `ImageCleanup` in the plugin or in `apps/server`. It is a P9.S7b hook (D2215) that runs no code path. It costs a provider, a port and a test, and readers assume link imports clean images when they do not.
- **Smallest fix:** delete it and add it back with P9.S7b. Or, if D2215 wants the seam kept, add a `shortcut:` comment naming that limit.
- **SAFE-FIX:** fix-now (dead code).

#### C10. `isBlank` is duplicated, and the second copy filters rows the collector already dropped
- **Files:** `plugins/catalog-import/application/import-source.ts:68,72` vs `plugins/catalog-import/infrastructure/sheet-limits.ts:6,33`
- **Severity:** low. **Category:** lean.
- **Case:**
  - `SheetCollector.add` never stores a blank row (`if (!blank) this.rows.push(row)`), so the `!isBlank(row)` in `dataRowsOf` filters nothing.
  - Both readers (xlsx, csv) go through the collector.
  - If the two blank definitions ever diverge (say one starts trimming NBSP), analyze counts rows that preview then drops. The stored `rowCount` and the preview total would disagree.
- **Smallest fix:** drop the filter and helper in `import-source.ts`. The collector is the single owner of "blank".
- **SAFE-FIX:** fix-now.

#### Single-purpose rule
Every class, hook and component I read in scope is already split by job. For example, `RunImportJobService` delegates grouping, SKU checks and finishing, and `product-list-page.tsx` is split into hooks and sub-components. I found no violation I could back with a concrete readability or testability failure, so I report none.

#### ADR 0017 (business rules in frontends)
None found. The pack, collection-rule and catalog editor forms validate for UX only, and their comments say the server re-checks. The bulk price maths (`price-change.ts`) and pack pricing live server-side.

### Already filed (seen again, not re-reported)
- **#264:** `RecomputeStoreService.run` walks the store once per automatic collection (K×N) under the store lock. `ProductSearchService` walks the whole id list. Tag delete publishes one event per product.
- **#270:**
  - no object expiry for `uploads/` and `exports/`
  - preview inserts and reads rows one by one
  - no deadline check during the xlsx shared-strings parse
  - export `Promise.all` connection burst
  - `findBySkus` `contains` superset
  - the image-URL fetch through the SSRF guard is still to build
  - bulk-fields sends one brand or tag per run
  - the pack picker cannot repeat a product
- **#265 / #273:** store-bound helper copies (`use-store-scope`, `use-held-permissions`, `store-bound-fetch`, `store-placeholder`, `store-query`) in catalog, collections-rules and offers.
- **#250:** `catalog/domain/image-format.ts` and `catalog/api/read-upload.ts` are copies of auth's. Orphan logo assets.
- **#247:** dashboard media previews read only the newest 100 images. The same root cause hits `plugins/collections-rules/dashboard/queries.ts:135` (`useMediaLibrary` with `take: CATALOG_MAX_PAGE_SIZE`): a collection image older than the newest 100 shows an empty tile. Worth adding to #247.
- **#291:** `listVisible` `id.notIn` grows with the sold-out set; admin list N+1.
- **#288:** variant option index alignment; demo collection seed scope check.
- **#302:** geo per-process availability cache stays stale up to 30 s after a pricing save.
- **#304:** wilaya list, default prices and currency still live in code. C4 adds the dashboard half.
- **#249:** catalog user text needs its own direction (related to C6's raw product title in `DeleteDialog`).

### Not read (or only skimmed)
- **catalog:** product write adapters in depth (`vendure-product-catalog.adapter.ts`, `vendure-variant-sync.adapter.ts`, `vendure-option-sync.ts`, `vendure-product-mapper.ts`), `api/schema.ts` and the resolvers, taxonomy, sold-out internals, demo seed.
- **catalog-import:** the export path (`export-products.service.ts`, `export-file.builder.ts`, `export-row.ts`), HTML/JSON-LD parsing (`html-product.ts`, `page-parts.ts`, `json-ld.ts`, `page-charset.ts`), and row planning (`row-plan.ts`, `row-groups.ts`, `row-validate.ts`, `column-mapper.ts`). I read only the callers of these.
- **collections-rules:** CRUD services, controllers, schema, error mapping, the definition repository.
- **catalog-packs:** `expand-pack-line.ts`, `save-pack.service.ts`, `pack-unit-price.resolver.ts`, the shared-option matrix.
- **geo:** the seed and the converge store.
- **merchant-shell:** dashboard components other than the constants, nav and account menu.
- **Other plugins' dashboards** (auth, rbac, team, offers, delivery-pricing, platform-flags): checked only for duplication by name and hash, not for logic.
- No tests were read except where needed to prove dead code.


## Appendix D: design (storefront theme + admin UI)

Reference: a Shopify-inspired DESIGN.md, used for structure and feel only (near-black ink, cream canvas, green accent family, pill CTAs, `#e4e4e7` hairlines, stacked soft shadows, 4/8-based spacing). We keep IBM Plex Sans Arabic at 400/600 (no 330 display weights for Arabic).

Contrast numbers come from `contrast.py` (next to this file), using the WCAG 2.x relative-luminance formula. Opacity is composited over the page background. Dashboard oklch values are converted to sRGB first. Thresholds: AA = 4.5:1 for normal text, 3:1 for large text and UI parts.

### Contrast table (what ships today)

| Pair | Ratio | Verdict |
|---|---|---|
| default: `#ffffff` on primary `#0f766e` (button, announcement) | 5.47 | AA |
| default: text `#1f2937` on `#ffffff` | 14.68 | AA |
| default: primary `#0f766e` on bg (secondary button text) | 5.47 | AA |
| default: error `#b42318` on `#ffffff` | 6.57 | AA |
| default: old price (text at opacity .6) on `#ffffff` | **4.06** | **fails AA** |
| default: sold-out badge `#ffffff` on `#1f2937` | 14.68 | AA (but 12px, see D10) |
| default: disabled button (opacity .5) | **2.15** | label not readable |
| default: cart divider (15% text) | 1.34 | decorative, OK |
| compact: `#ffffff` on `#7c3aed` | 5.70 | AA |
| compact: text `#111827` on `#fafafa` | 17.00 | AA |
| compact: `#7c3aed` on `#fafafa` | 5.46 | AA |
| compact: error `#b42318` on `#fafafa` | 6.30 | AA |
| compact: old price at opacity .6 | 4.59 | just passes |
| compact: disabled button | **2.28** | label not readable |
| merchant picks a light primary, label `#ffffff` on `#facc15` / `#22c55e` / `#38bdf8` / `#f97316` | **1.53 / 2.28 / 2.14 / 2.80** | **fail** |
| same primaries with ink `#111111` | 12.33 / 8.29 / 8.81 / 6.74 | AA |
| admin light: `text-warning` oklch(65% .18 85) on background / on a white card | **2.90 / 3.25** | **fails AA** |
| admin light: `text-destructive` (48%) on background | 6.40 | AA |
| admin light: `text-success` | 5.46 | AA |
| admin light: `text-muted-foreground` | 6.62 | AA |
| admin dark: `text-destructive` (55%) on dark background | 3.74 | fails AA (Vendure's own token) |

### A. Ranked findings

| id | title | file:line | sev | issue | smallest fix | when |
|---|---|---|---|---|---|---|
| D1 | Hard-coded `#ffffff` text on primary | apps/storefront/src/theme/theme.css:31, :75, :83 | high | The announcement bar and filled buttons always use white text. That works for the two bundled primaries (5.47 and 5.70), but P8 lets a merchant pick any primary: a yellow, light green, sky or orange primary gives 1.53 to 2.80, so the order button becomes unreadable. | The renderer adds `--color-on-primary` to `tokenStyle()`, picking `#ffffff` or near-black by the primary's luminance (choose whichever contrasts more). The three CSS lines use `var(--color-on-primary)`. No schema change. Add one small unit test of the luminance function (it is new branching logic). | fix-now |
| D2 | No focus-visible style anywhere in the storefront, and "selected" looks the same as "focused" | theme.css (no `:focus-visible` rule at all); :181-183 | high | Only the browser's default outline shows focus. The selected option button uses `outline: 2px solid primary`, the same look as a focus ring, so a keyboard user cannot tell selected from focused. The text-only retry button (:227) and links have no designed focus state either. | Add one rule: `.theme-root :is(a,button,input,select,textarea,summary):focus-visible { outline: 2px solid var(--color-text); outline-offset: 2px }` (ink ring: 14.7 to 17:1). Change the selected option to `border: 2px solid var(--color-primary)` plus a tinted background, not an outline. | fix-now |
| D3 | Touch targets under 44px on mobile | variant-picker.tsx:57 (option buttons), client/quantity.tsx:37,58 (+/- buttons), theme.css:87-92 (`.button-secondary`), :199-210 (inputs), :51 (nav links) | high | The option and quantity buttons have no styles, so they render at the browser default of about 20-24px. The secondary button is about 38px (0.375rem padding + 24px line + border), inputs about 42px, and nav links are bare text about 24px. This is a phone-first COD checkout. | Add `min-block-size: 2.75rem` (44px) to `.button`, `.button-secondary`, `.cod-form :is(input,select)`, `.option-group button` and `.quantity button` (which also need `min-inline-size: 2.75rem`). Give nav links `padding-block: 0.625rem`. | fix-now |
| D4 | Disabled button shown only by opacity .5 | theme.css:94-97 | medium | The label drops to 2.15:1 (default) and 2.28:1 (compact). WCAG exempts disabled controls, but this is the add-to-cart button on a sold-out product and the submit button while the form is invalid, and shoppers need to read it. | Replace opacity with an explicit disabled look: `background: var(--color-disabled-bg)` and `color: var(--color-text-muted)`, both derived with color-mix (for example `#52525b` on `#e4e4e7` = 6.09). | fix-now |
| D5 | Old price fails AA | theme.css:156-159 | medium | Opacity .6 gives 4.06 on the default theme, and 4.59 on compact, which barely passes. | Add a derived `--color-text-muted: color-mix(in srgb, var(--color-text) 72%, var(--color-background))` on `.theme-root` (70% gives 5.53 on default) and use it for `.old-price` instead of opacity. Reuse it for the footer and other secondary text. | fix-now |
| D6 | Error colour hard-coded | theme.css:223 | medium | `#b42318` passes on both bundled backgrounds (6.57 and 6.30), but it is the only semantic colour and lives as a literal. A dark P8 canvas would break it, and there is no success colour for the "code applied" and success-page states. | Define `--color-error: #b42318` and `--color-success: #067647` (5.45) as CSS defaults on `.theme-root` and reference them. Becoming per-store data waits for P8.S5. | fix-now (CSS var); token: defer |
| D7 | Buttons have no hover/active state, and the white text is declared twice | theme.css:68-84, :86-92 | medium | There is no `:hover` or `:active` feedback. `.theme-root .button { color:#ffffff }` (:82) only exists to beat `.theme-root a { color: inherit }` by specificity. The secondary button inherits a primary border with no hover tint. | Fold the colour into one rule: `.theme-root .button { color: var(--color-on-primary) }`. Add `:hover` with `background: color-mix(in srgb, var(--color-primary) 88%, black)` and `:active` with `translate: 0 1px`. Give the secondary button `:hover { background: color-mix(in srgb, var(--color-primary) 8%, transparent) }`. | fix-now |
| D8 | No spacing or type scale, only magic numbers | theme.css throughout (0.25/0.375/0.5/0.625/0.75/1/1.25/2/3rem; font sizes 0.75/0.875/1.25/1.75rem; minmax 10rem, 32rem, 6rem, 12rem) | medium | About 10 different spacing values and 4 font sizes with no shared scale. P8 "Layout & motion: Tight/Balanced/Airy" will need one knob, and today there is nothing to turn. | Declare a fixed scale on `.theme-root` (see B: `--space-1..8`, `--text-xs..2xl`, `--leading-*`) and swap the literals for it. Values stay the same, so there is no visual change. | fix-now |
| D9 | Input border is full text colour, and there is no hairline token | theme.css:207, :299 | medium | Inputs use `1px solid currentcolor` (14.7:1). That is heavy, not the hairline feel, and the input has no focus style apart from the browser default. The divider uses an ad-hoc `color-mix(... 15% ...)`. | Add derived vars `--color-hairline` (text at about 12% mix, for dividers and cards) and `--color-input-border` (text at about 55%, which gives 3.51 and passes the 3:1 UI rule). Inputs get `:focus-visible` with border plus outline in primary or ink. | fix-now |
| D10 | Sold-out badge is 12px Arabic with no vertical padding | theme.css:161-168 | medium | `font-size: 0.75rem` with `padding-block: 0`. Arabic Plex at 12px is hard to read (dots and diacritics). Contrast is fine (14.68). | Use `font-size: var(--text-sm)` (0.875rem), `padding-block: 0.125rem` and `padding-inline: 0.625rem`, plus a pill radius (badges are pills in the reference). | fix-now |
| D11 | Leftover global stub stylesheet | apps/storefront/app/layout.tsx:3 → apps/storefront/src/i18n/stub.css:5-14 | low | The root layout still imports the "stub" styles: body background `#f8fafc`, colour `#0f172a`, and Plex forced on `html[lang=ar] body`. The comment on line 1 says P3.S2 replaces it. The body background shows outside `.theme-root` (overscroll, short pages) and does not match a theme's `colorBackground`. The Plex 400/600 font imports are duplicated with theme.css:3-4. | Keep only `.stub-page` rules (if the stub route still exists) and drop the `body` colours and font imports. Or set `body { background: var(--color-background) }` through `:has(.theme-root)`. | fix-now |
| D12 | One radius for everything, and no pill | apps/storefront/src/theme/render-page.tsx:8; theme.css:72, :153, :164, :208 | low | Buttons, inputs, images and badges all share `--radius` (0, .375rem or 1rem). The reference uses pill CTAs and badges with `lg` cards and images. | Now: fixed `--radius-pill: 9999px` for badges only. Pill buttons as a choice is P8.S5 "Buttons & corners". Adding an enum value would not break old data, but it is builder-owned. | defer (P8.S5) |
| D13 | Admin warning text fails AA | plugins/catalog/dashboard/components/pricing-section.tsx:26; plugins/delivery-pricing/dashboard/components/wilaya-row.tsx:124 | medium | `text-warning text-sm/xs` is 2.90:1 on the dashboard background and 3.25 on a card. These are pricing warnings the merchant must read. | In merchant-shell rtl.css, add `.cod-text-warning { color: var(--warning-subtle-foreground) }` (13.05:1 light; dark is 78% L) and use it in both places. Tailwind has no `text-warning-subtle-foreground` utility, I checked the bundle. | fix-now |
| D14 | Admin CSS duplicates rules the shell already applies globally | catalog.css:12-14, collections.css:21-23, flags.css:2-4, rbac.css:4-6 (switch thumb) duplicate rtl.css:189-191; flags.css:6-9 and rbac.css:18-21 (dialog close) duplicate rtl.css:157-160; rbac.css:24-35 is the same as team.css:5-16 (dialog layout) | low | The shell's global `html[dir='rtl'] [data-slot='switch-thumb'][data-checked]` and dialog-close rules make the 6 plugin copies dead code. team.css:1-2 already relies on the shell rule. The dialog-scroll layout is written twice. | Delete the plugin copies. Move the dialog layout to the shell as `.cod-dialog-scroll` / `.cod-dialog-scroll-body` and use it in rbac and team. Risk: this only holds while merchant-shell is always loaded, which it is today. | fix-now |
| D15 | Admin radii hard-coded instead of the dashboard's variables | catalog.css:8, :20; collections.css:8, :16 | low | `0.375rem` and `0.5rem` copy the dashboard's `--radius-lg` (.375rem) and `--radius-xl` (.5rem) by value, so they drift if the dashboard's radius changes. No hard-coded colours, shadows or Tailwind palette classes were found in plugin TSX: everything uses `text-muted-foreground`, `text-destructive`, `bg-muted`, `ring-primary` and similar tokens. Focus is handled by the shadcn atoms. The one custom card (create-offer-dialog.tsx:50) has `focus-visible:ring-2`. | Use `border-radius: var(--radius-lg)` and `var(--radius-xl)`. Dark-mode `text-destructive` at 3.74:1 is Vendure's own token. Leave it, or override `.dark { --destructive: … }` once we theme the admin. | fix-now |

### B. Proposed token set for our DESIGN.md

#### Theme data (per store, edited in the P8 builder)

| token | today | role |
|---|---|---|
| `colorPrimary` | yes | brand / CTA fill |
| `colorOnPrimary` | **new, optional** | label on primary. If absent, the renderer derives it from the primary's luminance. |
| `colorText` (ink) | yes | body and headings |
| `colorBackground` (canvas) | yes | page |
| `colorSurface` | **new, optional** | cards, inputs, sticky order bar. Default: `colorBackground`, or `#ffffff` on a cream canvas. |
| `colorAccent` | **new, optional** | soft tint band and selected-option fill. Default: primary mixed 12% into the canvas. |
| `colorError` / `colorSuccess` | **new, optional** | form and status messages. Defaults `#b42318` / `#067647`. |
| `radius` | yes (`none`/`sm`/`lg`) | cards, inputs, images |
| `buttonShape` | **new, optional** (`inherit`/`pill`) | P8.S5 "Buttons & corners" |
| `font` | yes | `plex-arabic` / `system` (P8 adds the Arabic pairings) |

**Derived in the renderer or CSS (never stored, always consistent):** `--color-on-primary` (when not set), `--color-text-muted` (text 70-72% into canvas), `--color-hairline` (text about 12%), `--color-input-border` (text about 55%, at least 3:1), `--color-primary-hover` (primary 88% plus black), `--color-disabled-bg` and `--color-disabled-text`, `--color-focus` (= text). Deriving these from the 3-4 stored colours means a merchant cannot produce a palette with mismatched muted or border shades.

#### Fixed design scale (theme.css, the same for every store)

- **Spacing (4px base):** `--space-1:.25rem 2:.5rem 3:.75rem 4:1rem 5:1.5rem 6:2rem 7:3rem 8:4rem`. P8 "Tight/Balanced/Airy" becomes one multiplier, `--space-scale`.
- **Type (Arabic-tuned, Plex 400/600 only):** `--text-xs:.8125rem` (13px is the Arabic minimum), `sm:.875rem`, `base:1rem`, `lg:1.125rem`, `xl:1.375rem`, `2xl:1.75rem`, `3xl:2.25rem`. Line height `--leading-body:1.7` (Arabic needs more than the Latin 1.5) and `--leading-tight:1.3`. No negative or positive letter-spacing on Arabic: tracking breaks the joined letters.
- **Radius steps:** `none 0`, `sm .375rem`, `lg 1rem`, and `--radius-pill:9999px` for badges and chips (and buttons once `buttonShape=pill`).
- **Elevation:** `--shadow-0: none`; `--shadow-1: 0 0 0 1px var(--color-hairline)` for hairline cards; `--shadow-2: 0 1px 2px rgb(0 0 0/.06), 0 2px 4px rgb(0 0 0/.06), 0 0 0 1px rgb(0 0 0/.06)`; `--shadow-3: 0 8px 8px rgb(0 0 0/.06), 0 4px 4px rgb(0 0 0/.06), 0 2px 2px rgb(0 0 0/.06), 0 0 0 1px rgb(0 0 0/.08)` for the stacked soft halo on the checkout card and the sticky order bar.
- **Interaction:** focus ring `2px solid var(--color-focus)` with offset 2px; target `--target-min: 2.75rem`; motion 150ms ease-out inside `@media (prefers-reduced-motion: no-preference)` only.

#### Schema and version

- `themeTokensSchema` is `z.strictObject`. A **required** new field rejects every existing theme. An **unknown** key is rejected too, so stored themes from a future version would fail on an old renderer.
- An **optional** field (`colorOnPrimary: hexColorSchema.optional()`) still parses every v0 theme, so **no THEME_VERSION bump is needed**. Adding an enum value (for example `radius: 'pill'`) is also backwards compatible for reading.
- Today no theme is stored. `theme-source.ts` only parses the two bundled constants, so even a bump would cost nothing yet. But P8 owns the versioning and migration (P8.S1 step 6, P8.S5 step 1).
- **Minimal recommendation:** add no schema fields now. Derive `--color-on-primary` from primary luminance and every muted, hairline, disabled and focus colour with `color-mix` in `tokenStyle()` and theme.css (D1, D4, D5, D9). That fixes all the AA problems with zero schema risk. Later, P8.S5 adds the `colorOnPrimary`, `colorSurface`, `colorAccent`, `colorError`, `colorSuccess` and `buttonShape` overrides as optional fields with renderer defaults, in the same step that bumps THEME_VERSION for its larger model.

### C. Recommended default-theme values (all AA-checked)

Shopify-spirit (ink, cream canvas, green family, pill CTA, hairlines) without its brand colours. Our green is a deep "olive-forest", not aloe or pistachio.

| token | hex | check |
|---|---|---|
| colorText (ink) | `#18181b` | 16.97 on canvas |
| colorBackground (canvas, warm cream) | `#fbfaf7` | n/a |
| surface (cards, inputs) | `#ffffff` | n/a |
| colorPrimary (forest green) | `#0b5d3b` | 7.61 as text on canvas; white label 7.95 |
| on-primary | `#ffffff` | 7.95 |
| primary hover | `#084a2f` | white label 10.34 |
| accent tint (selected option, trust band) | `#dcf5e6` | ink on it 15.39 |
| muted text (old price, footer) | `#52525b` | 7.41 on canvas |
| hairline (dividers, card ring) | `#e4e4e7` | 1.22 (decorative only) |
| input border | `#71717a` | 4.83 on white (at least 3:1 UI) |
| error | `#b42318` | 6.30 on canvas |
| success | `#067647` | 5.45 on canvas |
| disabled | text `#52525b` on `#e4e4e7` | 6.09 |
| focus ring | ink `#18181b` | 16.97 |
| sold-out badge | canvas on ink | 16.97 |
| radius | `sm` (cards/inputs), pill for CTA and badges | n/a |
| font | `plex-arabic` | n/a |

Compact theme: keep its role as "a different theme". `#6d28d9` instead of `#7c3aed` lifts it to 7.10 (white label) and 6.81 (on `#fafafa`). Optional, since the current values already pass AA.

Note: the primary next to ink is only 2.23:1, so never separate a primary button from an ink element by colour alone. The focus ring and outlines should use ink, not primary, on a primary fill.


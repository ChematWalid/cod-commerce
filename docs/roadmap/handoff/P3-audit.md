# Post-P3 audit (2026-11-29)

The user asked for this audit on 2026-11-28, for P3 only. It ran after the phase PR #349 merged into `main` as squash `42a06434`, which was green on CI, the browser run, `image` and `deploy-staging`.

The audit filed every finding as a GitHub issue, fixed the must-fix items before P4, and deferred the rest with a label and a reason. **P4 has not started.**

## Scope and method
- **Five read-only Opus audits** of everything P3 merged:
  - A: order intake core (P3.S4a);
  - B: abandoned checkouts, visitors, the spool and Shop throttles (P3.S4b);
  - C: geo, delivery pricing and quotes (P3.S1/S3);
  - D: storefront, storefront-api and tenancy (P3.S2);
  - E: ops, IaC, image and CI (P3.S5a/b).
- **What they looked for:** correctness, security, tenant isolation (including a two-business test for every new entity and endpoint), money, data loss, and risks P4 inherits on `cod_order`.
- **Duplicates:** each finding was checked against the open and recently closed issues before filing.
- **Must-fix rule:** a finding is must-fix if it blocks or corrupts P4 work, is a security or tenant-isolation hole, risks data loss or money, or leaves `main` red. Everything else is deferred only when deferring does no harm.
- **Fix workflow:** each fix had one Opus implementer, tests first. Each had one Opus reviewer, adversarial on the risky ones: migration, money, security and isolation. At most one fix round followed.
  - The fixes landed on `phase/P3-audit` (ADR 0018) and reach `main` through one green phase PR.

## Issues filed
- **New audit issues:** #352–#370. Follow-ups filed while fixing: #371 (uuid via exceljs, Dependabot alert 11), #376 (ingest hardening left over) and #378 (flaky browser test).
- **Extra evidence added as comments** to:
  - #302: storefront provinces cache, about 90 s stale;
  - #308: CSV import reads prices with only the edit permission;
  - #315: `.dockerignore` lets OpenTofu state and env files into the build;
  - #335: ADR 0016 `cod_order` list indexes for P4.S2;
  - #348: verdict, flaky test rather than a leak.
- **False alarm (not filed):** the search query's unbracketed `OR` is safe, because the tenancy query lock brackets every condition.

## Fixed before P4 (merged into `phase/P3-audit`)

| Issue | What | PR | Review |
|---|---|---|---|
| #352 | The buyer note, the typed address and the overweight fee shown are stored on `cod_order` (and the note on the Vendure order) | #373 | adversarial, 1 fix round |
| #353 | Per-line original price, kind (cart/gift/add-on), gift and add-on offer, parent variant and product are stored on `cod_order_item`; Vendure line custom fields stop same-variant gift/add-on lines merging (D3534) | #373 | adversarial, 1 fix round |
| #358 | Signed `dr` claim: a hold, spool or replay at an unresolved delivery is refused or dead-lettered; an explicit `dr:0` is a mismatch on the priced path (D3532) | #377 | adversarial, 1 fix round |
| #340 | An abandoned send keeps only variants the signed store sells; two-business test both ways (D3533). P4 must still resolve ids through the row's own store | #377 | adversarial, 1 fix round |
| #355 | Platform-wide caps for page views and abandoned sends; byte-bounded rows; one session per device per flush; a per-store flush budget; the visitor_session purge every 10 min; Postgres-growth alert (D3536) | #375 | adversarial, 1 fix round |
| #356 | Visitor writes shed before the spool under Valkey memory pressure; byte budget for the stream; `maxmemory` 2 GB; spool replay keeps a refused entry and replays the ones behind it (D3537) | #375 | adversarial, 1 fix round |
| #357 | Abandoned and session purges resume from a cursor instead of restarting at the first business (D3538) | #375 | adversarial, 1 fix round |
| #366 | Session and e-mail tokens are redacted from spans, span events, URL attributes and Sentry in the process, with the collector as a backstop (log bodies included); ADR 0015 amendment item | #374 | adversarial, approved, minors applied |
| #312 | Apollo `csrfPrevention` on; first-party multipart clients send the preflight header; e2e proof | #374 | adversarial, approved |
| #323 | A deployed storefront refuses an untrusted edge unless an explicit, logged override is set; runbook checklist (D3535). The issue said "due before the phase PR"; nothing deploys before #313, so it landed here | #374 | adversarial, approved |
| #362 | Storefront projection writers take transaction-scoped advisory locks; deliveries wait at most 3 s, then retry (D3540) | #372 | 1 review, 1 fix round |
| #348 | The flaky dry-run leak check compares parsed values, not raw JSON with timestamps | #372 | 1 review |
| #281 | The catalog facts statement-count test measures after the outbox drains, as the fewest of three runs; it failed twice on the audit PR head | #382 | — |
| CI | `integration (others)` hit its 10-minute limit; `team` gets its own part | #381 | — |

## Deferred (label and reason)

### New audit findings

| Issue | Labels | Why deferring does no harm |
|---|---|---|
| #354 `cod_order.quoteHash` NOT NULL | `phase-4` | Only P4.S3's manual and dashboard orders need it nullable. P4.S3 owns that migration, and nothing creates such orders before then. |
| #359 carrier commune bases override wilaya prices | `phase-5` | No carrier sync writes bases before P5.S4. Decide the precedence rule in P5's plan. |
| #360 no concurrency check on pricing-option save | `after-P3`, low | Needs two editors racing a bulk action, and the result is visible and re-savable. |
| #361 `/store/shipping-quote` ignores pack weight | `after-P3`, low | The storefront does not call that route. The cart quote prices packs correctly. |
| #363 lists revalidated before the projection row is written | `after-P3`, medium | Staleness is bounded to the 1 h list cache. The product page and checkout use live prices, and #372 fixed the larger race. |
| #364 permanent 301 for non-primary hosts | `phase-8` | It cannot trigger until P8.S9 makes hosts movable. |
| #365 no frame-ancestors or security headers | `phase-10` | A fake order still needs a human to pass Turnstile and goes to merchant confirmation. CSP belongs to P10.S2. |
| #367 deploy-staging concurrency | `after-P3`, medium | Staging is off (`STAGING_ENABLED` unset) until #313. |
| #368 no scheduled pgBackRest backups | `after-P3`, medium | No staging or production database exists until #313. Must land before go-live. |
| #369 pgBackRest apt pin | `after-P3`, medium | It only breaks the restore drill on the next PGDG release. Fix with #313. |
| #370 deploy key with passwordless sudo | `after-P3`, low | No host exists until #313. |
| #371 uuid < 11.1.1 via exceljs | `after-P3`, low | exceljs calls `v4()` without `buf`, so the vulnerable path is not reached. |
| #376 per-store new-device budget, alert for an unfinished purge | `after-P3`, low | #375's caps and the Postgres-growth alert bound the risk. |
| #378 flaky general-settings browser test | `after-P3`, low | A test-side race from P2, unrelated to P3 code. |

### Open P3 issues triaged

Each issue got a comment with its reason, plus the `after-P3` label. Phase labels where noted.

- **P4 obligations:**
  - #334 (`phase-4`): no order is lost or doubled; holds review is P4.S5.
  - #342 (`phase-4`): abandoned status for held intakes; P4.S5.
  - #335: review minors, including the ADR 0016 `cod_order` indexes for P4.S2.
- **Later phases:**
  - #283 (`phase-8`);
  - #292 (`phase-5`);
  - #295 (`phase-8`): CDN purge is a no-op until #313.
- **No security, isolation, money or P4 impact:**
  - #284–#291, #296, #297: storefront and catalog hardening, performance and polish;
  - #309, #310, #316: delivery-pricing performance, round-trip and display;
  - #324, #325, #326, #343, #344: revalidation detail, cache performance, review minors, copy.
- **Bounded or unreachable:**
  - #302: about 90 s stale availability; intake re-prices on the server;
  - #308: a role with edit-but-not-view; decide in the permission review;
  - #339: the Shop API is HMAC-internal and nothing calls `setCustomerForOrder`;
  - #341: a full Postgres outage needs an ADR 0002 §7 change; partial outages are covered.
- **Local-only or upstream:**
  - #311: test:arch timeouts on a loaded machine;
  - #314: Debian packages with no published fix; the post-P3 `--ignore-unfixed` Trivy run is clean.
- **Gated by the real staging deploy:** #313 (user accounts, D3524), #315 and #304 (multi-country, out of scope) stay deferred as decided.

### Older open issues
The `after-P2` and P1 audit issues (#113–#281) and the roadmap session issues (#20–#65) are unchanged. They were triaged at the P1 and P2 phase ends, and P3 changes none of their reasons. No P3 change touched their code paths in a way the audit flagged.

## For the user to confirm
- **ADR 0015 amendment item 4 (tokens, #366).** It was added to the 2026-11-29 amendment after the user accepted that amendment. It records what #374 built, and needs the user's confirmation.

## What P4 inherits (read before P4.S1)
- `cod_order` now keeps `address`, `buyerNote` and `overweightFeeShown`.
  - `cod_order_item` keeps `kind`, `originalUnitPrice`, `giftOfferId`, `addonOfferId`, `parentVariantId` and `productId`.
  - Orders placed before #373 have nulls there (D3534).
- P4.S3 makes `quoteHash` nullable (#354) and should add the ADR 0016 list indexes (#335).
- P4.S5's hold release must re-price and refuse an unresolved delivery (D3532). P4's abandoned list must resolve variant ids through the row's own store (#340).
- Spool dead letters now carry a #358 reason for unholdable entries.

## Landing
- Phase PR #380 (`phase/P3-audit` → `main`) merged as squash `84ffac34` on 2026-11-29 after 66/66 checks green, including the browser run.
- Its first head had two runner timeouts and the #281 failure; both were fixed forward in #381 and #382.

## Verification
- **Local:** unit tests, lint and typecheck of every touched package. That includes order-intake (241), offers (698), rate-limit (99), storefront-api (162), all storefront unit tests (751) and `test:arch`.
- **CI:** the new integration and e2e tests run on GitHub on the `phase/P3-audit` pushes and the phase PR into `main`.
- **Security sweep (2026-11-29):** no secret-scanning alerts; Dependabot alert 11 (medium) is tracked in #371.

# P6 phase-end fixes: plan

**Goal:** close what the phase-end audits found: work given up in silence, a test that fails by chance, write routes a form can reach, and alerts that miss the first event.

**Branch:** `fix/p6-phase-end` from `phase/P6` at `0caa98ba6`. **Issues:** 783, 834, 589. One PR against `phase/P6`.

## Global Constraints
- CLAUDE.md rules apply. No AI attribution in commits or the PR. No comments in new code.
- One Conventional Commit per task, tests first. Locally only lint, unit tests and one-package typecheck, through the small-check queue; CI runs the rest.
- `ops/alerts/rules.yml`, its tests and the runbook change together. Every alert has a promtool test that starts from the series the code really starts.
- Nothing is pushed twice per task; the coordinator may add tasks.

## Decisions
| Id | Decision |
|---|---|
| D6360 | **A delivery whose consumer no longer exists ends as `failed`, "consumer unknown", 48 hours after its row was last written (`updatedAt`).** Every attempt and every re-queue writes the row, and an old server that knows the consumer does both, so two quiet days mean that no server takes it. The next retry time lives only in BullMQ, and a new server can use up tries of a consumer it doesn't know without writing the row, so the limit is at least a day longer than all the waits between the tries of any queue together (23.9 h at most); a unit test holds that against `QUEUES`. The write itself names the limit, so a row an old server takes after the scan is left alone. |
| D6361 | It counts as `outbox_deliveries_total{consumer="unknown", result="failed"}`, one fixed label; the log names the real consumer. No consumer may register the name `unknown`. |
| D6362 | `job_reconciler_exhausted_total` gets a second label, `source`, so that the alert can leave out the two sources whose failures alert by themselves (`outbox-delivery`, `inbound-webhook`). Each source names its queues and starts at 0 for those. |
| D6363 | **The JSON guard is on every REST write by itself** (replaces D4981's "per controller"). It is a global guard of `RbacPlugin`. Its error and its answer (415, the signal) live in tenancy next to `ServerFaultFilter`, because a controller's own catch-all filter is asked before a global one and would answer 500. A route that takes another body says so with `@AcceptsOtherBody()`; today that is the signed webhook and the CSV import, which checks `text/csv` itself. Limit: a write registered as middleware instead of a controller is outside the guard and the list; there is none today. |
| D6364 | One failing parcel no longer stops `parcel-end-backfill`: the others are done first, then the run fails, so the task never counts as succeeded and its stall alert notifies. |
| D6365 | **Paying a salary needs `team.salaries.pay` on every live store** (D6326: the money leaves a wallet the whole business shares; coordinator's ruling 59). Checked in `MemberActions.pay`, which REST and GraphQL share. |
| D6366 | **A down migration that would lose recorded data refuses**, through one shared helper that names the migration and what would be lost. Rows the `up` itself made and nobody changed don't count as recorded. |
| D6367 | "Go through all, count what failed, throw at the end" is one shared helper, `attemptEach` in `@cod/shared`: its users are in `application/`, which may not import a platform entry (D121). The due expenses, the label expiry, the late scan and the parcel backfill use it; P6.S1's pack check (852) follows once merged. |

## Task 1: work the reconciler gives up (issue 783, part 1)
- [x] `ReconcileMeter.counted(queue, outcome, count, source)` and `seed(source, queues)`; `ReconcileSource` names its `queues`, and `JobReconciler.registerSource` starts them at 0. `markExhausted` answers the jobs it really ended, and only those count, also when another one of the batch failed (today a partly failed batch is never counted). Unit tests: labels, 0 before the first event, one failing and one good row for every source.
- [x] `label-job` and `order-export` `markExhausted` count the failure in their own counters (`parcel_labels_total`, `order_export_jobs_total`), only for a row they really ended. Check the other four sources the same way; fix what is missing. Unit test per source changed.
- [x] Alert `JobsGivenUp`: `sum by (queue, source) (increase(job_reconciler_exhausted_total{source!~"outbox-delivery|inbound-webhook"}[1h])) > 0`, notify.
- [x] Alert `OutboxEventsFailing`: `outbox_deliveries_total{result="failed", consumer!~"inventory-.*|finance-.*"}` by consumer, notify, so every consumer's given-up event notifies. `OutboxConsumerFailingRatio` leaves out `unknown`. One single failure notifies once; a burst may also fire the alert of its own flow.
- [x] Promtool tests (first event, one left-out source silent, nothing twice), runbook rows, the list in `ops-observability.test.ts`.

## Task 2: events of a removed consumer (issue 783, part 2)
- [x] New `application/removed-consumers.ts`: `RemovedConsumers.end(now): Promise<{ ended: number }>`, run by the outbox sweeper's task after the sweep. It reads open deliveries whose consumer is none of `registry.names()` and whose `updatedAt` is more than `REMOVED_CONSUMER_QUIET_MS` (48 h) ago, in batches within a budget of 10 s (the task has 60 s and the sweep may take 40), and ends each through `store.finishDelivery` in its business's scope. It counts and logs only when `finishDelivery` answers true. One failing row doesn't stop the others.
- [x] A new method of the due-scan port carries the query. `OutboxReconcileSource.toJob` keeps skipping unknown names; its warning is logged once per consumer per run, not per row.
- [x] `OutboxConsumerRegistry` refuses the name `unknown`; `seed` starts it at 0.
- [x] Unit tests: the clock edge, the limit against the sum of every queue's waits, an ended row not counted, a failing row. Integration tests: ends and counts after 48 h; left alone at 47 h, after an attempt by a server that knows it, and for a known consumer; two businesses.

## Task 3: the JSON guard everywhere (issue 589)
- [x] First: `JsonRequiredError`, its answer and its signals move to tenancy; `ServerFaultFilter` and the four catch-all filters (`storefront-api/api/error-mapping.ts`, `quote-error-mapping.ts`, `order-intake/api/intake-error-mapping.ts`, `team/api/public-error-filter.ts`) hand it over. A test per filter: 415 with the code, never 500.
- [x] `RequireJsonGuard` as `APP_GUARD` and `JsonRequiredFilter` as `APP_FILTER` in `RbacPlugin`; `@AcceptsOtherBody()` in `@cod/plugin-rbac/guard`, read from the handler only.
- [x] `apps/server/tests/unit`: every write route of every controller the built config registers (by Nest's metadata, all roles), with the reviewed list of exceptions. A new exception fails until it is added to the list.
- [x] e2e on a real server: each of those routes, sent as `text/plain` and as a form, answers 415: with an owner's session on protected routes (Vendure's own guard is asked first), without one on public routes, signed on `/store`; the webhook, the CSV import and a GraphQL upload still work.
- [x] `@cod/plugin-rbac` becomes a normal dependency of `platform-webhooks` (workspace link, lockfile lines by hand).
- [x] Clients: every caller of a newly guarded route sends JSON, also for an empty body (dashboard, storefront relay, test kits).
- [ ] Last, when the other sessions' PRs are merged: take the class decorator `@RequireJson()` off every controller and delete it.

## Task 4: silent first alerts
- [x] The drift counter starts at 0 at bootstrap; unit test. The promtool test says what it relies on by its name.
- [x] `OrderCheckNeverRan`, `ParcelEndBackfillStalled`, `ParcelEndBackfillNeverRan`, with promtool tests and runbook rows, like `InventoryHoldCheck*`.
- [x] The helper of D6367 with a unit test (all done; one fails and the rest go on, then it throws with the count; each failure reported once). The three present copies use it, keeping their signals and error codes.
- [x] `parcel-end-backfill` uses it **per parcel**: a failing parcel is logged with an `event` and its ids, the rest of its business and the other businesses go on. A page that can't be read fails the run. Test with one failing and one good parcel in each of two businesses.

## Task 5: the leak check (issue 834)
- [x] `/(?<!\d)9137(?!\d)/`: the value as a whole number, never digits inside an id. A small test shows that the id `263517743989137408` passes and the value is still caught.

## Task 6: paying a salary needs the right on every store
- [x] `MemberActions.pay` asks `EveryStorePermissions` for `team.salaries.pay` before it reads anything; a refusal looks like every other missing right on that surface.
- [x] The server tells the dashboard whether the viewer can really pay, with the same check; the button shows only then. No second copy of the rule in the frontend.
- [x] The key's help text (ar, en) says that the salary is paid from a wallet the whole business shares and that the right is needed on every store.
- [x] Integration tests over REST and GraphQL: a custom role with the key on one of two stores is refused and nothing is booked; on both it pays; an archived store isn't asked. Unit test of the button. Existing salary tests and sweeps follow.

## Task 7: down migrations refuse to lose data
- [ ] The helper of D6366, used by the three that refuse today and by: 1799100000000-inventory, 1799200000000-finance-wallets, 1799300000000-carrier-charges, 1799350000000-parcel-end-corrections, 1799600000000-stock-locations, 1799610000000-goods-places, 1799800000000-missing-settlements, 1799900000000-returned-without-cash, 1799900000010-kept-everything, 1800000000000-packaging. The guard is the first statement. No `up` changes.
- [ ] 1799600000000: the first location each store got from the migration or its trigger, unchanged, doesn't block; a second location, a changed one or units elsewhere do.
- [ ] 1799700000001-pack-stock-setting-cleared: the way down touches packs only.
- [ ] Unit test: the first statement of each of these downs is a refusal. On a real database: one refusal with data (rows still there after), and the same down on an empty one.

## End of session
- [ ] Inventory ticks: none. Handoff: a section in `docs/roadmap/handoff/P6.S3.md`. D6360 to D6367 in `docs/roadmap/P6-decisions.md`.
- [ ] Adversarial review of Tasks 2 and 3, a normal one of the rest. Evidence: API answers of Task 3 from a live server.
- [ ] Push, PR with `Closes #783`, `Closes #834`, `Closes #589`, green CI, security alerts, the coordinator's word, merge, report.

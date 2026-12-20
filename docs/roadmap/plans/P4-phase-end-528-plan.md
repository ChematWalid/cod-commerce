# P4 phase end: #528 (cancel gives offer and code uses back) and #529 item 1 (merge lock order)

Decisions D4900–D4909 in `docs/roadmap/P4-decisions.md` under `## P4 phase end`.

## #528: where the uses move

Every way into `Cancelled` and out of it runs Vendure's `transitionToState`, so the COD process hook
`OrderOpsTransitions.afterMove` (`plugins/order-ops/infrastructure/vendure/order-ops-transitions.ts`) sees all of them
in the move's own transaction: the staff cancel and restore (`order-actions.service.ts` through
`order-move.adapter.ts`), the customer-block cancel (`BLOCK_CANCEL`, one transaction per order), the merge's
`cancelMerged`, and a superadmin's Vendure-native `transitionOrderToState` / `cancelOrder`. There is no "reject" of a
placed order: the intake spam verdict `reject` refuses the order before it exists (no uses were recorded), and the
intake race loser rolls its uses back with it. Mark-as-spam is a flag only (D4114).

- Done: commit 1 (`fix(order-ops): give offer and code uses back…`), commit 2 (#529-1). The red run before the fix
  could not be observed: the suite's 120 s boot timed out twice on the loaded host (see the PR).
- New `OrderMoveUses` (`infrastructure/vendure/order-move-uses.ts`): for `→ Cancelled` from a held state it reads the
  `cod_order` row's `appliedOffers`/`buyerOrdersBefore` and calls `OfferUsageService.releaseOrderUses`; for
  `Cancelled → Pending` (restore) it calls `recordOrderUses` and throws `OrderMoveRefusedError(RESTORE_OFFER_LIMIT)`
  (422) when an offer or code is at its limit, rolling the restore back. The context is the order's store channel
  (`ctx.copy(channel)`, same transaction), found the way the recorder finds it.
- Exactly once per real move: the recorder refuses a move whose row is no longer in `from` (409) and rolls it all back,
  and a second cancel of a cancelled order is "already there" (no move). So cancel, cancel again, restore, cancel keeps
  the count right.
- Merge: drop its own `repricer.moveUses(merged, [])` (D4809 step 4): the merged order's cancel now releases its uses.
- OTel counter `order_ops_order_uses_moved_total{kind=offer|code, direction=released|retaken}`, one unit test.

## Lock order (after #528)

The hook moves the uses **before** the stock, matching placement (intake: counters, then stock) and the edit
(`moveUses`, then Vendure stock). Order row lock first everywhere.

| Flow | Acquisition order |
|---|---|
| Placement (intake) | offer counters, code counters (applied order), stock allocation |
| Edit | order row, counters (release held, then record taken), stock |
| Cancel / restore | order row, counters (release / retake), stock release / allocation, `cod_order` row |
| Merge | both order rows (id order), cancel: merged counters, merged stock; edit: kept counters, kept stock |

The merge still takes the kept order's counters after the merged order's stock: #529-1 is real (see below).

## #529 item 1: fix

1. `OfferUsageService` takes counter rows in one fixed order: offer ids ascending, then codes ascending, in
   `recordOrderUses`, `releaseOrderUses` and a new `moveOrderUses(held, taken)` (one ascending pass over the union, so
   the edit no longer locks Z then Y). `PricingRepricer.moveUses` uses it.
2. The merge first locks every counter row its transaction may touch (`lockOrderCounters`, via `OrderRepricer.lockUses`:
   the store's offer rows by id, then the two orders' codes), before the cancel's stock: so all its counters precede stock. The kept order's
   re-priced offer set is unknown until after the cancel (the preview needs the merged units free), so the store's
   offers are locked as a whole (a store has tens of offers, merges are rare and short).
3. `api/merge/order-merges.ts` maps `55P03` and `40001` like `40P01` (retryable 409).

## Tests (first)

- Integration `plugins/order-ops/tests/integration/order-uses-release.int.test.ts`: a limited automatic offer
  (`totalUsageLimit`) and a limited code (`usageLimit`) on one order: place (both 1), cancel (both 0); cancel again
  (still 0); restore (both 1); restore refused 422 when the code was used up meanwhile (order stays cancelled, counts
  unchanged); superadmin Vendure cancel releases too; merge of two coded orders counts once; business B's order cancel
  leaves A's counts alone.
- Unit: `order-move-uses.test.ts` (which moves release/retake, no-op without offers, refusal), signals test for the
  new counter, `offer-usage.service.test.ts` for the ascending order and `moveOrderUses`, merge service test for the
  lock-before-cancel order and no own release.

## Fix round after the Opus review (done)

- [x] A. Red run: the new `order-uses-release` file against the pre-#528 `src` (detached worktree, not committed): 5 of
  6 tests fail (no release on cancel, no retake on restore, no 422, no release on the superadmin cancel, B's cancel);
  the merge test passes because the old merge released the merged order's uses itself.
- [x] B. `order-uses-concurrency.int.test.ts`: a merge, then a cancel, racing a placement on the same offers, code and
  variants (`Promise.all`, 4 rounds each); asserts no deadlock and exact counts and allocated stock.
- [x] C1. A restore skips a code deleted after the cancel and logs `order_ops.restore.code_missing` (D4907).
- [x] C2. `lockOrderCounters` de-duplicates and normalises codes without the quote bounds (7 codes unit test).
- [x] C3. Vendure `cancelOrder` integration test; its stock-before-counters exception noted in D4900 and D4905.
- [x] C4. De-dup and pre-deploy recount noted in D4905/D4900; recount issue #569.
- [ ] C5. Deferred to issue #570 (changes the recorder's contract and needs a new order-intake reader method).
- [x] C6. Place, edit to another offer, cancel: the edited offer's use is given back.

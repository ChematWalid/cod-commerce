import { normaliseCode } from '../domain/engine/codes';
import { compareOfferIds } from '../domain/engine/combine';
import type { OrderUsage } from '../domain/engine/order-usage';
import type { ActiveStorePort } from '../domain/ports/active-store.port';
import type { OfferUsageCounterPort } from '../domain/ports/offer-usage-counter.port';
import type { OperationContext } from '../domain/ports/operation-context.port';
import type { StoreScope } from '../domain/store-scope';
import { parseOrderUsage } from './order-usage.schema';
import { assertOnOwnChannelOf } from './store-channel';

/** What the usage use case reaches the counts through. */
export interface OfferUsagePorts {
  readonly counter: OfferUsageCounterPort;
  /** Checks every call's `ctx` is on `scope`'s store channel, archived or not (D2448). */
  readonly stores: ActiveStorePort;
}

/** The uses an order could not take: their offer or code was already at its limit (or is not the store's). */
export interface RecordedOrderUses {
  readonly refusedOfferIds: readonly string[];
  readonly refusedCodes: readonly string[];
  /** The refused codes the store has no row for any more (deleted since the order used them): part of `refusedCodes`. */
  readonly missingCodes: readonly string[];
}

/** Codes as their rows are keyed, so a code is locked at the same place in the order whatever its case. */
const compareCodes = (left: string, right: string): number => {
  const [a, b] = [normaliseCode(left), normaliseCode(right)];
  return a === b ? 0 : a < b ? -1 : 1;
};

const NO_USES: OrderUsage = { offerIds: [], codes: [] };

/**
 * Counts the total uses of a store's offers and codes for its orders (D2447): P3.S4 records an order's uses at intake
 * and gives them back when the order is cancelled or rejected; P4.S3 moves them on a saved edit. Each count joins the
 * transaction `ctx` carries, so the uses commit or roll back with the order. Build the uses with `orderUsageOf` from
 * the token's `o` or the order's stored `appliedOffers` (D2445); business and store come from `scope` only, and a call
 * whose `ctx` is not on `scope`'s store channel is refused with `NoActiveStoreError` (D2448). A job or worker must
 * therefore call with a context on the order's store channel. An archived store's orders still record and give back
 * their uses on that channel: an order in flight when its store was archived can still be cancelled or rejected.
 *
 * Every count takes its row locks in one order (D4905): offer ids by number, then codes; so two transactions counting
 * the same offers never wait on each other in a cycle.
 */
export class OfferUsageService {
  constructor(private readonly ports: OfferUsagePorts) {}

  /**
   * Adds one use of each offer and code of `uses` that is under its limit and reports the others, which stay at
   * their limit: the quote token is a commitment (ADR 0004), so what to do with an order that raced another for the
   * last use is the caller's decision.
   *
   * @throws {@link InvalidQuoteRequestError} when `uses` breaks the order usage bounds.
   * @throws {@link NoActiveStoreError} when `ctx` is not on `scope`'s store channel (an archived store's is accepted).
   */
  recordOrderUses(ctx: OperationContext, scope: StoreScope, uses: OrderUsage): Promise<RecordedOrderUses> {
    return this.moveOrderUses(ctx, scope, NO_USES, uses);
  }

  /**
   * Gives one use of each offer and code of `uses` back; a count already at 0 stays there.
   *
   * @throws {@link InvalidQuoteRequestError} when `uses` breaks the order usage bounds.
   * @throws {@link NoActiveStoreError} when `ctx` is not on `scope`'s store channel (an archived store's is accepted).
   */
  async releaseOrderUses(ctx: OperationContext, scope: StoreScope, uses: OrderUsage): Promise<void> {
    await this.moveOrderUses(ctx, scope, uses, NO_USES);
  }

  /**
   * Moves an order's uses from `held` to `taken` (a saved edit) in one pass in lock order: each offer and code of
   * either set is given back if held, then counted if taken; the taken ones at their limit are reported, as
   * {@link recordOrderUses} does.
   *
   * @throws {@link InvalidQuoteRequestError} when either set breaks the order usage bounds.
   * @throws {@link NoActiveStoreError} when `ctx` is not on `scope`'s store channel (an archived store's is accepted).
   */
  async moveOrderUses(
    ctx: OperationContext,
    scope: StoreScope,
    held: OrderUsage,
    taken: OrderUsage,
  ): Promise<RecordedOrderUses> {
    await assertOnOwnChannelOf(this.ports.stores, ctx, scope);
    const [from, to] = [parseOrderUsage(held), parseOrderUsage(taken)];
    const { counter } = this.ports;
    const refusedOfferIds = await movedInOrder(from.offerIds, to.offerIds, compareOfferIds, {
      release: (offerId) => counter.releaseOfferUse(ctx, scope, offerId),
      record: (offerId) => counter.recordOfferUse(ctx, scope, offerId),
    });
    const refusedCodes = await movedInOrder(from.codes, to.codes, compareCodes, {
      release: (code) => counter.releaseCodeUse(ctx, scope, code),
      record: (code) => counter.recordCodeUse(ctx, scope, code),
    });
    const missingCodes = refusedCodes.length === 0 ? [] : await counter.missingCodes(ctx, scope, refusedCodes);
    return { refusedOfferIds, refusedCodes, missingCodes };
  }

  /**
   * Locks every count a transaction about to give back `uses` and re-price may move (D4905): all the store's offers,
   * then the codes of `uses`, in lock order. A caller that must free stock before it knows the offers it will count
   * (the merge) takes them first, so no count waits behind its stock locks.
   *
   * @throws {@link NoActiveStoreError} when `ctx` is not on `scope`'s store channel (an archived store's is accepted).
   */
  async lockOrderCounters(ctx: OperationContext, scope: StoreScope, uses: OrderUsage): Promise<void> {
    await assertOnOwnChannelOf(this.ports.stores, ctx, scope);
    // Not parsed: two merged orders may hold more codes together than one quote allows (MAX_QUOTE_CODES).
    const codes = [...new Set(uses.codes.map(normaliseCode))].sort(compareCodes);
    await this.ports.counter.lockCounters(ctx, scope, codes);
  }
}

/** The two moves of one counter. */
interface CounterMoves {
  readonly release: (key: string) => Promise<boolean>;
  readonly record: (key: string) => Promise<boolean>;
}

/** Releases the held keys and records the taken ones, key by key in `compare` order; the taken ones refused. */
async function movedInOrder(
  held: readonly string[],
  taken: readonly string[],
  compare: (left: string, right: string) => number,
  moves: CounterMoves,
): Promise<string[]> {
  const refused: string[] = [];
  for (const key of [...new Set([...held, ...taken])].sort(compare)) {
    if (held.includes(key)) await moves.release(key);
    if (taken.includes(key) && !(await moves.record(key))) refused.push(key);
  }
  return refused;
}

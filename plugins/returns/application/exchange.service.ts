import {
  type ExchangeableItem,
  type ExchangeAmounts,
  exchangeErrorCodeOf,
  type ExchangeOrderBody,
  exchangeOutcomeOf,
  type ExchangeQuoteBody,
  type ExchangeReason,
  exchangeSettlementOf,
  ORDER_PLACEMENT_CODES,
  type TenantScope,
} from '@cod/shared';
import { type EarlierExchange, exchangeRefusalOf } from '../domain/eligibility';
import { failureOf, ReturnRefusalError } from '../domain/errors';
import type {
  DeliveredParcel,
  ExchangeLinks,
  ExchangeParcels,
  ExchangeSignals,
  NewOrderPrefill,
  NewOrderTotals,
  OrderCopies,
  PlacedExchange,
} from '../domain/ports/exchanges.port';
import type { ReturnCaller, ReturnedOrder, ReturnedOrders, ReturnJournal } from '../domain/ports/returned-orders.port';
import type { ReturnRecord } from '../domain/ports/returns-store.port';
import { chosenOf, unitsLeftOf } from '../domain/units';
import type { ExchangeCredit } from './exchange-credit';
import type { OpenReturnService } from './open-return.service';
import { reachedOrder } from './reached-order';
import type { ReturnSettlement } from './return-settlement';

/** What exchanging orders works with. */
export interface ExchangePorts<C> {
  readonly orders: ReturnedOrders<C>;
  readonly parcels: ExchangeParcels;
  readonly copies: OrderCopies;
  readonly links: ExchangeLinks;
  readonly credit: Pick<ExchangeCredit, 'of'>;
  readonly journal: Pick<ReturnJournal, 'exchanged'>;
  readonly signals: ExchangeSignals<C>;
}

/** What the exchange form starts from, or why the order cannot be exchanged. */
export type ExchangePrefill =
  | { readonly eligible: false; readonly reason: ExchangeReason }
  | (NewOrderPrefill & { readonly eligible: true; readonly returnable: readonly ExchangeableItem[] });

/** An order, its returns as they stand, and the parcel that brought it. */
interface Standing {
  readonly order: ReturnedOrder;
  readonly returns: readonly ReturnRecord[];
  readonly delivered: DeliveredParcel | null;
  readonly reason: ExchangeReason | null;
}

/**
 * Exchanges the goods of a delivered order for others (D5307 to D5322): the new order is a copy at today's prices,
 * credited with what the buyer paid for the goods that come back.
 */
export class ExchangeService<Ctx> {
  constructor(
    private readonly ports: ExchangePorts<Ctx>,
    private readonly settlement: ReturnSettlement,
    private readonly returns: Pick<OpenReturnService<Ctx>, 'plan'>,
  ) {}

  /** The form's start; writes nothing. @throws {ReturnRefusalError} `NOT_FOUND` for an order out of the caller's reach. */
  prefill(ctx: Ctx, orderId: string): Promise<ExchangePrefill> {
    return this.asCaller(ctx, async (caller) => {
      const { order, returns, reason } = await this.standingOf(caller, orderId, { names: true });
      if (reason !== null) return { eligible: false, reason };
      const left = unitsLeftOf(order.items, returns);
      const returnable = order.items
        .map(({ id, itemId, componentId, productId, variantId, label, pack, total, quantity }) => ({
          ...{ itemId, componentId, productId, variantId, label, pack },
          unitPrice: Math.floor(total / quantity),
          quantity: left.get(id) ?? 0,
        }))
        .filter(({ quantity }) => quantity > 0);
      return { ...(await this.ports.copies.prefill(caller, orderId)), eligible: true, returnable };
    });
  }

  /**
   * What the new order costs today, the credit of the chosen goods, and what is left to collect or to give back.
   * Writes nothing.
   *
   * @throws {ReturnRefusalError} `NOT_FOUND`, `UNITS_EXCEEDED`, or the reason the order cannot be exchanged.
   */
  quote(ctx: Ctx, orderId: string, body: ExchangeQuoteBody): Promise<NewOrderTotals & ExchangeAmounts> {
    return this.asCaller(ctx, async (caller) => {
      const credit = await this.creditOf(caller.scope, eligible(await this.standingOf(caller, orderId)), body);
      const totals = await this.ports.copies.quote(caller, orderId, body);
      const { collect, owed } = exchangeSettlementOf({ total: totals.total, credit, outcome: 'pending' });
      return { ...totals, credit, collect, owed };
    });
  }

  /**
   * Places the new order, links it to the original with its credit, and holds the goods that come back: all of it or
   * nothing, once per `key`. The original is locked before anything else and until the end.
   *
   * @throws {ReturnRefusalError} as {@link quote}, or `TOTAL_CHANGED` when the total or the credit is not the quoted one.
   * @throws {DomainError} order-ops' refusal of the new order or of the key.
   */
  place(ctx: Ctx, orderId: string, body: ExchangeOrderBody, key: string): Promise<PlacedExchange> {
    return this.ports.signals.exchanging(() => this.placeAndTell(ctx, orderId, body, key));
  }

  private async placeAndTell(ctx: Ctx, orderId: string, body: ExchangeOrderBody, key: string): Promise<PlacedExchange> {
    let placedId: string | undefined;
    const answer = await this.asCaller(ctx, async (caller) => {
      let original: ReturnedOrder | undefined;
      return this.ports.copies.place(caller, orderId, body, {
        key,
        beforePlace: async () => {
          const standing = eligible(await this.standingOf(caller, orderId, { lock: true }));
          assertQuoted(await this.creditOf(caller.scope, standing, body), body.credit);
          original = standing.order;
          return { carrierAccountId: standing.delivered.carrierAccountId };
        },
        afterPlace: async ({ id, total }) => {
          assertQuoted(total, body.total);
          if (original === undefined) throw new Error('An exchange is placed after its original is locked');
          await this.link(caller.scope, original, id, body);
          placedId = id;
        },
      });
    }).catch((error: unknown) => {
      this.ports.signals.exchangeEnded(ctx, orderId, failureOf(error));
      throw error;
    });
    if (placedId !== undefined) {
      this.ports.signals.exchangeEnded(ctx, orderId, { outcome: 'placed', exchangeOrderId: placedId });
    }
    return answer;
  }

  /** What the chosen units are worth, all of them still left. @throws {ReturnRefusalError} `UNITS_EXCEEDED` */
  private async creditOf(
    scope: TenantScope,
    { order, returns }: Standing,
    { returned }: ExchangeQuoteBody,
  ): Promise<number> {
    const chosen = chosenOf(order.items, unitsLeftOf(order.items, returns), returned);
    return this.ports.credit.of(scope, order, returns, chosen);
  }

  private async link(
    scope: TenantScope,
    original: ReturnedOrder,
    exchangeOrderId: string,
    { returned, credit }: ExchangeOrderBody,
  ): Promise<void> {
    await this.ports.links.link(scope, { originalId: original.id, exchangeId: exchangeOrderId, credit });
    await this.returns.plan(scope, original, { exchangeOrderId, items: returned });
    await this.ports.journal.exchanged(scope, original, exchangeOrderId);
  }

  /** Runs `work` on the stores where the caller may both create an order and open a return (D5308). */
  private asCaller<T>(ctx: Ctx, work: (caller: ReturnCaller) => Promise<T>): Promise<T> {
    return this.ports.orders.run(ctx, 'orders.create', work, 'orders.returns.create');
  }

  /** The order as an exchange finds it. With `lock` it stays locked, and what a lost event left planned is settled. */
  private async standingOf(
    caller: ReturnCaller,
    orderId: string,
    { lock = false, names = false }: { readonly lock?: boolean; readonly names?: boolean } = {},
  ): Promise<Standing> {
    const { scope } = caller;
    const order = await reachedOrder(this.ports.orders, caller, orderId, { lock, names });
    const returns = lock
      ? await this.settlement.settlePlanned(scope, order)
      : (await this.settlement.standingOf(scope, order)).returns;
    const delivered = await this.ports.parcels.deliveredOf(scope, order.id);
    const earlier = await this.earlierOf(scope, returns);
    return { order, returns, delivered, reason: exchangeRefusalOf({ order, returns, delivered, earlier }) };
  }

  /** Each exchange is read before its parcels: one cancelled while it was handed over committed that parcel first. */
  private async earlierOf(scope: TenantScope, returns: readonly ReturnRecord[]): Promise<EarlierExchange[]> {
    const earlier: EarlierExchange[] = [];
    for (const record of returns) {
      const exchange = await this.settlement.exchangeOf(scope, record);
      if (exchange === null) continue;
      const parcel = await this.ports.parcels.whereaboutsOf(scope, exchange.id);
      earlier.push({ outcome: exchangeOutcomeOf(exchange), parcel });
    }
    return earlier;
  }
}

type EligibleStanding = Standing & { readonly delivered: DeliveredParcel };

/** `standing`, when nothing stops the exchange. @throws {ReturnRefusalError} with the reason */
function eligible(standing: Standing): EligibleStanding {
  const { reason, delivered } = standing;
  if (reason !== null) throw new ReturnRefusalError(exchangeErrorCodeOf(reason));
  if (delivered === null) throw new Error('An exchange without a delivered parcel is refused');
  return { ...standing, delivered };
}

/** @throws {ReturnRefusalError} `TOTAL_CHANGED`: staff see the new amounts before they place it (R13). */
function assertQuoted(amount: number, quoted: number): void {
  if (amount !== quoted) throw new ReturnRefusalError(ORDER_PLACEMENT_CODES.TOTAL_CHANGED);
}

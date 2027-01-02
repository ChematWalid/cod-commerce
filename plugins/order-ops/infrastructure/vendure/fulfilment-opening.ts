import { stockUnitsOf } from '@cod/plugin-order-intake';
import type { TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { type Fulfillment, FulfillmentService, isGraphQlErrorResult, Order, OrderService } from '@vendure/core';
import type { DispatchOpening, DispatchOrder, SentAgainOpening } from '../../application/dispatch/order-dispatch.port';
import { SYSTEM_ACTION } from '../../domain/order-moves';
import type { FulfilmentOrigin, FulfilmentStore } from '../../domain/ports/fulfilment-places.port';
import { RegisteredFulfilmentPlaces } from '../fulfilment-places.registry';
import { type DispatchTarget, refusedBy } from './dispatch-target';
import { fulfilmentInputOf } from './fulfilment-input';
import { withOrderOpsAction } from './order-ops-action.context';
import { OrderStockHold } from './order-stock-hold';

interface OpeningAt {
  readonly target: DispatchTarget;
  readonly store: FulfilmentStore;
  readonly origin: FulfilmentOrigin;
  readonly openedId: string | null;
}

export const openingAt = (target: DispatchTarget, scope: TenantScope, order: DispatchOrder): OpeningAt => ({
  target,
  store: { scope, storeId: order.storeId },
  origin: { originId: order.originId ?? null, isAtCarrier: Boolean(order.trackingNumber) },
  openedId: order.fulfilmentId ?? null,
});

const refused = (reason: Extract<DispatchOpening, { kind: 'refused' }>['reason']): DispatchOpening => ({
  kind: 'refused',
  reason,
});
const opened = (fulfilmentId: string): DispatchOpening => ({ kind: 'opened', fulfilmentId });

@Injectable()
export class FulfilmentOpening {
  constructor(
    private readonly orders: OrderService,
    private readonly fulfilments: FulfillmentService,
    private readonly stock: OrderStockHold,
    private readonly places: RegisteredFulfilmentPlaces,
  ) {}

  async open(at: OpeningAt, held: Order): Promise<DispatchOpening> {
    const { onStore } = at.target;
    const variants = await this.stock.lock(onStore, held);
    const live = (await this.ofOrder(at.target)).filter(({ state }) => state !== 'Cancelled');
    const whole = await this.wholeOf(at.target, held, live);
    if (whole?.state === 'Pending') return this.openAgain(at, held, String(whole.id));
    if (live.length > 0) return refused('partlyFulfilled');
    const isAtCarrier = at.origin.isAtCarrier;
    const isShortAtOrigin = () => this.isShort(at, held, null);
    const sale = { order: held, variants, isAtCarrier, isShortAtOrigin };
    const sold = await this.stock.sellHeld(onStore, sale, () => this.sell(at, held));
    return typeof sold === 'string' ? refused(sold) : opened(String(sold.id));
  }

  async openAsSent(at: OpeningAt & { readonly openedId: string }, held: Order): Promise<SentAgainOpening> {
    if (!(await this.isAsSent(at.target, held, at.openedId))) return { kind: 'refused', reason: 'unitsChanged' };
    return this.open({ ...at, origin: { ...at.origin, isAtCarrier: true } }, held);
  }

  async isAsSent(target: DispatchTarget, held: Order, sentFulfilmentId: string): Promise<boolean> {
    const isInUse = (await this.ofOrder(target)).some(({ state }) => state !== 'Cancelled' && state !== 'Pending');
    return !isInUse && (await this.holdsUnitsOf(target, held, sentFulfilmentId));
  }

  async holdsUnitsOf(target: DispatchTarget, held: Order, sentFulfilmentId: string): Promise<boolean> {
    const sent = (await this.ofOrder(target)).filter(({ id }) => String(id) === sentFulfilmentId);
    return (await this.wholeOf(target, held, sent)) !== undefined;
  }

  async hasLeftWith(target: DispatchTarget, fulfilmentId: string): Promise<boolean> {
    const named = (await this.ofOrder(target)).find(({ id }) => String(id) === fulfilmentId);
    return named?.state === 'Shipped' || named?.state === 'Delivered';
  }

  private ofOrder({ onStore, orderId }: DispatchTarget): Promise<Fulfillment[]> {
    return this.orders.getOrderFulfillments(onStore, new Order({ id: orderId }));
  }

  private async openAgain(at: OpeningAt, held: Order, fulfilmentId: string): Promise<DispatchOpening> {
    if (fulfilmentId === at.openedId) return opened(fulfilmentId);
    if (await this.isShort(at, held, fulfilmentId)) return refused('locationShort');
    await this.places.changeOrigin(at.store, fulfilmentId, at.origin);
    return opened(fulfilmentId);
  }

  private async sell({ target: { onStore, orderId }, origin }: OpeningAt, held: Order): Promise<Fulfillment> {
    const result = await withOrderOpsAction({ ...SYSTEM_ACTION, orderId, origin }, () =>
      this.orders.createFulfillment(onStore, fulfilmentInputOf(held)),
    );
    if (isGraphQlErrorResult(result)) throw refusedBy('open', orderId, result);
    return result;
  }

  private isShort({ store, origin }: OpeningAt, held: Order, fulfilmentId: string | null): Promise<boolean> {
    return this.places.isShortAt(store, { ...origin, units: stockUnitsOf(held), fulfilmentId });
  }

  private async wholeOf(
    { onStore }: DispatchTarget,
    { lines }: Order,
    live: readonly Fulfillment[],
  ): Promise<Fulfillment | undefined> {
    for (const fulfilment of live) {
      const held = await this.fulfilments.getFulfillmentLines(onStore, fulfilment.id);
      const unitsOf = new Map(held.map((line) => [String(line.orderLineId), line.quantity]));
      if (lines.every(({ id, quantity }) => quantity === (unitsOf.get(String(id)) ?? 0))) return fulfilment;
    }
    return undefined;
  }
}

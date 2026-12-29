import { Injectable } from '@nestjs/common';
import {
  type Fulfillment,
  FulfillmentService,
  isGraphQlErrorResult,
  Order,
  OrderService,
  type RequestContext,
} from '@vendure/core';
import type { DispatchOpening, SentAgainOpening } from '../../application/dispatch/order-dispatch.port';
import { fulfilmentInputOf } from './fulfilment-input';
import { OrderStockHold } from './order-stock-hold';

interface OrderOnStore {
  readonly onStore: RequestContext;
  readonly order: Order;
}

const unitsOf = (lines: readonly { readonly orderLineId: unknown; readonly quantity: number }[]) =>
  new Map(lines.map(({ orderLineId, quantity }) => [String(orderLineId), quantity]));

@Injectable()
export class FulfilmentOpener {
  constructor(
    private readonly orders: OrderService,
    private readonly fulfilments: FulfillmentService,
    private readonly stock: OrderStockHold,
  ) {}

  async open(locked: OrderOnStore, isAtCarrier: boolean): Promise<DispatchOpening> {
    const { onStore, order } = locked;
    const variants = await this.stock.lock(onStore, order);
    const live = await this.liveOf(locked);
    const whole = await this.wholeOf(locked, live);
    if (whole?.state === 'Pending') return { kind: 'opened', fulfilmentId: String(whole.id) };
    if (live.length > 0) return { kind: 'refused', reason: 'partlyFulfilled' };
    const sold = await this.stock.sellHeld(onStore, { order, variants, isAtCarrier }, async () => {
      const result = await this.orders.createFulfillment(onStore, fulfilmentInputOf(order));
      if (isGraphQlErrorResult(result)) {
        throw new Error(`Vendure refused to open a fulfilment of order ${String(order.id)}: ${JSON.stringify(result)}`);
      }
      return result;
    });
    return sold === 'stockShort'
      ? { kind: 'refused', reason: sold }
      : { kind: 'opened', fulfilmentId: String(sold.id) };
  }

  async openAsSent(locked: OrderOnStore, sentFulfilmentId: string): Promise<SentAgainOpening> {
    if (!(await this.isAsSent(locked, sentFulfilmentId))) return { kind: 'refused', reason: 'unitsChanged' };
    return this.open(locked, true);
  }

  async isAsSent(read: OrderOnStore, sentFulfilmentId: string): Promise<boolean> {
    const ofOrder = await this.ofOrder(read);
    const isInUse = ofOrder.some(({ state }) => state !== 'Cancelled' && state !== 'Pending');
    const sent = ofOrder.filter(({ id }) => String(id) === sentFulfilmentId);
    return !isInUse && (await this.wholeOf(read, sent)) !== undefined;
  }

  private async liveOf(locked: OrderOnStore): Promise<Fulfillment[]> {
    return (await this.ofOrder(locked)).filter(({ state }) => state !== 'Cancelled');
  }

  private ofOrder({ onStore, order }: OrderOnStore): Promise<Fulfillment[]> {
    return this.orders.getOrderFulfillments(onStore, new Order({ id: order.id }));
  }

  private async wholeOf(
    { onStore, order }: OrderOnStore,
    among: readonly Fulfillment[],
  ): Promise<Fulfillment | undefined> {
    for (const fulfilment of among) {
      const held = unitsOf(await this.fulfilments.getFulfillmentLines(onStore, fulfilment.id));
      if (order.lines.every(({ id, quantity }) => quantity === (held.get(String(id)) ?? 0))) return fulfilment;
    }
    return undefined;
  }
}

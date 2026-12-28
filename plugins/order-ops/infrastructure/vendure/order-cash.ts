import { CodPayments } from '@cod/plugin-order-intake';
import { Injectable } from '@nestjs/common';
import {
  isGraphQlErrorResult,
  type Order,
  OrderService,
  type Payment,
  PaymentService,
  type RequestContext,
} from '@vendure/core';

const CLOSED_BY_AN_END: readonly string[] = ['Settled', 'Cancelled'];

@Injectable()
export class OrderCash {
  constructor(
    private readonly orders: OrderService,
    private readonly payments: PaymentService,
    private readonly cod: CodPayments,
  ) {}

  /** The cash on delivery is collected, or never will be (ADR 0009 §4). */
  async close(ctx: RequestContext, orderId: string, how: 'settle' | 'cancel'): Promise<void> {
    for (const payment of await this.orders.getOrderPayments(ctx, orderId)) {
      if (payment.state === 'Authorized') await this.move(ctx, orderId, payment, how);
    }
  }

  async expectAgain(ctx: RequestContext, order: Order): Promise<void> {
    const made = await this.orders.getOrderPayments(ctx, order.id);
    const closed = made
      .filter(({ state }) => CLOSED_BY_AN_END.includes(state))
      .sort((left, right) => left.createdAt.getTime() - right.createdAt.getTime());
    for (const payment of closed) {
      if (payment.state === 'Settled') await this.move(ctx, String(order.id), payment, 'cancel');
    }
    const latest = closed.at(-1);
    const isExpected = made.some(({ state }) => state === 'Authorized');
    if (latest !== undefined && !isExpected) await this.cod.authorise(ctx, order, latest.amount);
  }

  private async move(ctx: RequestContext, orderId: string, { id }: Payment, how: 'settle' | 'cancel'): Promise<void> {
    const result = await (how === 'settle'
      ? this.payments.settlePayment(ctx, id)
      : this.payments.cancelPayment(ctx, id));
    if (isGraphQlErrorResult(result)) throw new Error(`Vendure refused to ${how} the payment of order ${orderId}`);
  }
}

import { Injectable } from '@nestjs/common';
import { isGraphQlErrorResult, type Order, PaymentService, type RequestContext } from '@vendure/core';
import { COD_PAYMENT_METHOD_CODE } from '../../domain/constants';
import { OrderBuildRefusedError } from '../../domain/errors';
import { markIntakeContext } from './intake-context';

/** Authorises a new cash payment on an order that is on its way again, in the caller's transaction. */
@Injectable()
export class CodPayments {
  constructor(private readonly payments: PaymentService) {}

  async authorise(ctx: RequestContext, order: Order, amount: number): Promise<void> {
    const ownContext = ctx.copy();
    markIntakeContext(ownContext);
    const payment = await this.payments.createPayment(ownContext, order, amount, COD_PAYMENT_METHOD_CODE, {});
    if (isGraphQlErrorResult(payment)) throw new OrderBuildRefusedError('authorise', payment.message);
  }
}

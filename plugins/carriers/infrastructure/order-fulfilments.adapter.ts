import { CodOrderAssignmentReader } from '@cod/plugin-order-intake';
import { ORDER_DISPATCH, type OpenedOrder, type OrderDispatchPort } from '@cod/plugin-order-ops';
import type { TenantScope } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import type { OrderFulfilments } from '../domain/ports/dispatch-job.port';
import type { UnitsAsSent } from '../domain/ports/doubt.port';

/** {@link OrderFulfilments} on order-ops' `ORDER_DISPATCH`, the only way through a fulfilment (D5111). */
@Injectable()
export class OrderOpsFulfilments implements OrderFulfilments, UnitsAsSent {
  readonly lock: OrderFulfilments['lock'];
  readonly open: OrderFulfilments['open'];
  readonly openAsSent: OrderFulfilments['openAsSent'];
  readonly ship: OrderFulfilments['ship'];
  readonly stillHeld: UnitsAsSent['stillHeld'];
  readonly leftByHand: UnitsAsSent['leftByHand'];

  constructor(
    @Inject(ORDER_DISPATCH) private readonly port: OrderDispatchPort,
    private readonly orders: CodOrderAssignmentReader,
  ) {
    this.lock = (scope, order) => port.lock(scope, order);
    this.open = (scope, order) => port.open(scope, order);
    this.openAsSent = (scope, order) => port.openAsSent(scope, order);
    this.ship = (scope, order) => port.ship(scope, order);
    this.stillHeld = (scope, order) => port.isAsSent(scope, order);
    this.leftByHand = (scope, order) => port.leftByHand(scope, order);
  }

  /** Not for an order cancelled on Vendure's own screens: that gave its units back, and this would do it twice. */
  async release(scope: TenantScope, order: OpenedOrder): Promise<void> {
    const facts = await this.orders.factsOf(scope, order.codOrderId, { lock: false });
    if (facts?.status === 'Confirmed') await this.port.release(scope, order);
  }
}

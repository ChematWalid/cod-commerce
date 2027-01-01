import type { TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { Order, TransactionalConnection } from '@vendure/core';
import type { CancelLocks } from '../../application/cancel-never-sent.service';
import type { ActionOrder } from '../../domain/ports/order-actions.port';
import { OrderStoreChannels } from '../order-store-channels';
import { OrderMoveUses } from './order-move-uses';
import { lockOrderRow } from './vendure-order-rows';

@Injectable()
export class OrderCancelLocks implements CancelLocks {
  constructor(
    private readonly stores: OrderStoreChannels,
    private readonly connection: TransactionalConnection,
    private readonly uses: OrderMoveUses,
  ) {}

  async orderRow(scope: TenantScope, { storeId, orderId }: ActionOrder): Promise<void> {
    await lockOrderRow(this.connection, await this.stores.onStore(scope, storeId), orderId);
  }

  async counters(scope: TenantScope, { storeId, orderId }: ActionOrder): Promise<void> {
    await this.uses.lockCounters(await this.stores.onStore(scope, storeId), new Order({ id: orderId }));
  }
}

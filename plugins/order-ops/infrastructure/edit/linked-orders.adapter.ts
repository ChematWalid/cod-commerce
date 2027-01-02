import { CodOrderReader, LinkedOrdersWriter } from '@cod/plugin-order-intake';
import { RequestTenantScope } from '@cod/plugin-tenancy';
import type { TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';
import type { LinkedOrder, LinkedOrders } from '../../application/edit/ports';
import { OrderNotFoundError } from '../../domain/errors';
import { OrderStoreChannels } from '../order-store-channels';
import { lockOrderRow } from '../vendure/vendure-order-rows';

@Injectable()
export class FoundParcelLinks implements LinkedOrders {
  constructor(
    private readonly reader: CodOrderReader,
    private readonly writer: LinkedOrdersWriter,
    private readonly stores: OrderStoreChannels,
    private readonly connection: TransactionalConnection,
  ) {}

  async lockAround(
    scope: TenantScope,
    order: LinkedOrder & { readonly foundParcelOfOrderId: string | null },
  ): Promise<readonly LinkedOrder[]> {
    const { foundParcelOfOrderId, storeId } = order;
    const first =
      foundParcelOfOrderId === null ? order : await this.reader.findById(scope, [storeId], foundParcelOfOrderId);
    if (first === null) throw new OrderNotFoundError();
    const onStore = await this.stores.onStore(scope, storeId);
    await lockOrderRow(this.connection, onStore, first.orderId);
    const made = await this.reader.madeForParcelsOf(scope, first.id);
    for (const { orderId } of made) await lockOrderRow(this.connection, onStore, orderId);
    return [first, ...made].filter(({ id }) => id !== order.id);
  }

  async followPhone(scope: TenantScope, from: LinkedOrder, to: LinkedOrder, phoneE164: string): Promise<void> {
    const onStore = new RequestTenantScope(await this.stores.onStore(scope, to.storeId), scope.businessId);
    await this.writer.followPhone(onStore, to.id, { fromOrderId: from.orderId, phoneE164 });
  }
}

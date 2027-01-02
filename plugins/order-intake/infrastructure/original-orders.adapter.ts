import { RequestTenantScope, type TenantRepository, TenantRepositoryFactory } from '@cod/plugin-tenancy';
import { Injectable } from '@nestjs/common';
import { OrderService } from '@vendure/core';
import { ORIGINAL_ORDER_STEP } from '../domain/constants';
import { OrderBuildRefusedError } from '../domain/errors';
import type { OriginalOrder } from '../domain/found-order';
import type { IntakeScope } from '../domain/intake';
import type { OperationContext } from '../domain/ports/operation-context.port';
import type { OriginalOrdersPort } from '../domain/ports/original-orders.port';
import { CodOrderEntity } from './cod-order.entity';
import { toRequestContext } from './request-context';

@Injectable()
export class OriginalOrders implements OriginalOrdersPort {
  private readonly orders: TenantRepository<CodOrderEntity>;

  constructor(
    repositories: TenantRepositoryFactory,
    private readonly vendureOrders: OrderService,
  ) {
    this.orders = repositories.for(CodOrderEntity);
  }

  async find(ctx: OperationContext, { businessId, storeId }: IntakeScope, codOrderId: string): Promise<OriginalOrder> {
    const requestContext = toRequestContext(ctx);
    const row = await this.orders.findOne(new RequestTenantScope(requestContext, businessId), {
      id: codOrderId,
      storeId,
    });
    const order =
      row === null ? undefined : await this.vendureOrders.findOne(requestContext, row.orderId, ['customer']);
    if (row === null || order?.customer === undefined) {
      throw new OrderBuildRefusedError(ORIGINAL_ORDER_STEP, 'the order of the parcel or its customer is gone');
    }
    const { id, customerName, phoneE164, address, buyerNote, assigneeId, channel, source } = row;
    const { overweightFeeShown, buyerOrdersBefore, wilayaCode, communeOns } = row;
    return {
      ...{ id, customerId: String(order.customer.id), customerName, phoneE164, address, buyerNote, assigneeId },
      ...{ channel, source, overweightFeeShown, buyerOrdersBefore, wilayaCode, communeOns },
    };
  }
}

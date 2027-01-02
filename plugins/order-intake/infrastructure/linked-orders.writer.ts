import { type RequestTenantScope, type TenantRepository, TenantRepositoryFactory } from '@cod/plugin-tenancy';
import { Injectable } from '@nestjs/common';
import { OrderService } from '@vendure/core';
import { searchTextOf } from '../domain/cod-order-record';
import { asOperationContext } from '../domain/ports/operation-context.port';
import { CodOrderEntity } from './cod-order.entity';
import { VendureOrderWriter } from './vendure-order-writer';

interface PhoneToFollow {
  /** The Vendure order whose customer the other one takes. */
  readonly fromOrderId: string;
  readonly phoneE164: string;
}

/** Gives an order the phone and customer of the order its parcel was first sent for, and never a name. */
@Injectable()
export class LinkedOrdersWriter {
  private readonly orders: TenantRepository<CodOrderEntity>;

  constructor(
    repositories: TenantRepositoryFactory,
    private readonly vendureOrders: OrderService,
    private readonly writer: VendureOrderWriter,
  ) {
    this.orders = repositories.for(CodOrderEntity);
  }

  /** `scope` is on the orders' store channel, both order rows locked by the caller. */
  async followPhone(
    scope: RequestTenantScope,
    codOrderId: string,
    { fromOrderId, phoneE164 }: PhoneToFollow,
  ): Promise<void> {
    const row = await this.orders.findOne(scope, { id: codOrderId });
    const from = await this.vendureOrders.findOne(scope.ctx, fromOrderId, ['customer']);
    if (row === null || from?.customer === undefined) throw new Error(`Order ${codOrderId} has no phone to follow`);
    await this.vendureOrders.updateOrderCustomer(scope.ctx, { orderId: row.orderId, customerId: from.customer.id });
    const productNames = await this.writer.productNamesOf(asOperationContext(scope.ctx), row.orderId);
    const { orderNumber, customerName } = row;
    const searchText = searchTextOf({ orderNumber, customerName, phoneE164, productNames });
    await this.orders.update(scope, { id: codOrderId }, { phoneE164, searchText });
  }
}

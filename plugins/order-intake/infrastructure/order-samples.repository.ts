import { RequestTenantScope, type TenantRepository, TenantRepositoryFactory } from '@cod/plugin-tenancy';
import type { Attribution, StoreId, TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { MoreThanOrEqual } from 'typeorm';
import type { OperationContext } from '../domain/ports/operation-context.port';
import { BUYER_PLACED } from './buyer-placed';
import { CodOrderEntity } from './cod-order.entity';
import { toRequestContext } from './request-context';

/** One past order as a rule backtest weighs it: what the buyer gave and how the order ended, nothing else. */
export interface OrderSample {
  readonly customerName: string;
  readonly address: string | null;
  readonly phoneE164: string;
  readonly wilayaCode: string;
  readonly itemCount: number;
  /** `stopdesk` or `home`. */
  readonly deliveryType: string;
  readonly attribution: Attribution | null;
  readonly formMs: number | null;
  readonly status: string;
  readonly lostAt: Date | null;
}

/** Which of a store's orders to read: the newest `limit` created at or after `since`. */
export interface OrderSampleQuery {
  readonly since: Date;
  readonly limit: number;
}

/**
 * A store's recent orders as plain samples (D4606), for the spam rule backtest: spam never reads `cod_order`. The read
 * goes through `TenantRepository`, so another business's orders never appear, and names the store, so another store's
 * never do.
 */
@Injectable()
export class OrderSamples {
  private readonly orders: TenantRepository<CodOrderEntity>;

  constructor(repositories: TenantRepositoryFactory) {
    this.orders = repositories.for(CodOrderEntity);
  }

  /** The store's newest orders within `query`, newest first. */
  recent(ctx: OperationContext, scope: TenantScope, storeId: StoreId, query: OrderSampleQuery): Promise<OrderSample[]> {
    return this.orders.find(new RequestTenantScope(toRequestContext(ctx), scope.businessId), {
      select: {
        customerName: true,
        address: true,
        phoneE164: true,
        wilayaCode: true,
        itemCount: true,
        deliveryType: true,
        attribution: true,
        formMs: true,
        status: true,
        lostAt: true,
      },
      where: { ...BUYER_PLACED, storeId, createdAt: MoreThanOrEqual(query.since) },
      order: { createdAt: 'DESC' },
      take: query.limit,
    });
  }
}

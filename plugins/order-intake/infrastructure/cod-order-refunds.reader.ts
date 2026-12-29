import { type TenantRepository, TenantRepositoryFactory } from '@cod/plugin-tenancy';
import type { TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { In } from 'typeorm';
import { CodOrderEntity } from './cod-order.entity';

type RefundColumns =
  | 'id'
  | 'status'
  | 'statusSince'
  | 'total'
  | 'acceptedTotal'
  | 'returnedCash'
  | 'exchangeCredit'
  | 'dispatchedAt'
  | 'deliveredAt'
  | 'returnedAt'
  | 'lostAt';

export interface RefundOrder extends Readonly<Pick<CodOrderEntity, RefundColumns>> {
  readonly storeId: string;
}

const orderOf = (row: CodOrderEntity): RefundOrder => ({
  ...{ id: row.id, storeId: String(row.storeId), status: row.status, statusSince: row.statusSince },
  ...{ total: row.total, acceptedTotal: row.acceptedTotal, returnedCash: row.returnedCash },
  ...{ exchangeCredit: row.exchangeCredit, dispatchedAt: row.dispatchedAt },
  ...{ deliveredAt: row.deliveredAt, returnedAt: row.returnedAt, lostAt: row.lostAt },
});

/** What finance reads of the orders whose buyers may be owed a refund; it locks nothing and checks no permission. */
@Injectable()
export class CodOrderRefundsReader {
  private readonly orders: TenantRepository<CodOrderEntity>;

  constructor(repositories: TenantRepositoryFactory) {
    this.orders = repositories.for(CodOrderEntity);
  }

  /** The order with every order it exchanges or that exchanges it, however far; none when the business has no such order. */
  async familyOf(scope: TenantScope, codOrderId: string): Promise<readonly RefundOrder[]> {
    const first = await this.firstOf(scope, codOrderId);
    const family: CodOrderEntity[] = [];
    let generation = first === null ? [] : [first];
    while (generation.length > 0) {
      family.push(...generation);
      generation = await this.orders.find(scope, {
        where: { exchangeOfOrderId: In(generation.map(({ id }) => id)) },
        order: { id: 'ASC' },
      });
    }
    return family.map(orderOf);
  }

  async numbersOf(scope: TenantScope, codOrderIds: readonly string[]): Promise<ReadonlyMap<string, string | null>> {
    const rows = await this.orders.find(scope, {
      select: { id: true, orderNumber: true },
      where: { id: In([...codOrderIds]) },
    });
    return new Map(rows.map(({ id, orderNumber }) => [id, orderNumber]));
  }

  private async firstOf(scope: TenantScope, codOrderId: string): Promise<CodOrderEntity | null> {
    let order = await this.orders.findOne(scope, { id: codOrderId });
    while (order !== null && order.exchangeOfOrderId !== null) {
      order = await this.orders.findOne(scope, { id: order.exchangeOfOrderId });
    }
    return order;
  }
}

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

  /** For each order, itself with every order it exchanges or that exchanges it, however far; none for an order the business doesn't have. */
  async familiesOf(
    scope: TenantScope,
    codOrderIds: readonly string[],
  ): Promise<ReadonlyMap<string, readonly RefundOrder[]>> {
    const familyOf = new Map<string, RefundOrder[]>();
    let generation = await this.firstsOf(scope, codOrderIds);
    while (generation.length > 0) {
      for (const row of generation) {
        const family = familyOf.get(row.exchangeOfOrderId ?? row.id) ?? [];
        family.push(orderOf(row));
        familyOf.set(row.id, family);
      }
      generation = await this.orders.find(scope, {
        where: { exchangeOfOrderId: In(generation.map(({ id }) => id)) },
        order: { id: 'ASC' },
      });
    }
    return familyOf;
  }

  async numbersOf(scope: TenantScope, codOrderIds: readonly string[]): Promise<ReadonlyMap<string, string | null>> {
    const rows = await this.orders.find(scope, {
      select: { id: true, orderNumber: true },
      where: { id: In([...codOrderIds]) },
    });
    return new Map(rows.map(({ id, orderNumber }) => [id, orderNumber]));
  }

  private async firstsOf(scope: TenantScope, codOrderIds: readonly string[]): Promise<readonly CodOrderEntity[]> {
    const firsts = new Map<string, CodOrderEntity>();
    let earlierIds = codOrderIds;
    while (earlierIds.length > 0) {
      const orders = await this.orders.find(scope, { where: { id: In([...earlierIds]) } });
      for (const order of orders) if (order.exchangeOfOrderId === null) firsts.set(order.id, order);
      earlierIds = orders.flatMap(({ exchangeOfOrderId }) => exchangeOfOrderId ?? []);
    }
    return [...firsts.values()];
  }
}

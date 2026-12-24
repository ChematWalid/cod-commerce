import { type TenantRepository, TenantRepositoryFactory, tenantQuery } from '@cod/plugin-tenancy';
import type { TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { In } from 'typeorm';
import type { CodOrderListScope } from '../domain/cod-order-list';
import { type CodOrderDispatchItem, CodOrderDispatchReader, namedLineOf } from './cod-order-dispatch.reader';
import { CodOrderItemEntity } from './cod-order-item.entity';
import { LIST_ALIAS } from './cod-order-list.filters';
import { inScope } from './cod-order-list.repository';
import { CodOrderEntity } from './cod-order.entity';

/** One line of an order whose goods may come back. `id` is the line's own: a variant may be on several. */
export interface ReturnableOrderItem
  extends CodOrderDispatchItem, Pick<CodOrderItemEntity, 'id' | 'unitPrice' | 'totalPrice' | 'kind'> {}

/** What a return or an exchange needs to know of an order. `id` is the public id, `orderId` Vendure's. */
export interface ReturnableOrder extends Readonly<
  Pick<
    CodOrderEntity,
    | 'id'
    | 'orderId'
    | 'assigneeId'
    | 'orderNumber'
    | 'status'
    | 'total'
    | 'discountTotal'
    | 'dispatchedAt'
    | 'deliveredAt'
    | 'returnedAt'
    | 'exchangeOfOrderId'
    | 'exchangeSiblingOrderId'
    | 'exchangeCredit'
  >
> {
  readonly storeId: string;
  readonly items: readonly ReturnableOrderItem[];
}

const orderOf = (row: CodOrderEntity, items: readonly ReturnableOrderItem[]): ReturnableOrder => ({
  id: row.id,
  orderId: row.orderId,
  storeId: String(row.storeId),
  assigneeId: row.assigneeId,
  orderNumber: row.orderNumber,
  status: row.status,
  total: row.total,
  discountTotal: row.discountTotal,
  dispatchedAt: row.dispatchedAt,
  deliveredAt: row.deliveredAt,
  returnedAt: row.returnedAt,
  exchangeOfOrderId: row.exchangeOfOrderId,
  exchangeSiblingOrderId: row.exchangeSiblingOrderId,
  exchangeCredit: row.exchangeCredit,
  items,
});

/** Reads an order for the returns plugin (P5.S3). */
@Injectable()
export class CodOrderReturnsReader {
  private readonly orders: TenantRepository<CodOrderEntity>;
  private readonly items: TenantRepository<CodOrderItemEntity>;

  constructor(
    repositories: TenantRepositoryFactory,
    private readonly dispatch: CodOrderDispatchReader,
  ) {
    this.orders = repositories.for(CodOrderEntity);
    this.items = repositories.for(CodOrderItemEntity);
  }

  /**
   * The business's order `id` with its lines in placement order; null when it is unknown or not in one of `storeIds`
   * (the caller's reachable stores). With `lock` it stays locked for the rest of the caller's transaction, which it needs.
   */
  async find(
    scope: TenantScope,
    storeIds: readonly string[],
    id: string,
    { lock = false }: { readonly lock?: boolean } = {},
  ): Promise<ReturnableOrder | null> {
    if (storeIds.length === 0) return null;
    const [row] = await this.orders.find(scope, {
      where: { id, storeId: In([...storeIds]) },
      ...(lock ? { lock: { mode: 'pessimistic_write' } } : {}),
    });
    if (row === undefined) return null;
    const lines = await this.items.find(scope, { where: { codOrderId: id }, order: { id: 'ASC' } });
    const variants = await this.dispatch.variantsOf(scope, lines);
    const items = lines.map((line) => ({
      ...namedLineOf(line, variants.get(`${String(line.storeId)}:${line.variantId}`)),
      id: line.id,
      unitPrice: line.unitPrice,
      totalPrice: line.totalPrice,
      kind: line.kind,
    }));
    return orderOf(row, items);
  }

  /** The ids of the orders with one of `numbers` as tracking or order number; only those of `reach` when given. */
  async idsByNumber(scope: TenantScope, numbers: readonly string[], reach?: CodOrderListScope): Promise<string[]> {
    const o = LIST_ALIAS;
    const select = tenantQuery(scope, this.orders, o)
      .select(`${o}.id`, 'id')
      .andWhere(`(${o}.trackingNumber IN (:...numbers) OR ${o}.orderNumber IN (:...numbers))`, {
        numbers: [...numbers],
      });
    if (reach !== undefined) select.andWhere(inScope(reach));
    const rows = await select.getRawMany<{ id: string }>();
    return rows.map(({ id }) => String(id));
  }
}

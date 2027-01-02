import { type TenantRepository, TenantRepositoryFactory, tenantQuery } from '@cod/plugin-tenancy';
import { linesAndPackedGoodsOf, type SoldPack, type TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { In } from 'typeorm';
import type { CodOrderListScope } from '../domain/cod-order-list';
import { contentsOf } from '../domain/order-goods';
import { type OrderUnit, orderUnitsOf } from '../domain/order-units';
import {
  CodOrderDispatchReader,
  goodsValueOf,
  namedGoodsOf,
  type StoredGoods,
  type VariantFacts,
} from './cod-order-dispatch.reader';
import type { CodOrderItemComponentEntity } from './cod-order-item-component.entity';
import { CodOrderItemComponentRepository } from './cod-order-item-component.repository';
import { CodOrderItemEntity } from './cod-order-item.entity';
import { LIST_ALIAS } from './cod-order-list.filters';
import { inScope } from './cod-order-list.repository';
import { CodOrderEntity } from './cod-order.entity';

export interface ReturnableOrderItem extends OrderUnit {
  readonly label: string | null;
  readonly pack: SoldPack | null;
}

/** What a return or an exchange needs to know of an order. `id` is the public id, `orderId` Vendure's. */
export interface ReturnableOrder extends Readonly<
  Pick<
    CodOrderEntity,
    | 'id'
    | 'orderId'
    | 'createdAt'
    | 'assigneeId'
    | 'status'
    | 'total'
    | 'acceptedTotal'
    | 'returnedCash'
    | 'acceptanceId'
    | 'acceptanceVersion'
    | 'payoutState'
    | 'exchangeCredit'
    | 'dispatchedAt'
    | 'deliveredAt'
    | 'returnedAt'
    | 'lostAt'
    | 'endId'
    | 'exchangeOfOrderId'
  >
> {
  readonly storeId: string;
  readonly shippingPrice: number;
  readonly items: readonly ReturnableOrderItem[];
}

const orderOf = (
  row: CodOrderEntity,
  shippingPrice: number,
  items: readonly ReturnableOrderItem[],
): ReturnableOrder => ({
  id: row.id,
  orderId: row.orderId,
  createdAt: row.createdAt,
  storeId: String(row.storeId),
  assigneeId: row.assigneeId,
  status: row.status,
  total: row.total,
  acceptedTotal: row.acceptedTotal,
  returnedCash: row.returnedCash,
  acceptanceId: row.acceptanceId,
  acceptanceVersion: row.acceptanceVersion,
  payoutState: row.payoutState,
  exchangeCredit: row.exchangeCredit,
  shippingPrice,
  dispatchedAt: row.dispatchedAt,
  deliveredAt: row.deliveredAt,
  returnedAt: row.returnedAt,
  lostAt: row.lostAt,
  endId: row.endId,
  exchangeOfOrderId: row.exchangeOfOrderId,
  items,
});

type StoredLine = CodOrderItemEntity & { readonly components: readonly CodOrderItemComponentEntity[] };

const savedNamesOf = (line: StoredLine): ReadonlyMap<string, string | null> =>
  new Map([line, ...line.components].map(({ variantId, variantName }) => [variantId, variantName]));

const soldPackOf = (line: StoredLine, variants: ReadonlyMap<string, VariantFacts>): SoldPack | null => {
  const contents = contentsOf(line);
  if (contents === null) return null;
  const { storeId, quantity } = line;
  const { variantId, label } = namedGoodsOf(line, variants);
  const saved = savedNamesOf(line);
  return {
    ...{ variantId, label, packs: quantity },
    contents: contents.map((packed) => ({
      ...packed,
      label: namedGoodsOf(
        { ...packed, storeId, productId: null, variantName: saved.get(packed.variantId) ?? null },
        variants,
      ).label,
    })),
  };
};

const returnableItemsOf = (
  lines: readonly StoredLine[],
  variants: ReadonlyMap<string, VariantFacts>,
): readonly ReturnableOrderItem[] =>
  lines.flatMap((line) => {
    const { storeId } = line;
    const pack = soldPackOf(line, variants);
    const saved = savedNamesOf(line);
    return orderUnitsOf([line]).map((unit) => ({
      ...unit,
      ...namedGoodsOf({ ...unit, storeId, variantName: saved.get(unit.variantId) ?? null }, variants),
      pack: unit.componentId === null ? null : pack,
    }));
  });

/** Reads an order for the returns plugin (P5.S3). */
@Injectable()
export class CodOrderReturnsReader {
  private readonly orders: TenantRepository<CodOrderEntity>;
  private readonly items: TenantRepository<CodOrderItemEntity>;

  constructor(
    repositories: TenantRepositoryFactory,
    private readonly dispatch: CodOrderDispatchReader,
    private readonly components: CodOrderItemComponentRepository,
  ) {
    this.orders = repositories.for(CodOrderEntity);
    this.items = repositories.for(CodOrderItemEntity);
  }

  /**
   * The business's order `id` with its lines in placement order; null when it is unknown or not in one of `storeIds`
   * (the caller's reachable stores). With `lock` it stays locked for the rest of the caller's transaction, which it needs.
   * Pass `names` only to show them: it loads every line's variant, else only those of lines with no product id, and the
   * `label` of another line from before names were kept is null.
   */
  async find(
    scope: TenantScope,
    storeIds: readonly string[],
    id: string,
    { lock = false, names = false }: { readonly lock?: boolean; readonly names?: boolean } = {},
  ): Promise<ReturnableOrder | null> {
    if (storeIds.length === 0) return null;
    const [row] = await this.orders.find(scope, {
      where: { id, storeId: In([...storeIds]) },
      ...(lock ? { lock: { mode: 'pessimistic_write' } } : {}),
    });
    if (row === undefined) return null;
    const stored = await this.items.find(scope, { where: { codOrderId: id }, order: { id: 'ASC' } });
    const lines = await this.components.withComponents(scope, stored);
    const looked = names
      ? linesAndPackedGoodsOf<StoredGoods>(lines)
      : lines.filter(({ productId }) => productId === null);
    const variants = await this.dispatch.variantsOf(scope, looked);
    return orderOf(row, row.total - goodsValueOf(row, lines), returnableItemsOf(lines, variants));
  }

  /** Whether the business's order `id` of `storeId` exchanges another one, read without its lines. */
  async isExchange(scope: TenantScope, storeId: string, id: string): Promise<boolean> {
    const row = await this.orders.findOne(scope, { id, storeId });
    return row !== null && row.exchangeOfOrderId !== null;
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
    return rows.map(({ id }) => id);
  }
}

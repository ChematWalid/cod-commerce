import { type TenantRepository, TenantRepositoryFactory, tenantQuery } from '@cod/plugin-tenancy';
import {
  collectedCashOf,
  collectedCashSql,
  CUSTOMER_STATUS_GROUPS,
  type CodOrderState,
  type TenantScope,
} from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { In } from 'typeorm';
import { type OutcomeMarks, outcomeMarksOf } from '../domain/order-outcome';
import { BUYER_PLACED, buyerPlacedSql, MADE_FOR_PARCEL } from './buyer-placed';
import { CodOrderEntity } from './cod-order.entity';

/** A buyer's orders summed business-wide (D4701), grouped as `CUSTOMER_STATUS_GROUPS` says; the latest order's contact. */
export interface BuyerStats {
  readonly ordersCount: number;
  readonly inProgressCount: number;
  readonly deliveredCount: number;
  readonly returnedCount: number;
  readonly canceledCount: number;
  /** The cash really collected on the buyer's orders, whole DZD (D6301). */
  readonly spent: number;
  readonly firstOrderAt: Date;
  readonly lastOrderAt: Date;
  /** When the latest returned order became returned; null without one. */
  readonly lastReturnedAt: Date | null;
  /** The stores the buyer ordered in, ascending. */
  readonly storeIds: readonly string[];
  readonly name: string;
  readonly wilayaCode: string;
  readonly communeOns: number;
}

/** One order of a buyer as the customer page lists it. */
export interface BuyerOrderView extends OutcomeMarks {
  readonly id: string;
  readonly storeId: string;
  readonly orderNumber: string | null;
  readonly status: CodOrderState;
  readonly createdAt: Date;
  readonly itemCount: number;
  readonly total: number;
}

/** Which of a buyer's orders to page: newest first, optionally only `states`. */
export interface BuyerOrderQuery {
  readonly offset: number;
  readonly limit: number;
  readonly states?: readonly CodOrderState[];
}

export interface PaidFoundParcel extends Pick<BuyerOrderView, 'id' | 'storeId' | 'orderNumber'> {
  readonly collected: number;
}

/** One page of a buyer's orders and how many match. */
export interface BuyerOrderPage {
  readonly items: readonly BuyerOrderView[];
  readonly total: number;
}

/** An address a buyer used and on how many orders. */
export interface BuyerAddress {
  readonly wilayaCode: string;
  readonly communeOns: number;
  /** `home` or `stopdesk`. */
  readonly deliveryType: string;
  readonly count: number;
}

/** A buyer's contact on their latest order in the stores asked. */
export interface BuyerContact {
  readonly phoneE164: string;
  readonly name: string;
  readonly wilayaCode: string;
  readonly communeOns: number;
}

interface StatsRow {
  readonly ordersCount: number;
  readonly inProgressCount: number;
  readonly deliveredCount: number;
  readonly returnedCount: number;
  readonly canceledCount: number;
  readonly spent: string;
  readonly firstOrderAt: Date;
  readonly lastOrderAt: Date;
  readonly lastReturnedAt: Date | null;
  readonly storeIds: string[];
}

const GROUP_PARAMETERS = {
  inProgress: [...CUSTOMER_STATUS_GROUPS.inProgress],
  delivered: [...CUSTOMER_STATUS_GROUPS.delivered],
  returned: [...CUSTOMER_STATUS_GROUPS.returned],
  cancelled: [...CUSTOMER_STATUS_GROUPS.cancelled],
};

const PLACED = buyerPlacedSql('o');
const PLACED_ONLY = `FILTER (WHERE ${PLACED})`;

const countIn = (group: keyof typeof GROUP_PARAMETERS): string =>
  `COUNT(*) FILTER (WHERE ${PLACED} AND o.status IN (:...${group}))::int`;

const BROUGHT_BACK_SQL = `${PLACED} AND o.status IN (:...returned) AND o."lostAt" IS NULL`;

const orderViewOf = (row: CodOrderEntity): BuyerOrderView => ({
  id: row.id,
  storeId: String(row.storeId),
  orderNumber: row.orderNumber,
  status: row.status,
  createdAt: row.createdAt,
  itemCount: row.itemCount,
  total: row.total,
  ...outcomeMarksOf(row),
});

/**
 * A buyer's orders for the customers plugin (D4701): customers never reads `cod_order`. Every read goes through
 * `TenantRepository`, so another business's orders never appear; the page reads name the stores the caller reaches.
 */
@Injectable()
export class BuyerOrders {
  private readonly orders: TenantRepository<CodOrderEntity>;

  constructor(repositories: TenantRepositoryFactory) {
    this.orders = repositories.for(CodOrderEntity);
  }

  /** The buyer's counters across every store of the business; null when the phone has no order. */
  async statsOf(scope: TenantScope, phoneE164: string): Promise<BuyerStats | null> {
    const row = await tenantQuery(scope, this.orders, 'o')
      .select(`COUNT(*) ${PLACED_ONLY}::int`, 'ordersCount')
      .addSelect(countIn('inProgress'), 'inProgressCount')
      .addSelect(countIn('delivered'), 'deliveredCount')
      .addSelect(`COUNT(*) FILTER (WHERE ${BROUGHT_BACK_SQL})::int`, 'returnedCount')
      .addSelect(countIn('cancelled'), 'canceledCount')
      .addSelect(`SUM(${collectedCashSql('o')})::bigint`, 'spent')
      .addSelect(`MIN(o.createdAt) ${PLACED_ONLY}`, 'firstOrderAt')
      .addSelect(`MAX(o.createdAt) ${PLACED_ONLY}`, 'lastOrderAt')
      .addSelect(`MAX(o.statusSince) FILTER (WHERE ${BROUGHT_BACK_SQL})`, 'lastReturnedAt')
      .addSelect(`array_agg(DISTINCT o.storeId ORDER BY o.storeId) ${PLACED_ONLY}`, 'storeIds')
      .andWhere('o.phoneE164 = :phoneE164', { phoneE164 })
      .setParameters(GROUP_PARAMETERS)
      .getRawOne<StatsRow>();
    if (row === undefined || row.ordersCount === 0) return null;
    const [latest] = await this.orders.find(scope, {
      select: { customerName: true, wilayaCode: true, communeOns: true },
      where: { ...BUYER_PLACED, phoneE164 },
      order: { createdAt: 'DESC', id: 'DESC' },
      take: 1,
    });
    if (latest === undefined) return null;
    const { customerName: name, wilayaCode, communeOns } = latest;
    return { ...row, spent: Number(row.spent), storeIds: row.storeIds.map(String), name, wilayaCode, communeOns };
  }

  /** A page of the buyer's orders in `storeIds`, newest first. */
  async ordersOf(
    scope: TenantScope,
    storeIds: readonly string[],
    phoneE164: string,
    query: BuyerOrderQuery,
  ): Promise<BuyerOrderPage> {
    if (storeIds.length === 0) return { items: [], total: 0 };
    const where = {
      ...BUYER_PLACED,
      phoneE164,
      storeId: In([...storeIds]),
      ...(query.states === undefined ? {} : { status: In([...query.states]) }),
    };
    const [rows, total] = await Promise.all([
      this.orders.find(scope, {
        select: {
          id: true,
          storeId: true,
          orderNumber: true,
          status: true,
          createdAt: true,
          itemCount: true,
          total: true,
          exchangeCredit: true,
          acceptedTotal: true,
          returnedCash: true,
          deliveredAt: true,
          returnedAt: true,
          lostAt: true,
        },
        where,
        order: { createdAt: 'DESC', id: 'DESC' },
        skip: query.offset,
        take: query.limit,
      }),
      this.orders.count(scope, where),
    ]);
    return { items: rows.map(orderViewOf), total };
  }

  /** The buyer's orders in `states` that were made for parcels found at a carrier, oldest first. */
  async madeForParcelsOf(
    scope: TenantScope,
    storeIds: readonly string[],
    phoneE164: string,
    states: readonly CodOrderState[],
  ): Promise<Pick<BuyerOrderView, 'storeId' | 'orderNumber'>[]> {
    const rows = await this.orders.find(scope, {
      select: { id: true, storeId: true, orderNumber: true },
      where: { ...MADE_FOR_PARCEL, phoneE164, storeId: In([...storeIds]), status: In([...states]) },
      order: { id: 'ASC' },
    });
    return rows.map(({ storeId, orderNumber }) => ({ storeId: String(storeId), orderNumber }));
  }

  /** The buyer's orders made for found parcels that brought in cash, across every store of the business, oldest first. */
  async paidForParcelsOf(scope: TenantScope, phoneE164: string): Promise<PaidFoundParcel[]> {
    const rows = await this.orders.find(scope, { where: { ...MADE_FOR_PARCEL, phoneE164 }, order: { id: 'ASC' } });
    return rows
      .map((row) => ({
        ...{ id: row.id, storeId: String(row.storeId), orderNumber: row.orderNumber },
        collected: collectedCashOf(row),
      }))
      .filter(({ collected }) => collected > 0);
  }

  /**
   * The contact of each of `phones`' latest order in `storeIds` (newest first, then highest id), one per phone; a
   * phone without an order there is left out. The customer list shows a store-limited viewer this, never the
   * business-wide latest contact (D4722).
   */
  async contactsOf(
    scope: TenantScope,
    storeIds: readonly string[],
    phones: readonly string[],
  ): Promise<BuyerContact[]> {
    if (storeIds.length === 0 || phones.length === 0) return [];
    return tenantQuery(scope, this.orders, 'o')
      .distinctOn(['o.phoneE164'])
      .select('o.phoneE164', 'phoneE164')
      .addSelect('o.customerName', 'name')
      .addSelect('o.wilayaCode', 'wilayaCode')
      .addSelect('o.communeOns', 'communeOns')
      .andWhere('o.phoneE164 IN (:...phones)', { phones: [...phones] })
      .andWhere(PLACED)
      .andWhere('o.storeId IN (:...storeIds)', { storeIds: [...storeIds] })
      .orderBy('o.phoneE164')
      .addOrderBy('o.createdAt', 'DESC')
      .addOrderBy('o.id', 'DESC')
      .getRawMany<BuyerContact>();
  }

  /** The addresses the buyer used in `storeIds`, most used first. */
  async addressesOf(scope: TenantScope, storeIds: readonly string[], phoneE164: string): Promise<BuyerAddress[]> {
    if (storeIds.length === 0) return [];
    return tenantQuery(scope, this.orders, 'o')
      .select('o.wilayaCode', 'wilayaCode')
      .addSelect('o.communeOns', 'communeOns')
      .addSelect('o.deliveryType', 'deliveryType')
      .addSelect('COUNT(*)::int', 'count')
      .andWhere('o.phoneE164 = :phoneE164', { phoneE164 })
      .andWhere('o.storeId IN (:...storeIds)', { storeIds: [...storeIds] })
      .andWhere(PLACED)
      .groupBy('o.wilayaCode')
      .addGroupBy('o.communeOns')
      .addGroupBy('o.deliveryType')
      .orderBy('COUNT(*)', 'DESC')
      .addOrderBy('o.wilayaCode')
      .addOrderBy('o.communeOns')
      .addOrderBy('o.deliveryType')
      .getRawMany<BuyerAddress>();
  }

  /** The phone of the business's order `codOrderId`; null for another business's or an unknown id. */
  async phoneOf(scope: TenantScope, codOrderId: string): Promise<string | null> {
    const [row] = await this.orders.find(scope, { select: { phoneE164: true }, where: { id: codOrderId }, take: 1 });
    return row?.phoneE164 ?? null;
  }

  /** Up to `limit` of the business's buyer phones after `after`, ascending: the rebuild walks them page by page. */
  async phonesAfter(scope: TenantScope, after: string | null, limit: number): Promise<string[]> {
    const query = tenantQuery(scope, this.orders, 'o').select('DISTINCT o.phoneE164', 'phone');
    if (after !== null) query.andWhere('o.phoneE164 > :after', { after });
    const rows = await query.orderBy('o.phoneE164').limit(limit).getRawMany<{ phone: string }>();
    return rows.map((row) => row.phone);
  }
}

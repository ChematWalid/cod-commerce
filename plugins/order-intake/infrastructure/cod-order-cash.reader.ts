import { type TenantRepository, TenantRepositoryFactory, tenantQuery } from '@cod/plugin-tenancy';
import { goodsPlaceSql, type TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { type HeldOrder, heldFingerprintSql } from '../domain/held-cash';
import { CodOrderEntity } from './cod-order.entity';
import {
  HELD_AMOUNT_SQL,
  HELD_DISPUTED_SQL,
  HELD_ENDED_AT_SQL,
  heldOfCarrier,
  heldQuery,
  withHeldColumns,
} from './held-orders.sql';

export interface HeldCashTotals {
  readonly amount: number;
  readonly orderCount: number;
  /** Of every held order whatever the day, with its cash, its end's time and whether its carrier contradicts it. */
  readonly fingerprint: string;
}

export interface CarrierHeldCash extends HeldCashTotals {
  readonly carrierAccountId: string;
  readonly oldestAt: Date;
  readonly disputed: { readonly amount: number; readonly orderCount: number };
}

interface DisputedOrders {
  /** The orders a carrier contradicts; one accepted in part is due all the same (D6311). */
  readonly disputedIds: readonly string[];
}

export interface HeldTotalsWindow extends DisputedOrders {
  readonly endedBefore?: Date;
  /** Leaves every other order out, of the fingerprint too. */
  readonly amongIds?: readonly string[];
}

export interface HeldOrdersWindow extends DisputedOrders {
  readonly endedBefore?: Date;
  readonly afterId?: string;
  readonly limit: number;
}

export interface HeldOrderPage {
  readonly orders: readonly (HeldOrder & { readonly isDisputed: boolean })[];
  readonly nextAfterId: string | null;
}

export type HeldOrderWithoutEnd = Pick<HeldOrder, 'id' | 'orderNumber' | 'endedAt'>;

export interface RoadCash {
  readonly amount: number;
  readonly orderCount: number;
}

interface SummedRow {
  readonly amount: string;
  readonly orderCount: string;
  readonly fingerprint: string;
}

interface CarrierRow extends SummedRow, Pick<CarrierHeldCash, 'carrierAccountId' | 'oldestAt'> {
  readonly disputedAmount: string;
  readonly disputedCount: string;
}

const NO_DAY = 'infinity';
const BEFORE_DAY_SQL = `${HELD_ENDED_AT_SQL} < CAST(:endedBefore AS timestamptz)`;
const FINGERPRINT_SQL = heldFingerprintSql({
  ...{ id: 'held.id', amount: HELD_AMOUNT_SQL, endedAt: HELD_ENDED_AT_SQL, isDisputed: HELD_DISPUTED_SQL },
});
const ON_THE_ROAD_SQL = `road."dispatchedAt" IS NOT NULL AND road."status" <> 'Cancelled' AND ${goodsPlaceSql('road')} = 'away'`;
const TO_COLLECT_SQL = `GREATEST(road."total" - COALESCE(road."exchangeCredit", 0), 0)`;

const summedOf = ({ amount, orderCount }: Pick<SummedRow, 'amount' | 'orderCount'>) => ({
  ...{ amount: Number(amount), orderCount: Number(orderCount) },
});

function onlyRow<T>(row: T | undefined): T {
  if (row === undefined) throw new Error('A sum answers one row');
  return row;
}

/** The cash the carriers hold for a business (D6300), read from its orders; it locks nothing and checks no permission. */
@Injectable()
export class CodOrderCashReader {
  private readonly orders: TenantRepository<CodOrderEntity>;

  constructor(repositories: TenantRepositoryFactory) {
    this.orders = repositories.for(CodOrderEntity);
  }

  async heldByCarrier(scope: TenantScope, disputedIds: readonly string[]): Promise<readonly CarrierHeldCash[]> {
    const rows = await heldQuery(scope, this.orders)
      .select('held."carrierAccountId"', 'carrierAccountId')
      .addSelect(`SUM(${HELD_AMOUNT_SQL})`, 'amount')
      .addSelect('COUNT(*)', 'orderCount')
      .addSelect(`COALESCE(SUM(${HELD_AMOUNT_SQL}) FILTER (WHERE ${HELD_DISPUTED_SQL}), 0)`, 'disputedAmount')
      .addSelect(`COUNT(*) FILTER (WHERE ${HELD_DISPUTED_SQL})`, 'disputedCount')
      .addSelect(`MIN(${HELD_ENDED_AT_SQL})`, 'oldestAt')
      .addSelect(FINGERPRINT_SQL, 'fingerprint')
      .setParameter('disputedIds', disputedIds)
      .groupBy('held."carrierAccountId"')
      .getRawMany<CarrierRow>();
    return rows.map(({ disputedAmount, disputedCount, ...row }) => ({
      ...{ ...row, ...summedOf(row) },
      disputed: summedOf({ amount: disputedAmount, orderCount: disputedCount }),
    }));
  }

  async heldBy(
    scope: TenantScope,
    carrierAccountId: string,
    { disputedIds, endedBefore, amongIds }: HeldTotalsWindow,
  ): Promise<HeldCashTotals> {
    const held = heldOfCarrier(scope, this.orders, carrierAccountId);
    if (amongIds !== undefined) held.andWhere('held.id = ANY(:amongIds)', { amongIds });
    const row = onlyRow(
      await held
        .select(`COALESCE(SUM(${HELD_AMOUNT_SQL}) FILTER (WHERE ${BEFORE_DAY_SQL}), 0)`, 'amount')
        .addSelect(`COUNT(*) FILTER (WHERE ${BEFORE_DAY_SQL})`, 'orderCount')
        .addSelect(FINGERPRINT_SQL, 'fingerprint')
        .setParameters({ endedBefore: endedBefore ?? NO_DAY, disputedIds })
        .getRawOne<SummedRow>(),
    );
    return { ...summedOf(row), fingerprint: row.fingerprint };
  }

  async allHeld(scope: TenantScope, carrierAccountId: string): Promise<readonly HeldOrder[]> {
    return withHeldColumns(heldOfCarrier(scope, this.orders, carrierAccountId)).getRawMany<HeldOrder>();
  }

  async heldOrders(
    scope: TenantScope,
    carrierAccountId: string,
    { disputedIds, endedBefore, afterId, limit }: HeldOrdersWindow,
  ): Promise<HeldOrderPage> {
    const held = heldOfCarrier(scope, this.orders, carrierAccountId).limit(limit + 1);
    if (endedBefore !== undefined) held.andWhere(BEFORE_DAY_SQL, { endedBefore });
    if (afterId !== undefined) held.andWhere('held.id > :afterId', { afterId });
    const found = await withHeldColumns(held)
      .addSelect(HELD_DISPUTED_SQL, 'isDisputed')
      .setParameter('disputedIds', disputedIds)
      .getRawMany<HeldOrderPage['orders'][number]>();
    const orders = found.slice(0, limit);
    return { orders, nextAfterId: found.length > limit ? (orders.at(-1)?.id ?? null) : null };
  }

  async heldWithoutEnd(scope: TenantScope, carrierAccountId: string): Promise<readonly HeldOrderWithoutEnd[]> {
    return withHeldColumns(heldOfCarrier(scope, this.orders, carrierAccountId))
      .andWhere('held."endId" IS NULL')
      .getRawMany<HeldOrderWithoutEnd>();
  }

  async onTheRoad(scope: TenantScope): Promise<RoadCash> {
    const road = tenantQuery(scope, this.orders, 'road')
      .andWhere(ON_THE_ROAD_SQL)
      .select(`COALESCE(SUM(${TO_COLLECT_SQL}), 0)`, 'amount')
      .addSelect('COUNT(*)', 'orderCount');
    return summedOf(onlyRow(await road.getRawOne<SummedRow>()));
  }
}

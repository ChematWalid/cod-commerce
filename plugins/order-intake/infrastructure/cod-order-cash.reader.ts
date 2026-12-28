import { type TenantRepository, TenantRepositoryFactory, tenantQuery } from '@cod/plugin-tenancy';
import type { TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { type HeldOrder, heldFingerprintSql } from '../domain/held-cash';
import { CodOrderEntity } from './cod-order.entity';
import { HELD_AMOUNT_SQL, HELD_ENDED_AT_SQL, heldQuery, selectHeldOrders } from './held-orders.sql';

export interface CarrierHeldCash {
  readonly carrierAccountId: string;
  readonly amount: number;
  readonly orderCount: number;
  readonly oldestAt: Date;
  /** Of every order held, as `heldFingerprintOf` works it out. */
  readonly fingerprint: string;
}

export interface HeldCashTotals {
  /** Of the orders that ended before the day asked for; of all without one. */
  readonly amount: number;
  readonly orderCount: number;
  /** Of every order held, whatever the day. */
  readonly fingerprint: string;
}

export interface HeldOrdersWindow {
  readonly endedBefore?: Date;
  readonly afterId?: string;
  readonly limit: number;
}

export interface HeldOrderPage {
  readonly orders: readonly HeldOrder[];
  readonly nextAfterId: string | null;
}

export interface DisputedHeldOrder {
  readonly id: string;
  readonly carrierAccountId: string;
  readonly amount: number;
}

export type HeldOrderWithoutEnd = Pick<HeldOrder, 'id' | 'orderNumber' | 'amount' | 'endedAt'> & {
  readonly carrierAccountId: string;
};

export interface RoadCash {
  readonly amount: number;
  readonly orderCount: number;
}

interface SummedRow {
  readonly amount: string;
  readonly orderCount: string;
}

const NO_DAY = 'infinity';
const BEFORE_DAY_SQL = `${HELD_ENDED_AT_SQL} < CAST(:endedBefore AS timestamptz)`;
const FINGERPRINT_SQL = heldFingerprintSql('held.id', HELD_AMOUNT_SQL);
const ON_THE_ROAD_SQL = `road."dispatchedAt" IS NOT NULL AND road."deliveredAt" IS NULL AND road."returnedAt" IS NULL
  AND road."lostAt" IS NULL AND road."status" <> 'Delivered'`;
const TO_COLLECT_SQL = `GREATEST(road."total" - COALESCE(road."exchangeCredit", 0), 0)`;

const summedOf = ({ amount, orderCount }: SummedRow) => ({ amount: Number(amount), orderCount: Number(orderCount) });

/** The cash the carriers hold for a business (D6300), read from its orders; it locks nothing and checks no permission. */
@Injectable()
export class CodOrderCashReader {
  private readonly orders: TenantRepository<CodOrderEntity>;

  constructor(repositories: TenantRepositoryFactory) {
    this.orders = repositories.for(CodOrderEntity);
  }

  async heldByCarrier(scope: TenantScope): Promise<readonly CarrierHeldCash[]> {
    const rows = await heldQuery(scope, this.orders)
      .select('held."carrierAccountId"', 'carrierAccountId')
      .addSelect(`SUM(${HELD_AMOUNT_SQL})`, 'amount')
      .addSelect('COUNT(*)', 'orderCount')
      .addSelect(`MIN(${HELD_ENDED_AT_SQL})`, 'oldestAt')
      .addSelect(FINGERPRINT_SQL, 'fingerprint')
      .groupBy('held."carrierAccountId"')
      .getRawMany<SummedRow & Pick<CarrierHeldCash, 'carrierAccountId' | 'oldestAt' | 'fingerprint'>>();
    return rows.map((row) => ({ ...row, ...summedOf(row) }));
  }

  async heldBy(scope: TenantScope, carrierAccountId: string, endedBefore?: Date): Promise<HeldCashTotals> {
    const row = await this.ofCarrier(scope, carrierAccountId)
      .select(`COALESCE(SUM(${HELD_AMOUNT_SQL}) FILTER (WHERE ${BEFORE_DAY_SQL}), 0)`, 'amount')
      .addSelect(`COUNT(*) FILTER (WHERE ${BEFORE_DAY_SQL})`, 'orderCount')
      .addSelect(FINGERPRINT_SQL, 'fingerprint')
      .setParameter('endedBefore', endedBefore ?? NO_DAY)
      .getRawOne<SummedRow & Pick<HeldCashTotals, 'fingerprint'>>();
    if (row === undefined) throw new Error('A sum answers one row');
    return { ...summedOf(row), fingerprint: row.fingerprint };
  }

  async heldOrders(
    scope: TenantScope,
    carrierAccountId: string,
    { endedBefore, afterId, limit }: HeldOrdersWindow,
  ): Promise<HeldOrderPage> {
    const held = this.ofCarrier(scope, carrierAccountId).limit(limit + 1);
    if (endedBefore !== undefined) held.andWhere(BEFORE_DAY_SQL, { endedBefore });
    if (afterId !== undefined) held.andWhere('held.id > :afterId', { afterId });
    const found = await selectHeldOrders(held);
    const orders = found.slice(0, limit);
    return { orders, nextAfterId: found.length > limit ? (orders.at(-1)?.id ?? null) : null };
  }

  /** The held ones among `codOrderIds` that are due whole: on a partly accepted order the carrier's "returned" speaks of the refused goods (D6311). */
  async disputedAmong(scope: TenantScope, codOrderIds: readonly string[]): Promise<readonly DisputedHeldOrder[]> {
    if (codOrderIds.length === 0) return [];
    return heldQuery(scope, this.orders)
      .andWhere('held.id = ANY(:codOrderIds) AND held."acceptedTotal" IS NULL', { codOrderIds })
      .select('held.id', 'id')
      .addSelect('held."carrierAccountId"', 'carrierAccountId')
      .addSelect(HELD_AMOUNT_SQL, 'amount')
      .getRawMany<DisputedHeldOrder>();
  }

  async heldWithoutEnd(scope: TenantScope, carrierAccountId?: string): Promise<readonly HeldOrderWithoutEnd[]> {
    const held =
      carrierAccountId === undefined ? heldQuery(scope, this.orders) : this.ofCarrier(scope, carrierAccountId);
    return held
      .andWhere('held."endId" IS NULL')
      .select('held.id', 'id')
      .addSelect('held."carrierAccountId"', 'carrierAccountId')
      .addSelect('held."orderNumber"', 'orderNumber')
      .addSelect(HELD_AMOUNT_SQL, 'amount')
      .addSelect(HELD_ENDED_AT_SQL, 'endedAt')
      .orderBy('held.id', 'ASC')
      .getRawMany<HeldOrderWithoutEnd>();
  }

  async onTheRoad(scope: TenantScope): Promise<RoadCash> {
    const row = await tenantQuery(scope, this.orders, 'road')
      .andWhere(ON_THE_ROAD_SQL)
      .select(`COALESCE(SUM(${TO_COLLECT_SQL}), 0)`, 'amount')
      .addSelect('COUNT(*)', 'orderCount')
      .getRawOne<SummedRow>();
    if (row === undefined) throw new Error('A sum answers one row');
    return summedOf(row);
  }

  private ofCarrier(scope: TenantScope, carrierAccountId: string) {
    return heldQuery(scope, this.orders).andWhere('held."carrierAccountId" = :carrierAccountId', { carrierAccountId });
  }
}

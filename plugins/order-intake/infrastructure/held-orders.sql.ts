import { type TenantRepository, tenantQuery } from '@cod/plugin-tenancy';
import { collectedAtSql, collectedCashSql, type TenantScope } from '@cod/shared';
import type { SelectQueryBuilder } from 'typeorm';
import { awaitsPayoutSql } from '../domain/awaiting-payout';
import type { CodOrderEntity } from './cod-order.entity';

const HELD = 'held';
export const HELD_AMOUNT_SQL = `(${collectedCashSql(HELD)})`;
export const HELD_ENDED_AT_SQL = `(${collectedAtSql(HELD)})`;
export const HELD_DISPUTED_SQL = `(held.id = ANY(:disputedIds) AND held."acceptedTotal" IS NULL)`;

export const heldQuery = (
  scope: TenantScope,
  orders: TenantRepository<CodOrderEntity>,
): SelectQueryBuilder<CodOrderEntity> =>
  tenantQuery(scope, orders, HELD).andWhere(`held."carrierAccountId" IS NOT NULL AND ${awaitsPayoutSql(HELD)}`);

export const heldOfCarrier = (
  scope: TenantScope,
  orders: TenantRepository<CodOrderEntity>,
  carrierAccountId: string,
): SelectQueryBuilder<CodOrderEntity> =>
  heldQuery(scope, orders).andWhere('held."carrierAccountId" = :carrierAccountId', { carrierAccountId });

export const withHeldColumns = (held: SelectQueryBuilder<CodOrderEntity>): SelectQueryBuilder<CodOrderEntity> =>
  held
    .select('held.id', 'id')
    .addSelect('held."storeId"', 'storeId')
    .addSelect('held."orderNumber"', 'orderNumber')
    .addSelect(HELD_AMOUNT_SQL, 'amount')
    .addSelect(HELD_ENDED_AT_SQL, 'endedAt')
    .addSelect('held."endId"', 'endId')
    .orderBy('held.id', 'ASC');

export const lockedHeldOrders = (
  tx: TenantScope,
  orders: TenantRepository<CodOrderEntity>,
  carrierAccountId: string,
): SelectQueryBuilder<CodOrderEntity> =>
  withHeldColumns(heldOfCarrier(tx, orders, carrierAccountId)).setLock('pessimistic_write');

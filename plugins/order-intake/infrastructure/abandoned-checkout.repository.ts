import { RequestTenantScope, type TenantRepository, TenantRepositoryFactory, tenantQuery } from '@cod/plugin-tenancy';
import { toBusinessId } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { LessThan } from 'typeorm';
import {
  ABANDONED_STATUS,
  type AbandonedConversion,
  type AbandonedListEntry,
  type AbandonedListItem,
  type AbandonedListQuery,
  CONVERTED_STATUS,
} from '../domain/abandoned-checkout';
import type { IntakeScope } from '../domain/intake';
import type {
  AbandonedCheckoutListPort,
  AbandonedCheckoutPurgePort,
  AbandonedConversionPort,
} from '../domain/ports/abandoned-checkout-store.port';
import type { OperationContext } from '../domain/ports/operation-context.port';
import { AbandonedCheckoutEntity } from './abandoned-checkout.entity';
import { toRequestContext } from './request-context';

const ALIAS = 'a';
/** The raw column carrying a row's `createdAt` to the microsecond, as the shared list cursor needs it (D3445). */
const CURSOR_AT_COLUMN = 'cursor_at';
const CURSOR_AT_SQL = `to_char(${ALIAS}."createdAt" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;

interface CursorRaw {
  readonly [CURSOR_AT_COLUMN]: string;
}

const tenantScopeOf = (ctx: OperationContext, businessId: string): RequestTenantScope =>
  new RequestTenantScope(toRequestContext(ctx), toBusinessId(businessId));

/** The row's store; `CHK_abandoned_checkout_store` makes it present, so a missing one is a broken table. */
function storeIdOf(row: AbandonedCheckoutEntity): string {
  if (row.storeId === null) throw new Error(`abandoned_checkout ${row.id} has no store`);
  return row.storeId;
}

const itemOf = (row: AbandonedCheckoutEntity): AbandonedListItem => ({
  id: row.id,
  storeId: storeIdOf(row),
  status: row.status,
  phoneE164: row.phoneE164,
  customerName: row.customerName,
  wilayaCode: row.wilayaCode,
  communeOns: row.communeOns,
  address: row.address,
  stopdesk: row.stopdesk,
  items: row.items,
  createdAt: row.createdAt,
  updatedAt: row.updatedAt,
});

/**
 * The conversion, the merchant list and the purge of `abandoned_checkout` through `TenantRepository` and
 * `tenantQuery` (ADR 0002): every statement names the business.
 */
@Injectable()
export class AbandonedCheckoutRepository
  implements AbandonedConversionPort, AbandonedCheckoutListPort, AbandonedCheckoutPurgePort
{
  private readonly rows: TenantRepository<AbandonedCheckoutEntity>;

  constructor(repositories: TenantRepositoryFactory) {
    this.rows = repositories.for(AbandonedCheckoutEntity);
  }

  async markConverted(ctx: OperationContext, scope: IntakeScope, conversion: AbandonedConversion): Promise<void> {
    const where = {
      storeId: scope.storeId,
      deviceId: conversion.deviceId,
      phoneE164: conversion.phoneE164,
      status: ABANDONED_STATUS,
    };
    const patch = { status: CONVERTED_STATUS, convertedOrderId: conversion.codOrderId, updatedAt: new Date() };
    await this.rows.update(tenantScopeOf(ctx, scope.businessId), where, patch);
  }

  async list(ctx: OperationContext, query: AbandonedListQuery): Promise<readonly AbandonedListEntry[]> {
    const select = tenantQuery(tenantScopeOf(ctx, query.businessId), this.rows, ALIAS)
      .andWhere(`${ALIAS}.storeId IN (:...storeIds)`, { storeIds: [...query.storeIds] })
      .andWhere(`${ALIAS}.status = :status`, { status: ABANDONED_STATUS });
    if (query.after !== undefined) {
      select.andWhere(`(${ALIAS}.createdAt, ${ALIAS}.id) < (CAST(:afterAt AS timestamptz), CAST(:afterId AS bigint))`, {
        afterAt: query.after.at,
        afterId: query.after.id,
      });
    }
    const { entities, raw } = await select
      .addSelect(CURSOR_AT_SQL, CURSOR_AT_COLUMN)
      .orderBy(`${ALIAS}.createdAt`, 'DESC')
      .addOrderBy(`${ALIAS}.id`, 'DESC')
      .limit(query.limit)
      .getRawAndEntities<CursorRaw>();
    // Without joins TypeORM answers one raw row per entity, in the same order.
    return entities.map((row, index) => {
      const at = raw[index]?.[CURSOR_AT_COLUMN];
      if (at === undefined) throw new Error('An abandoned_checkout list row came back without its cursor');
      return { item: itemOf(row), cursor: { at, id: row.id } };
    });
  }

  deleteUpdatedBefore(ctx: OperationContext, businessId: string, cutoff: Date): Promise<number> {
    return this.rows.delete(tenantScopeOf(ctx, businessId), { updatedAt: LessThan(cutoff) });
  }
}

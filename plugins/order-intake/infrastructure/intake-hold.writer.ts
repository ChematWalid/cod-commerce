import {
  RequestTenantScope,
  SNOWFLAKE_ID_GENERATOR,
  type SnowflakeIdGeneratorPort,
  type TenantRepository,
  TenantRepositoryFactory,
  tenantQuery,
} from '@cod/plugin-tenancy';
import {
  type HeldDeviceListQuery,
  type HeldOrderFilter,
  type HeldOrderListQuery,
  type HeldStoreCount,
  type HoldReviewScope,
  BUYER_PHONE_FORMAT,
  isSnowflake,
  toBusinessId,
  toStoreId,
} from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import { In, MoreThan, type SelectQueryBuilder } from 'typeorm';
import { QuoteClaimConflictError } from '../domain/errors';
import type { IntakeScope } from '../domain/intake';
import type { NewIntakeHold } from '../domain/intake-hold-record';
import type { HeldDeviceRow, IntakeHoldReader, IntakeHoldStore } from '../domain/ports/intake-hold-store.port';
import type { OperationContext } from '../domain/ports/operation-context.port';
import type { IntakeHoldRow } from '../domain/rows';
import { isQuoteClaimConflict } from './claim-conflict';
import { IntakeHoldEntity } from './intake-hold.entity';
import { toRequestContext } from './request-context';

const ALIAS = 'hold';
/** The phone digits a search names once the country or trunk prefix is dropped (`0555…`, `+213 555…`, `555…`). */
const PHONE_PREFIX = new RegExp(`^(?:${BUYER_PHONE_FORMAT.countryCode}|${BUYER_PHONE_FORMAT.trunkPrefix})`, 'u');
const MIN_PHONE_DIGITS = 3;
/** The characters Postgres `ILIKE` reads as wildcards or as its default escape (`\`). */
const LIKE_SPECIAL = /[\\%_]/gu;

const containsPattern = (text: string): string => `%${text.replace(LIKE_SPECIAL, (special) => `\\${special}`)}%`;

/**
 * Narrows a business-scoped select to the scope's live holds in its stores and the filter (D4510, #491: on the
 * server); an expired hold awaits the purge and is never reviewed.
 */
function filtered(
  select: SelectQueryBuilder<IntakeHoldEntity>,
  scope: HoldReviewScope,
  filter: HeldOrderFilter,
): SelectQueryBuilder<IntakeHoldEntity> {
  select.andWhere(`${ALIAS}.storeId IN (:...holdStoreIds)`, { holdStoreIds: [...scope.storeIds] });
  select.andWhere(`${ALIAS}.expiresAt > now()`);
  if (filter.deviceKey !== undefined)
    select.andWhere(`${ALIAS}.deviceId = :holdDevice`, { holdDevice: filter.deviceKey });
  if (filter.reason !== undefined)
    select.andWhere(`:holdReason = ANY(${ALIAS}.reasons)`, { holdReason: filter.reason });
  const search = filter.search?.trim() ?? '';
  if (search === '') return select;
  const digits = search.replace(/\D/gu, '').replace(PHONE_PREFIX, '');
  const byPhone = filter.searchPhones === true && digits.length >= MIN_PHONE_DIGITS;
  const name = `${ALIAS}.draft -> 'orderClient' ->> 'name' ILIKE :holdName`;
  const phone = `${ALIAS}.draft -> 'orderClient' ->> 'phone' LIKE :holdPhone`;
  return select.andWhere(byPhone ? `(${name} OR ${phone})` : name, {
    holdName: containsPattern(search),
    holdPhone: containsPattern(digits),
  });
}

/** The row as `application/` reads it; `CHK_intake_hold_store` makes the store present, so a missing one is a fault. */
function rowOf(entity: IntakeHoldEntity): IntakeHoldRow {
  const { id, businessId, storeId, quoteHash, deviceId, reasons, reasonParams, device, signals, draft } = entity;
  if (storeId === null) throw new Error(`intake_hold ${id} has no store`);
  const { answer, expiresAt, createdAt } = entity;
  return {
    id,
    businessId,
    storeId,
    quoteHash,
    deviceId,
    reasons,
    reasonParams,
    device,
    signals,
    draft,
    answer,
    expiresAt,
    createdAt,
  };
}

/**
 * {@link IntakeHoldStore} and {@link IntakeHoldReader} over `intake_hold` through `TenantRepository` (ADR 0002). The
 * writer's caller holds the quote-hash lock and has re-checked the claims (D3409); the unique `(businessId, quoteHash)`
 * index is the last guard, and its violation becomes {@link QuoteClaimConflictError} like an order's. The reader adds
 * the caller's stores to the business filter (D4510).
 */
@Injectable()
export class TypeOrmIntakeHoldStore implements IntakeHoldStore, IntakeHoldReader {
  private readonly holds: TenantRepository<IntakeHoldEntity>;

  constructor(
    repositories: TenantRepositoryFactory,
    @Inject(SNOWFLAKE_ID_GENERATOR) private readonly ids: SnowflakeIdGeneratorPort,
  ) {
    this.holds = repositories.for(IntakeHoldEntity);
  }

  async insert(ctx: OperationContext, hold: NewIntakeHold): Promise<string> {
    const tenant = new RequestTenantScope(toRequestContext(ctx), toBusinessId(hold.businessId));
    const id = this.ids.next();
    const row = {
      ...hold,
      id,
      reasons: [...hold.reasons],
      signals: [...hold.signals],
      answer: { id, ...hold.answer },
    };
    try {
      await this.holds.insert(tenant, row);
    } catch (error: unknown) {
      if (isQuoteClaimConflict(error)) throw new QuoteClaimConflictError();
      throw error;
    }
    return id;
  }

  async delete(ctx: OperationContext, scope: IntakeScope, holdId: string): Promise<boolean> {
    const tenant = new RequestTenantScope(toRequestContext(ctx), scope.businessId);
    return (await this.holds.delete(tenant, { storeId: scope.storeId, id: holdId })) === 1;
  }

  async list(
    ctx: OperationContext,
    scope: HoldReviewScope,
    query: HeldOrderListQuery,
  ): Promise<readonly IntakeHoldRow[]> {
    if (scope.storeIds.length === 0 || (query.afterId !== undefined && !isSnowflake(query.afterId))) return [];
    const select = filtered(tenantQuery(this.tenantOf(ctx, scope), this.holds, ALIAS), scope, query);
    if (query.afterId !== undefined) select.andWhere(`${ALIAS}.id < :holdAfter`, { holdAfter: query.afterId });
    // Snowflake ids grow with time, so the id alone is the newest-first keyset.
    const rows = await select.orderBy(`${ALIAS}.id`, 'DESC').limit(query.limit).getMany();
    return rows.map(rowOf);
  }

  async devices(
    ctx: OperationContext,
    scope: HoldReviewScope,
    query: HeldDeviceListQuery,
  ): Promise<readonly HeldDeviceRow[]> {
    if (scope.storeIds.length === 0 || (query.afterId !== undefined && !isSnowflake(query.afterId))) return [];
    const tenant = this.tenantOf(ctx, scope);
    const groups = filtered(tenantQuery(tenant, this.holds, ALIAS), scope, {})
      .select(`${ALIAS}.deviceId`, 'deviceKey')
      .addSelect('count(*)::int', 'heldCount')
      .addSelect(`max(${ALIAS}.id)::text`, 'latestId')
      .groupBy(`${ALIAS}.deviceId`);
    if (query.afterId !== undefined) groups.having(`max(${ALIAS}.id) < :holdAfter`, { holdAfter: query.afterId });
    const raw = await groups
      .orderBy(`max(${ALIAS}.id)`, 'DESC')
      .limit(query.limit)
      .getRawMany<{ deviceKey: string; heldCount: number; latestId: string }>();
    const latest = await this.holds.find(tenant, { where: { id: In(raw.map((group) => group.latestId)) } });
    const byId = new Map(latest.map((row) => [row.id, rowOf(row)]));
    return raw.flatMap(({ deviceKey, heldCount, latestId }) => {
      const row = byId.get(latestId);
      // A hold released or discarded between the two reads leaves its device for the next page load.
      return row === undefined ? [] : [{ deviceKey, heldCount, latest: row }];
    });
  }

  async counts(ctx: OperationContext, scope: HoldReviewScope): Promise<readonly HeldStoreCount[]> {
    if (scope.storeIds.length === 0) return [];
    const raw = await filtered(tenantQuery(this.tenantOf(ctx, scope), this.holds, ALIAS), scope, {})
      .select(`"${ALIAS}"."storeId"::text`, 'storeId')
      .addSelect('count(*)::int', 'heldCount')
      .groupBy(`${ALIAS}.storeId`)
      .getRawMany<{ storeId: string; heldCount: number }>();
    return raw.map((row) => ({ storeId: toStoreId(row.storeId), heldCount: row.heldCount }));
  }

  async find(ctx: OperationContext, scope: HoldReviewScope, holdId: string): Promise<IntakeHoldRow | null> {
    if (scope.storeIds.length === 0 || !isSnowflake(holdId)) return null;
    const row = await this.holds.findOne(this.tenantOf(ctx, scope), {
      id: holdId,
      storeId: In([...scope.storeIds]),
      expiresAt: MoreThan(new Date()),
    });
    return row === null ? null : rowOf(row);
  }

  private tenantOf(ctx: OperationContext, scope: HoldReviewScope): RequestTenantScope {
    return new RequestTenantScope(toRequestContext(ctx), scope.businessId);
  }
}

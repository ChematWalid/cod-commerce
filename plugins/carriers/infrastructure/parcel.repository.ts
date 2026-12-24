import { type TenantRepository, TenantRepositoryFactory, tenantQuery } from '@cod/plugin-tenancy';
import { isSnowflake, type TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { In, IsNull, QueryFailedError, type SelectQueryBuilder } from 'typeorm';
import { DISPUTED_DETAIL, LIVE_PARCEL_STATES } from '../domain/constants';
import type { NewParcel, ParcelPatch, ParcelRecord } from '../domain/parcel';
import type { AcceptedParcel, OrderParcels, ParcelStore } from '../domain/ports/dispatch-job.port';
import type { LiveParcels } from '../domain/ports/order-carrier.port';
import type { UnconfirmedParcels, UnconfirmedQuery } from '../domain/ports/takeover.port';
import { ParcelEntity } from './parcel.entity';

/** Postgres' unique-violation code. */
const UNIQUE_VIOLATION = '23505';

const isUniqueViolation = (error: unknown): boolean =>
  error instanceof QueryFailedError && (error.driverError as { code?: unknown }).code === UNIQUE_VIOLATION;

/** A check of the table keeps `storeId` set, which the tenant base cannot say. */
const recordOf = (row: ParcelEntity): ParcelRecord => row as ParcelEntity & { storeId: string };

/**
 * The business's `parcel` rows through `TenantRepository` (ADR 0002). It is what other delivery plugins read and write
 * a parcel through, in the caller's own scope and transaction; `lock` comes after the order's row (`ORDER_LOCK_ORDER`).
 */
@Injectable()
export class ParcelRepository implements LiveParcels, ParcelStore, OrderParcels, UnconfirmedParcels {
  private readonly parcels: TenantRepository<ParcelEntity>;

  constructor(repositories: TenantRepositoryFactory) {
    this.parcels = repositories.for(ParcelEntity);
  }

  async insertAbsent(scope: TenantScope, parcels: readonly NewParcel[]): Promise<void> {
    const now = new Date();
    // The job reads the products and says then whether the parcel may be opened.
    const opened = { state: 'dispatching', openingAllowed: false, createdAt: now, stateAt: now } as const;
    await this.parcels.insertAbsent(
      scope,
      parcels.map((parcel) => ({ ...parcel, ...opened })),
    );
  }

  async hasLive(scope: TenantScope, codOrderId: string): Promise<boolean> {
    return (await this.parcels.count(scope, { codOrderId, state: In([...LIVE_PARCEL_STATES]) })) > 0;
  }

  async ofOrders(scope: TenantScope, codOrderIds: readonly string[]): Promise<readonly ParcelRecord[]> {
    if (codOrderIds.length === 0) return [];
    const where = { codOrderId: In([...codOrderIds]) };
    return (await this.parcels.find(scope, { where, order: { id: 'DESC' } })).map(recordOf);
  }

  /** The account's live parcels with one of these numbers; a finished one is live, a taken back one is not. */
  async ofTracking(
    scope: TenantScope,
    carrierAccountId: string,
    trackingNumbers: readonly string[],
  ): Promise<readonly ParcelRecord[]> {
    if (trackingNumbers.length === 0) return [];
    const state = In([...LIVE_PARCEL_STATES]);
    const where = { carrierAccountId, trackingNumber: In([...trackingNumbers]), state };
    return (await this.parcels.find(scope, { where })).map(recordOf);
  }

  async unconfirmed(
    scope: TenantScope,
    carrierAccountId: string,
    query: UnconfirmedQuery & { readonly numbers: readonly string[]; readonly answeredBefore?: Date },
  ): Promise<readonly ParcelRecord[]> {
    const { askedBefore, answeredBefore, since, limit, numbers } = query;
    // shortcut: no index of its own, add a partial one when a business's failed parcels make this slow
    const asked = tenantQuery(scope, this.parcels, 'parcel')
      .andWhere('parcel.carrierAccountId = :carrierAccountId', { carrierAccountId })
      .andWhere(`parcel.state = 'failed' AND parcel.callStartedAt IS NOT NULL AND parcel.trackingNumber IS NULL`)
      .andWhere('parcel.stateAt > :since', { since })
      .andWhere('(parcel.foundNumber IS NULL OR parcel.foundNumber IN (:...numbers))', { numbers: [...numbers] })
      .andWhere(
        `(parcel.lookupAt IS NULL OR parcel.lookupAt < :askedBefore
          OR (parcel.foundNumber IS NOT NULL AND parcel.nextAttemptAt >= parcel.lookupAt))`,
        { askedBefore },
      );
    // For what is left of a report: an asking the carrier did not answer does not count.
    if (answeredBefore !== undefined) {
      asked.andWhere('(parcel.nextAttemptAt IS NULL OR parcel.nextAttemptAt < :answeredBefore)', { answeredBefore });
    }
    const rows = await asked
      .orderBy('parcel.foundNumber', 'ASC', 'NULLS LAST')
      .addOrderBy('parcel.lookupAt', 'ASC', 'NULLS FIRST')
      .limit(limit)
      .getMany();
    return rows.map(recordOf);
  }

  async asked(scope: TenantScope, id: string, at: Date, found?: string | null): Promise<void> {
    const answered = found === undefined ? {} : { nextAttemptAt: at, foundNumber: found };
    const patch = { lookupAt: at, ...answered };
    await this.parcels.update(scope, { id, state: 'failed' }, patch);
  }

  async byIds(scope: TenantScope, ids: readonly string[]): Promise<readonly ParcelRecord[]> {
    if (ids.length === 0) return [];
    return (await this.parcels.find(scope, { where: { id: In([...ids]) }, order: { id: 'ASC' } })).map(recordOf);
  }

  async find(scope: TenantScope, id: string): Promise<ParcelRecord | null> {
    const row = isSnowflake(id) ? await this.parcels.findOne(scope, { id }) : null;
    return row === null ? null : recordOf(row);
  }

  async lock(scope: TenantScope, id: string): Promise<ParcelRecord | null> {
    if (!isSnowflake(id)) return null;
    const row = await tenantQuery(scope, this.parcels, 'parcel')
      .andWhere('parcel.id = :id', { id })
      .setLock('pessimistic_write')
      .getOne();
    return row === null ? null : recordOf(row);
  }

  /** How many of the account's parcels are at the carrier, neither delivered, returned nor deleted there. */
  parcelsOnTheWay(scope: TenantScope, carrierAccountId: string): Promise<number> {
    return this.onTheWay(scope, carrierAccountId).getCount();
  }

  /**
   * Takes up to `limit` of the account's parcels that are due a check, the longest due first, and keeps them from any
   * other poll until `until`. Rows another flow holds are left for the next poll, so this waits for nobody. In the
   * caller's transaction.
   */
  async claimDue(
    scope: TenantScope,
    carrierAccountId: string,
    { now, until, limit }: { readonly now: Date; readonly until: Date; readonly limit: number },
  ): Promise<readonly ParcelRecord[]> {
    const rows = await this.onTheWay(scope, carrierAccountId)
      .andWhere('parcel.trackingNumber IS NOT NULL')
      .andWhere('(parcel.nextCheckAt IS NULL OR parcel.nextCheckAt <= :now)', { now })
      .orderBy('parcel.nextCheckAt', 'ASC', 'NULLS FIRST')
      .addOrderBy('parcel.id', 'ASC')
      .limit(limit)
      .setLock('pessimistic_write')
      .setOnLocked('skip_locked')
      .getMany();
    if (rows.length > 0) await this.parcels.update(scope, { id: In(rows.map(({ id }) => id)) }, { nextCheckAt: until });
    return rows.map(recordOf);
  }

  async update(scope: TenantScope, id: string, patch: ParcelPatch): Promise<void> {
    await this.parcels.update(scope, { id }, patch);
  }

  /** Notes that the carrier says the parcel ended otherwise than a member said; the order's card then warns. */
  async markDisputed(scope: TenantScope, id: string): Promise<void> {
    await this.parcels.update(scope, { id }, { reasonDetail: DISPUTED_DETAIL });
  }

  /** {@link update} of several parcels in one statement. */
  async updateAll(scope: TenantScope, ids: readonly string[], patch: ParcelPatch): Promise<void> {
    await this.parcels.update(scope, { id: In([...ids]) }, patch);
  }

  async updateHeld(scope: TenantScope, id: string, lease: Date, patch: ParcelPatch): Promise<boolean> {
    return (await this.parcels.update(scope, { id, state: 'dispatching', claimedUntil: lease }, patch)) > 0;
  }

  /** Moves the next attempt of a waiting parcel, unless a job took or moved it since `from` was read. */
  async postpone(scope: TenantScope, id: string, { from, to }: { from: Date | null; to: Date }): Promise<void> {
    await this.parcels.update(
      scope,
      { id, state: 'dispatching', nextAttemptAt: from ?? IsNull() },
      { nextAttemptAt: to },
    );
  }

  async accept(scope: TenantScope, id: string, accepted: AcceptedParcel): Promise<'saved' | 'duplicate' | 'over'> {
    try {
      const waiting = { id, state: 'dispatching', trackingNumber: IsNull() } as const;
      return (await this.parcels.update(scope, waiting, { ...accepted })) > 0 ? 'saved' : 'over';
    } catch (error: unknown) {
      if (isUniqueViolation(error)) return 'duplicate';
      throw error;
    }
  }

  /** Written as the partial index `parcel_due_check` is, which serves it. */
  private onTheWay(scope: TenantScope, carrierAccountId: string): SelectQueryBuilder<ParcelEntity> {
    return tenantQuery(scope, this.parcels, 'parcel')
      .andWhere('parcel.carrierAccountId = :carrierAccountId', { carrierAccountId })
      .andWhere("parcel.state = 'dispatched'")
      .andWhere("parcel.trackingStatus NOT IN ('delivered', 'returned')")
      .andWhere('parcel.carrierDeletedAt IS NULL');
  }
}

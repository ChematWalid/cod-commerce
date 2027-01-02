import { isUniqueViolation, type TenantRepository, TenantRepositoryFactory, tenantQuery } from '@cod/plugin-tenancy';
import { isSnowflake, TERMINAL_TRACKING_STATUSES, type TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { In, IsNull, QueryFailedError, type SelectQueryBuilder } from 'typeorm';
import { LIVE_PARCEL_STATES } from '../domain/constants';
import type { NewParcel, ParcelPatch, ParcelRecord, SentParcel } from '../domain/parcel';
import type { AcceptedParcel, OrderParcels, ParcelStore } from '../domain/ports/dispatch-job.port';
import type { LiveParcels } from '../domain/ports/order-carrier.port';
import type { CarrierWord, UnconfirmedParcels, UnconfirmedQuery } from '../domain/ports/takeover.port';
import { LIVE_TRACKING_INDEX, ParcelEntity } from './parcel.entity';
import {
  parcelAwaitsAnswerSql,
  parcelInDoubtSql,
  parcelOfOpenStoreSql,
  parcelSettledAsNoneSql,
  parcelUnconfirmedSql,
  parcelUnsettledSql,
} from './parcel-in-doubt.sql';

const SETTLED_AS_NONE = parcelSettledAsNoneSql('"parcel"', {
  answeredSince: ':noneAnsweredBefore',
  settledAfterMs: ':settledAfterMs',
});

type ParcelPredicate = (parcel: string) => string;

interface DueChecks {
  readonly now: Date;
  readonly limit: number;
  readonly endedSince: Date;
}

const ENDED_BEFORE = `COALESCE(parcel.trackingStatus IN (:...ends) AND parcel.lastEventAt < :endedSince, FALSE)`;
const endedBy = (endedSince: Date) => ({ ends: [...TERMINAL_TRACKING_STATUSES], endedSince });

export const isTrackingNumberTaken = (error: unknown): boolean =>
  error instanceof QueryFailedError &&
  (error.driverError as { readonly constraint?: unknown }).constraint === LIVE_TRACKING_INDEX;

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

  async insertSent(scope: TenantScope, parcel: SentParcel): Promise<ParcelRecord> {
    const now = new Date();
    await this.parcels.insert(scope, {
      ...parcel,
      state: 'dispatched',
      createdAt: now,
      stateAt: now,
      dispatchedAt: now,
    });
    const row = await this.parcels.findOne(scope, { id: parcel.id });
    if (row === null) throw new Error(`Parcel ${parcel.id} was not saved`);
    return recordOf(row);
  }

  async hasLive(scope: TenantScope, codOrderId: string): Promise<boolean> {
    return (await this.parcels.count(scope, { codOrderId, state: In([...LIVE_PARCEL_STATES]) })) > 0;
  }

  hasInDoubt(scope: TenantScope, codOrderId: string): Promise<boolean> {
    return this.hasOneThat(parcelInDoubtSql, scope, codOrderId);
  }

  async mayHaveLeftWith(scope: TenantScope, codOrderId: string, fulfilmentId: string): Promise<boolean> {
    const naming = this.those(parcelUnsettledSql, scope)
      .andWhere('parcel.codOrderId = :codOrderId', { codOrderId })
      .andWhere('parcel.fulfilmentId = :fulfilmentId', { fulfilmentId });
    return (await naming.getCount()) > 0;
  }

  awaitingAnswerAt(scope: TenantScope, carrierAccountId: string): Promise<number> {
    return this.those(parcelAwaitsAnswerSql, scope)
      .andWhere(parcelOfOpenStoreSql('"parcel"'))
      .andWhere('parcel.carrierAccountId = :carrierAccountId', { carrierAccountId })
      .getCount();
  }

  async isUnsettledIn(scope: TenantScope, storeId: string): Promise<boolean> {
    if ((await this.parcels.count(scope, { storeId, state: 'dispatching' })) > 0) return true;
    const awaiting = this.those(parcelAwaitsAnswerSql, scope).andWhere('parcel.storeId = :storeId', { storeId });
    return (await awaiting.getCount()) > 0;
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
    const { askedBefore, answeredBefore, since, limit, numbers, noneAnsweredBefore, settledAfterMs } = query;
    // On the partial index `parcel_unconfirmed`.
    const asked = this.those(parcelUnconfirmedSql, scope)
      .andWhere('parcel.carrierAccountId = :carrierAccountId', { carrierAccountId })
      .andWhere('parcel.stateAt > :since', { since })
      .andWhere('(parcel.foundNumber IS NULL OR parcel.foundNumber IN (:...numbers))', { numbers: [...numbers] })
      .andWhere(
        `(parcel.lookupAt IS NULL OR parcel.lookupAt < :askedBefore
          OR (parcel.foundNumber IS NOT NULL AND parcel.nextAttemptAt >= parcel.lookupAt))`,
        { askedBefore },
      )
      .andWhere(`NOT ${SETTLED_AS_NONE}`, { noneAnsweredBefore, settledAfterMs });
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

  async handledAmong(
    scope: TenantScope,
    carrierAccountId: string,
    numbers: readonly string[],
  ): Promise<readonly string[]> {
    const rows = await tenantQuery(scope, this.parcels, 'parcel')
      .select('parcel.foundNumber', 'foundNumber')
      .andWhere('parcel.carrierAccountId = :carrierAccountId', { carrierAccountId })
      .andWhere(`parcel.state = 'failed' AND parcel.callStartedAt IS NOT NULL AND parcel.trackingNumber IS NULL`)
      .andWhere('parcel.handledAt IS NOT NULL AND parcel.foundNumber IN (:...numbers)', { numbers: [...numbers] })
      .getRawMany<{ foundNumber: string }>();
    return rows.map(({ foundNumber }) => foundNumber);
  }

  async asked(scope: TenantScope, id: string, at: Date, word: CarrierWord): Promise<void> {
    const answered = word === 'answered' ? { nextAttemptAt: at } : {};
    await this.parcels.update(scope, { id, state: 'failed' }, { lookupAt: at, ...answered });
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

  parcelsOnTheWay(scope: TenantScope, carrierAccountId: string): Promise<number> {
    return this.knownAt(scope, carrierAccountId)
      .andWhere('parcel.trackingStatus NOT IN (:...ends)', { ends: [...TERMINAL_TRACKING_STATUSES] })
      .getCount();
  }

  async disputedOrders(scope: TenantScope, carrierAccountId?: string): Promise<readonly string[]> {
    const disputed = tenantQuery(scope, this.parcels, 'parcel')
      .select('parcel.codOrderId', 'codOrderId')
      .andWhere(
        `parcel.state = 'dispatched' AND parcel.trackingStatus = 'delivered' AND parcel.disputedAt IS NOT NULL`,
      );
    if (carrierAccountId !== undefined) {
      disputed.andWhere('parcel.carrierAccountId = :carrierAccountId', { carrierAccountId });
    }
    return (await disputed.getRawMany<{ codOrderId: string }>()).map(({ codOrderId }) => codOrderId);
  }

  /**
   * Takes up to `limit` of the account's parcels that are due a check, the longest due first, and keeps them from any
   * other poll until `until`; never one that ended before `endedSince`. Rows another flow holds are left for the next poll, so this waits for nobody. In the
   * caller's transaction.
   */
  async claimDue(
    scope: TenantScope,
    carrierAccountId: string,
    { until, endedSince, ...due }: DueChecks & { readonly until: Date },
  ): Promise<readonly ParcelRecord[]> {
    const rows = await this.dueAt(scope, carrierAccountId, due)
      .andWhere(`NOT (${ENDED_BEFORE})`, endedBy(endedSince))
      .getMany();
    if (rows.length > 0) await this.parcels.update(scope, { id: In(rows.map(({ id }) => id)) }, { nextCheckAt: until });
    return rows.map(recordOf);
  }

  async endedBefore(
    scope: TenantScope,
    carrierAccountId: string,
    { endedSince, ...due }: DueChecks,
  ): Promise<readonly ParcelRecord[]> {
    const rows = await this.dueAt(scope, carrierAccountId, due).andWhere(ENDED_BEFORE, endedBy(endedSince)).getMany();
    return rows.map(recordOf);
  }

  async update(scope: TenantScope, id: string, patch: ParcelPatch): Promise<void> {
    await this.parcels.update(scope, { id }, patch);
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

  private async hasOneThat(isSo: ParcelPredicate, scope: TenantScope, codOrderId: string): Promise<boolean> {
    return (await this.those(isSo, scope).andWhere('parcel.codOrderId = :codOrderId', { codOrderId }).getCount()) > 0;
  }

  private those(areSo: ParcelPredicate, scope: TenantScope): SelectQueryBuilder<ParcelEntity> {
    return tenantQuery(scope, this.parcels, 'parcel').andWhere(areSo('"parcel"'));
  }

  private dueAt(
    scope: TenantScope,
    carrierAccountId: string,
    { now, limit }: Pick<DueChecks, 'now' | 'limit'>,
  ): SelectQueryBuilder<ParcelEntity> {
    return this.knownAt(scope, carrierAccountId)
      .andWhere('parcel.checksStoppedAt IS NULL')
      .andWhere('parcel.trackingNumber IS NOT NULL')
      .andWhere('(parcel.nextCheckAt IS NULL OR parcel.nextCheckAt <= :now)', { now })
      .orderBy('parcel.nextCheckAt', 'ASC', 'NULLS FIRST')
      .addOrderBy('parcel.id', 'ASC')
      .limit(limit)
      .setLock('pessimistic_write')
      .setOnLocked('skip_locked');
  }

  private knownAt(scope: TenantScope, carrierAccountId: string): SelectQueryBuilder<ParcelEntity> {
    return tenantQuery(scope, this.parcels, 'parcel')
      .andWhere('parcel.carrierAccountId = :carrierAccountId', { carrierAccountId })
      .andWhere("parcel.state = 'dispatched'")
      .andWhere('parcel.carrierDeletedAt IS NULL');
  }
}

import { type TenantRepository, TenantRepositoryFactory, tenantQuery } from '@cod/plugin-tenancy';
import { TERMINAL_TRACKING_STATUSES, type TenantScope, type TrackingStatus } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { In } from 'typeorm';
import { CodOrderAcceptanceWriter } from './cod-order-acceptance.writer';
import { CodOrderEntity } from './cod-order.entity';

/** What tracking copies onto the order; the parcel owns the stage. */
export interface CodOrderTrackingCopy {
  readonly trackingStatus?: TrackingStatus;
  readonly rawTrackingStatus?: string;
  readonly trackingStatusSince?: Date;
  readonly lateSince?: Date | null;
  readonly deliveredAt?: Date;
  readonly returnedAt?: Date;
  readonly lostAt?: Date;
  readonly endId?: string;
  readonly hasCourierNotes?: boolean;
}

export interface StageBeforeEnd {
  readonly trackingStatus: TrackingStatus;
  readonly trackingStatusSince: Date;
}

const NO_END = {
  lateSince: null,
  deliveredAt: null,
  returnedAt: null,
  lostAt: null,
  endId: null,
  goodsSettledAt: null,
} as const;

/** The order as before any dispatch; its chosen carrier stays. */
const NO_TRACKING = {
  trackingNumber: null,
  dispatchedAt: null,
  trackingStatus: null,
  rawTrackingStatus: null,
  trackingStatusSince: null,
  lateSince: null,
  deliveredAt: null,
  returnedAt: null,
  lostAt: null,
  endId: null,
  goodsSettledAt: null,
  labelStatusId: null,
  hasCourierNotes: false,
} as const;

/** The one writer of `cod_order`'s tracking columns (P5.S2), in the caller's transaction. Never a staff touch. */
@Injectable()
export class CodOrderTrackingWriter {
  private readonly orders: TenantRepository<CodOrderEntity>;

  constructor(
    repositories: TenantRepositoryFactory,
    private readonly acceptances: CodOrderAcceptanceWriter,
  ) {
    this.orders = repositories.for(CodOrderEntity);
  }

  /** @throws Error when the business has no such order, so the caller's transaction rolls back. */
  apply(scope: TenantScope, codOrderId: string, copy: CodOrderTrackingCopy): Promise<void> {
    return this.write(scope, codOrderId, { ...copy });
  }

  /** Forgets the parcel the carrier gave up. @throws Error as {@link apply}. */
  clear(scope: TenantScope, codOrderId: string): Promise<void> {
    return this.write(scope, codOrderId, NO_TRACKING);
  }

  /** Forgets how the parcel ended, with what the buyer kept or paid: it is back at the stage before. @throws Error as {@link apply}. */
  async takeBackEnd(scope: TenantScope, codOrderId: string, before: StageBeforeEnd): Promise<void> {
    await this.acceptances.takeBack(scope, codOrderId);
    await this.write(scope, codOrderId, { ...NO_END, ...before });
  }

  /**
   * Sets or clears (null) the label of dispatched orders, locked by id ascending. False, writing nothing, when one of
   * `codOrderIds` is not a dispatched order of the business. Needs the caller's transaction.
   */
  async label(scope: TenantScope, codOrderIds: readonly string[], labelStatusId: string | null): Promise<boolean> {
    const found = await tenantQuery(scope, this.orders, 'labelled')
      .andWhere('labelled.id IN (:...ids) AND labelled."dispatchedAt" IS NOT NULL', { ids: [...codOrderIds] })
      .orderBy('labelled.id', 'ASC')
      .setLock('pessimistic_write')
      .getMany();
    if (found.length !== codOrderIds.length) return false;
    await this.orders.update(scope, { id: In([...codOrderIds]) }, { labelStatusId });
    return true;
  }

  /**
   * Marks late, since `at`, up to `limit` orders whose parcel has been at `status` since before `before`. Locked by id
   * ascending; one that another transaction holds is left for the next run. Needs the caller's transaction.
   */
  async flagLate(
    scope: TenantScope,
    { status, before, at, limit }: { status: TrackingStatus; before: Date; at: Date; limit: number },
  ): Promise<number> {
    const found = await tenantQuery(scope, this.orders, 'late')
      .andWhere('late."trackingStatus" = :status AND late."lateSince" IS NULL', { status })
      .andWhere('late."dispatchedAt" IS NOT NULL')
      .andWhere('COALESCE(late."trackingStatusSince", late."dispatchedAt") < :before', { before })
      .orderBy('late.id', 'ASC')
      .limit(limit)
      .setLock('pessimistic_write')
      .setOnLocked('skip_locked')
      .getMany();
    if (found.length === 0) return 0;
    return this.orders.update(scope, { id: In(found.map(({ id }) => id)) }, { lateSince: at });
  }

  async endedWithoutId(scope: TenantScope, { after, limit }: { after: string; limit: number }): Promise<string[]> {
    const found = await tenantQuery(scope, this.orders, 'ended')
      .andWhere('ended."trackingStatus" IN (:...ends)', { ends: [...TERMINAL_TRACKING_STATUSES] })
      .andWhere('ended."endId" IS NULL AND ended.id > :after', { after })
      .orderBy('ended.id', 'ASC')
      .limit(limit)
      .getMany();
    return found.map(({ id }) => id);
  }

  private async write(
    scope: TenantScope,
    codOrderId: string,
    values: CodOrderTrackingCopy | typeof NO_TRACKING | (typeof NO_END & StageBeforeEnd),
  ): Promise<void> {
    if ((await this.orders.update(scope, { id: codOrderId }, { ...values })) === 0) {
      throw new Error(`No order ${codOrderId} to copy tracking onto`);
    }
  }
}

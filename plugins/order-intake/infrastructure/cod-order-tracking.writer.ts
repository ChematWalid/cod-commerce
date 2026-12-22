import { type TenantRepository, TenantRepositoryFactory, tenantQuery } from '@cod/plugin-tenancy';
import type { TenantScope, TrackingStatus } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { In } from 'typeorm';
import { CodOrderEntity } from './cod-order.entity';

/** What tracking copies onto the order; the parcel owns the stage. */
export interface CodOrderTrackingCopy {
  readonly trackingStatus?: TrackingStatus;
  readonly rawTrackingStatus?: string;
  readonly trackingStatusSince?: Date;
  readonly lateSince?: Date | null;
  readonly deliveredAt?: Date;
  readonly returnedAt?: Date;
  readonly hasCourierNotes?: boolean;
}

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
  labelStatusId: null,
  hasCourierNotes: false,
} as const;

/** The one writer of `cod_order`'s tracking columns (P5.S2), in the caller's transaction. Never a staff touch. */
@Injectable()
export class CodOrderTrackingWriter {
  private readonly orders: TenantRepository<CodOrderEntity>;

  constructor(repositories: TenantRepositoryFactory) {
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

  private async write(
    scope: TenantScope,
    codOrderId: string,
    values: CodOrderTrackingCopy | typeof NO_TRACKING,
  ): Promise<void> {
    if ((await this.orders.update(scope, { id: codOrderId }, { ...values })) === 0) {
      throw new Error(`No order ${codOrderId} to copy tracking onto`);
    }
  }
}

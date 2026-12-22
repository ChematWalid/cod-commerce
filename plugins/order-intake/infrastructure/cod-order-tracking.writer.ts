import { type TenantRepository, TenantRepositoryFactory } from '@cod/plugin-tenancy';
import type { TenantScope, TrackingStatus } from '@cod/shared';
import { Injectable } from '@nestjs/common';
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

/** The one writer of `cod_order`'s tracking columns (P5.S2), in the caller's transaction. Never a staff touch. */
@Injectable()
export class CodOrderTrackingWriter {
  private readonly orders: TenantRepository<CodOrderEntity>;

  constructor(repositories: TenantRepositoryFactory) {
    this.orders = repositories.for(CodOrderEntity);
  }

  /** @throws Error when the business has no such order, so the caller's transaction rolls back. */
  async apply(scope: TenantScope, codOrderId: string, copy: CodOrderTrackingCopy): Promise<void> {
    if ((await this.orders.update(scope, { id: codOrderId }, { ...copy })) === 0) {
      throw new Error(`No order ${codOrderId} to copy tracking onto`);
    }
  }
}

import { type TenantRepository, TenantRepositoryFactory } from '@cod/plugin-tenancy';
import { isSnowflake, type TenantScope, type TrackingStatus } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { In } from 'typeorm';
import { CodOrderEntity } from './cod-order.entity';

/** What a dispatch copies onto the order (D5119); the parcel owns all of it. */
export interface CodOrderDispatch {
  readonly codOrderId: string;
  readonly carrierAccountId: string;
  readonly trackingNumber: string;
  readonly trackingStatus: TrackingStatus;
  readonly dispatchedAt: Date;
}

/**
 * The one writer of `cod_order`'s carrier columns, used by carriers in its own transaction. Neither write is a staff
 * touch (D4413): `lastTouchedAt` stays, so choosing a carrier or a worker's dispatch never restarts the reclaim clock.
 */
@Injectable()
export class CodOrderCarrierWriter {
  private readonly orders: TenantRepository<CodOrderEntity>;

  constructor(repositories: TenantRepositoryFactory) {
    this.orders = repositories.for(CodOrderEntity);
  }

  /**
   * Sets or clears (null) the carrier of the business's order `codOrderId` in one of `storeIds` (the caller's reachable
   * stores). Written as given: the caller checked that the account is the business's, and holds both rows. False when
   * there is no such order.
   */
  async setCarrier(
    scope: TenantScope,
    storeIds: readonly string[],
    codOrderId: string,
    carrierAccountId: string | null,
  ): Promise<boolean> {
    if (storeIds.length === 0 || !isSnowflake(codOrderId)) return false;
    const where = { id: codOrderId, storeId: In([...storeIds]) };
    return (await this.orders.update(scope, where, { carrierAccountId })) > 0;
  }

  /**
   * Copies a dispatch onto the business's order, in the transaction that ships it (M14).
   *
   * @throws Error when the business has no such order, so that transaction rolls back.
   */
  async markDispatched(scope: TenantScope, { codOrderId, ...dispatch }: CodOrderDispatch): Promise<void> {
    const { carrierAccountId, trackingNumber, trackingStatus, dispatchedAt } = dispatch;
    const copied = { carrierAccountId, trackingNumber, trackingStatus, dispatchedAt };
    if ((await this.orders.update(scope, { id: codOrderId }, copied)) === 0) {
      throw new Error(`No order ${codOrderId} to mark dispatched`);
    }
  }
}

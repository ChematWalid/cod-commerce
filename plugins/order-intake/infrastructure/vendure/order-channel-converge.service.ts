import {
  asOperationContext as asTenancyContext,
  BusinessStoreDirectory,
  StoreSettingsReader,
  TenantTransaction,
} from '@cod/plugin-tenancy';
import type { StoreDeliveryLink } from '@cod/plugin-tenancy';
import type { StoreId } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { CONVERGE_PAGE_SIZE } from '../../domain/constants';
import { type OrderChannelConvergeFailure, OrderChannelConvergeFailedError } from '../../domain/errors';
import type { OperationContext } from '../../domain/ports/operation-context.port';
import { toRequestContext } from '../request-context';
import { OrderChannelProvisioning } from './order-channel-provisioning';

/** What one converge run did: the active stores it read, and how many channels it had to give a missing row. */
export interface OrderChannelConvergeReport {
  readonly stores: number;
  readonly provisioned: number;
}

const reasonOf = (error: unknown): string => (error instanceof Error ? error.message : 'unknown error');

/**
 * Gives every active store's channel its COD order rows on `migrate` (D3407), next to delivery pricing's converge: new
 * stores get them from the creation hook, stores made before P3.S4 get them here. One transaction per store; a store
 * that fails is collected and the others still converge.
 */
@Injectable()
export class OrderChannelConvergeService {
  constructor(
    private readonly directory: BusinessStoreDirectory,
    private readonly settings: StoreSettingsReader,
    private readonly transaction: TenantTransaction,
    private readonly provisioning: OrderChannelProvisioning,
  ) {}

  /**
   * Converges every active store; idempotent.
   *
   * @throws {@link OrderChannelConvergeFailedError} once every store was tried, when any failed.
   */
  async convergeAll(ctx: OperationContext): Promise<OrderChannelConvergeReport> {
    const failures: OrderChannelConvergeFailure[] = [];
    let stores = 0;
    let provisioned = 0;
    let afterStoreId: StoreId | undefined;
    for (;;) {
      const page = await this.directory.activeStoreLinks(
        asTenancyContext(toRequestContext(ctx)),
        afterStoreId,
        CONVERGE_PAGE_SIZE,
      );
      stores += page.length;
      for (const link of page) {
        const outcome = await this.convergeOne(ctx, link);
        if (outcome === true) provisioned += 1;
        if (typeof outcome === 'string')
          failures.push({ businessId: link.businessId, storeId: link.storeId, reason: outcome });
      }
      const last = page.at(-1);
      if (last === undefined) break;
      afterStoreId = last.storeId;
    }
    if (failures.length > 0) throw new OrderChannelConvergeFailedError(stores, failures);
    return { stores, provisioned };
  }

  /** Whether the store's channel had to be given a row, or why it failed. */
  private async convergeOne(ctx: OperationContext, link: StoreDeliveryLink): Promise<boolean | string> {
    try {
      return await this.transaction.run(toRequestContext(ctx), link, async (txCtx) => {
        const store = await this.settings.settingsOf(asTenancyContext(txCtx), link.businessId, link.storeId);
        if (store === null) return false;
        const created = await this.provisioning.provision(txCtx, store.channelId);
        return created.shippingMethod || created.paymentMethod || created.promotion;
      });
    } catch (error: unknown) {
      return reasonOf(error);
    }
  }
}

import { asOperationContext as asTenancyContext, PlatformStoreLookup } from '@cod/plugin-tenancy';
import { toBusinessId } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import type { CodOrderStoreChannel } from '../domain/cod-order-reach';
import type { CodOrderStoreChannelsPort } from '../domain/ports/cod-order-store-channels.port';
import type { OperationContext } from '../domain/ports/operation-context.port';
import type { ReadModelScope } from '../domain/rows';
import { toRequestContext } from './request-context';

/** {@link CodOrderStoreChannelsPort} over tenancy's store lookup, the one the tenant guard reads (ADR 0002). */
@Injectable()
export class TenancyStoreChannels implements CodOrderStoreChannelsPort {
  constructor(private readonly lookup: PlatformStoreLookup) {}

  async storeChannelsOf(ctx: OperationContext, businessId: string): Promise<readonly CodOrderStoreChannel[]> {
    const stores = await this.lookup.findStoreAccess(asTenancyContext(toRequestContext(ctx)), toBusinessId(businessId));
    return stores.map((store) => ({ storeId: String(store.id), channelId: String(store.channelId) }));
  }

  /** The business and store of the store channel `channelId`, or null for a channel no store owns (D4109). */
  async scopeOfChannel(ctx: OperationContext, channelId: string): Promise<ReadModelScope | null> {
    const store = await this.lookup.findStoreByChannel(asTenancyContext(toRequestContext(ctx)), channelId);
    return store === undefined ? null : { businessId: String(store.businessId), storeId: String(store.id) };
  }
}

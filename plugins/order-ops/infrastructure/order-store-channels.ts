import { asOperationContext, PlatformStoreLookup, requestContextOf } from '@cod/plugin-tenancy';
import type { TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { ChannelService, type RequestContext } from '@vendure/core';
import { OrderNotFoundError } from '../domain/errors';

/** The request context a scope of an order action carries. @throws Error for a scope made outside a request. */
export function actionContextOf(scope: TenantScope): RequestContext {
  const ctx = requestContextOf(scope);
  if (ctx === undefined) throw new Error('An order action needs the request that asked for it');
  return ctx;
}

/** A context on the channel of the store an order action targets. */
@Injectable()
export class OrderStoreChannels {
  constructor(
    private readonly lookup: PlatformStoreLookup,
    private readonly channels: ChannelService,
  ) {}

  /**
   * `scope`'s context re-scoped to the channel of the business's store `storeId`, in the same transaction: Vendure
   * finds an order, and checks its stock, on the order's own channel only.
   *
   * @throws {OrderNotFoundError} when the business has no such store.
   */
  async onStore(scope: TenantScope, storeId: string): Promise<RequestContext> {
    const ctx = actionContextOf(scope);
    const stores = await this.lookup.findStoreAccess(asOperationContext(ctx), scope.businessId);
    const store = stores.find((held) => String(held.id) === storeId);
    const channel = store === undefined ? undefined : await this.channels.findOne(ctx, store.channelId);
    if (channel === undefined) throw new OrderNotFoundError();
    return ctx.copy(channel);
  }
}

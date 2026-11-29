import { Injectable } from '@nestjs/common';
import {
  type ChannelAware,
  ChannelService,
  type ID,
  type RequestContext,
  RequestContextService,
  type Type,
  type VendureEntity,
} from '@vendure/core';
import { OrderBuildRefusedError } from '../../domain/errors';
import { shareTransaction } from './share-transaction';

/** Admin contexts on a store's own channel, and keeping a provisioned row on that channel alone (D3407). */
@Injectable()
export class StoreChannelContexts {
  constructor(
    private readonly channels: ChannelService,
    private readonly contexts: RequestContextService,
  ) {}

  /** An admin context on `channelId` that runs in the transaction `ctx` carries, whatever channel `ctx` is on. */
  async onChannel(ctx: RequestContext, channelId: ID): Promise<RequestContext> {
    const channel = await this.channels.findOne(ctx, channelId);
    if (channel === undefined) throw new OrderBuildRefusedError('provision', `channel ${String(channelId)} is gone`);
    return shareTransaction(ctx, await this.contexts.create({ apiType: 'admin', channelOrToken: channel }));
  }

  /**
   * Takes a row Vendure just created off the default channel, so it belongs to `ctx`'s store channel alone: Vendure
   * assigns every new row to the default channel too.
   */
  async keepOnStoreChannel<T extends ChannelAware & VendureEntity>(
    ctx: RequestContext,
    entityType: Type<T>,
    id: ID,
  ): Promise<void> {
    const defaultChannel = await this.channels.getDefaultChannel(ctx);
    if (ctx.channelId === defaultChannel.id) return;
    await this.channels.removeFromChannels(ctx, entityType, id, [defaultChannel.id]);
  }
}

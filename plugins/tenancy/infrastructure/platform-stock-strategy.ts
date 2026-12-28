import {
  type AvailableStock,
  BaseStockLocationStrategy,
  ChannelService,
  DefaultStockLocationStrategy,
  EntityNotFoundError,
  type ID,
  idsAreEqual,
  type Injector,
  type LocationWithQuantity,
  type OrderLine,
  ProductVariant,
  type RequestContext,
  type StockLevel,
  type StockLocation,
} from '@vendure/core';

const VARIANT_ON_CHANNEL_SQL =
  'SELECT 1 FROM "product_variant_channels_channel" WHERE "productVariantId" = $1 AND "channelId" = $2';

export class PlatformStockStrategy extends BaseStockLocationStrategy {
  private readonly oneLocation = new DefaultStockLocationStrategy();
  private channels!: ChannelService;

  override async init(injector: Injector): Promise<void> {
    await super.init(injector);
    await this.oneLocation.init(injector);
    this.channels = injector.get(ChannelService);
  }

  async getAvailableStock(ctx: RequestContext, variantId: ID, levels: StockLevel[]): Promise<AvailableStock> {
    if (!(await this.isVisible(ctx, variantId))) {
      throw new EntityNotFoundError('ProductVariant', variantId);
    }
    return this.oneLocation.getAvailableStock(ctx, variantId, levels);
  }

  forAllocation(
    ctx: RequestContext,
    locations: StockLocation[],
    line: OrderLine,
    quantity: number,
  ): Promise<LocationWithQuantity[]> {
    return this.oneLocation.forAllocation(ctx, locations, line, quantity);
  }

  private async isVisible(ctx: RequestContext, variantId: ID): Promise<boolean> {
    if (ctx.apiType === 'admin' && (await this.isOnDefaultChannel(ctx))) return true;
    return this.isOnChannel(ctx, variantId);
  }

  private async isOnDefaultChannel(ctx: RequestContext): Promise<boolean> {
    return idsAreEqual(ctx.channelId, (await this.channels.getDefaultChannel(ctx)).id);
  }

  private async isOnChannel(ctx: RequestContext, variantId: ID): Promise<boolean> {
    const found = await this.connection
      .getRepository(ctx, ProductVariant)
      .query<unknown[]>(VARIANT_ON_CHANNEL_SQL, [variantId, ctx.channelId]);
    return found.length > 0;
  }
}

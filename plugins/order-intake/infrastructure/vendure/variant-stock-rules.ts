import { Injectable } from '@nestjs/common';
import { GlobalSettingsService, type ProductVariant, type RequestContext } from '@vendure/core';

type TrackingField = Pick<ProductVariant, 'trackInventory'>;
type ThresholdFields = Pick<ProductVariant, 'useGlobalOutOfStockThreshold' | 'outOfStockThreshold'>;

/** Whether a variant's stock is counted, and whether it is sold when out, as Vendure decides them. */
@Injectable()
export class VariantStockRules {
  constructor(private readonly settings: GlobalSettingsService) {}

  async isCounted(ctx: RequestContext, { trackInventory }: TrackingField): Promise<boolean> {
    const tracking: string = trackInventory;
    // eslint-disable-next-line @typescript-eslint/no-deprecated -- Vendure 3.8.1 itself still decides by this setting
    return tracking === 'INHERIT' ? (await this.settings.getSettings(ctx)).trackInventory : tracking === 'TRUE';
  }

  async takesOrdersWhenOut(ctx: RequestContext, variant: ThresholdFields): Promise<boolean> {
    if (!variant.useGlobalOutOfStockThreshold) return variant.outOfStockThreshold < 0;
    // eslint-disable-next-line @typescript-eslint/no-deprecated -- Vendure 3.8.1 itself still decides by this setting
    return (await this.settings.getSettings(ctx)).outOfStockThreshold < 0;
  }
}

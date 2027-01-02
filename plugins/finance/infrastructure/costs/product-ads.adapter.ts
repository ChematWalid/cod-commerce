import { ProductAdIdsReader } from '@cod/plugin-order-intake';
import type { AdOfProductView, TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import type { ProductAds } from '../../domain/ports/ad-spends.port';

@Injectable()
export class ProductAdsAdapter implements ProductAds {
  constructor(private readonly ads: ProductAdIdsReader) {}

  isOf(scope: TenantScope, productId: string, adId: string): Promise<boolean> {
    return this.ads.isOf(scope, productId, adId);
  }

  async of(scope: TenantScope, productId: string, limit: number): Promise<readonly AdOfProductView[]> {
    return (await this.ads.of(scope, productId, limit)).map(({ adId, campaign }) => ({ adId, campaign }));
  }
}

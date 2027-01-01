import { ProductAdIdsReader } from '@cod/plugin-order-intake';
import type { TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import type { ProductAds } from '../../domain/ports/ad-spends.port';

@Injectable()
export class ProductAdsAdapter implements ProductAds {
  constructor(private readonly ads: ProductAdIdsReader) {}

  async has(scope: TenantScope, productId: string, adId: string): Promise<boolean> {
    return (await this.ads.of(scope, productId)).some((ad) => ad.adId === adId);
  }
}

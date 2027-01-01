import { ProductAdIdsReader } from '@cod/plugin-order-intake';
import type { AdOfProductView, TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import type { ProductAds } from '../../domain/ports/ad-spends.port';

@Injectable()
export class ProductAdsAdapter implements ProductAds {
  constructor(private readonly ads: ProductAdIdsReader) {}

  async of(scope: TenantScope, productId: string): Promise<readonly AdOfProductView[]> {
    return (await this.ads.of(scope, productId)).map(({ adId, campaign }) => ({ adId, campaign }));
  }
}

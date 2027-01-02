import type { TenantScope } from '@cod/shared';
import type { ViewFigures } from '../domain/view-figures';
import type { ReportRange, ReportSignals, Stores } from './report-ports';

export interface ViewReads {
  ofProducts(scope: TenantScope, range: ReportRange, isSpread: boolean): Promise<readonly ViewFigures[]>;
  ofWilayas(scope: TenantScope, range: ReportRange, productId: string): Promise<readonly ViewFigures[]>;
  ofAds(scope: TenantScope, range: ReportRange, productId: string): Promise<readonly ViewFigures[]>;
}

export interface ProductNames {
  of(scope: TenantScope, productIds: readonly string[]): Promise<ReadonlyMap<string, string>>;
}

export interface ProductAds {
  of(
    scope: TenantScope,
    productId: string,
  ): Promise<readonly { readonly adId: string; readonly campaign: string | null }[]>;
}

export interface ViewPorts {
  readonly views: ViewReads;
  readonly names: ProductNames;
  readonly ads: ProductAds;
  readonly stores: Stores;
  readonly signals: ReportSignals;
}

export interface ViewSight {
  readonly seesBuyPrices: boolean;
}

import type { TenantScope } from '@cod/shared';
import type { ViewFigures } from '../domain/view-figures';
import type { ReportRange, ReportRuns, Stores } from './report-ports';

export interface ViewReads {
  ofProducts(scope: TenantScope, range: ReportRange, isSpread: boolean): Promise<readonly ViewFigures[]>;
  ofWilayas(scope: TenantScope, range: ReportRange, productId: string): Promise<readonly ViewFigures[]>;
  ofAds(scope: TenantScope, range: ReportRange, productId: string): Promise<readonly ViewFigures[]>;
}

export interface ProductNames {
  of(scope: TenantScope, productIds: readonly string[]): Promise<ReadonlyMap<string, string>>;
}

export interface ViewPorts {
  readonly views: ViewReads;
  readonly names: ProductNames;
  readonly stores: Stores;
  readonly runs: ReportRuns;
}

export interface ViewSight {
  readonly seesBuyPrices: boolean;
}

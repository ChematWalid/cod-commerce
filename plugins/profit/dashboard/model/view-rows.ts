import type { AdProfitView, ProductProfitsView, ProductProfitView, ProfitSort, WilayaProfitView } from '@cod/shared';
import type { ProductPage } from './view-search';

export const SORT_IDS: Readonly<Record<ProfitSort, string>> = {
  collected: 'profit.sort-collected',
  profit: 'profit.sort-profit',
  'lowest-rate': 'profit.sort-lowest-rate',
};

export const PAGE_IDS: Readonly<Record<ProductPage, string>> = {
  wilayas: 'profit.see-wilayas',
  ads: 'profit.see-ads',
};

export type ListedProduct = ProductProfitView & { readonly id: string };
export type ListedWilaya = WilayaProfitView & { readonly id: string };
export type ListedAd = AdProfitView & { readonly id: string };

const UNKNOWN_PRODUCT = 'unknown';
const NO_AD = 'no-ad';

export const listedProductsOf = (rows: readonly ProductProfitView[]): readonly ListedProduct[] =>
  rows.map((row) => ({ ...row, id: row.productId ?? UNKNOWN_PRODUCT }));

export const listedWilayasOf = (rows: readonly WilayaProfitView[]): readonly ListedWilaya[] =>
  rows.map((row) => ({ ...row, id: row.wilayaCode }));

export const listedAdsOf = (rows: readonly AdProfitView[]): readonly ListedAd[] =>
  rows.map((row) => ({ ...row, id: row.adId === null ? NO_AD : `ad ${row.adId}` }));

export interface KnownProduct {
  readonly id: string;
  readonly name: string;
}

export const knownProductOf = ({ productId, name }: ProductProfitView): KnownProduct | undefined =>
  productId === null || name === null ? undefined : { id: productId, name };

interface Marked {
  readonly incomplete?: boolean;
}

interface PartsOfProduct {
  readonly rows: readonly Marked[];
  readonly withoutOrder?: Marked;
}

const anyIncomplete = (rows: readonly Marked[]): boolean => rows.some(({ incomplete = false }) => incomplete);

export const isAnyPartIncomplete = ({ rows, withoutOrder = {} }: PartsOfProduct): boolean =>
  anyIncomplete([...rows, withoutOrder]);

export const isAnyProductIncomplete = (pages: readonly ProductProfitsView[]): boolean =>
  pages.some(({ rows, tiedToNoProduct }) => anyIncomplete([...rows, tiedToNoProduct]));

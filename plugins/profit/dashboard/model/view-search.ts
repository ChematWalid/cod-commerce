import { PROFIT_SORTS, type ProfitSort, readUrlState, urlOneOf, urlParamsOf, type UrlReaders } from '@cod/shared';
import type { ReportAccess } from './access';
import { RANGE_READERS, type ReportParams, type ReportSearch, urlId } from './report-search';

interface SortedSearch extends ReportSearch {
  readonly sort?: ProfitSort;
}

export interface ProductsSearch extends SortedSearch {
  readonly view?: 'losing';
  readonly spread?: 'true';
}

export interface ProductSearch extends SortedSearch {
  readonly product?: string;
}

type Raw = Readonly<Record<string, unknown>>;
type Sight = Pick<ReportAccess, 'seesBuyPrices'>;

const SORTED_READERS: UrlReaders<SortedSearch> = { ...RANGE_READERS, sort: urlOneOf(PROFIT_SORTS) };
const PRODUCTS_READERS: UrlReaders<ProductsSearch> = {
  ...SORTED_READERS,
  view: urlOneOf(['losing']),
  spread: urlOneOf(['true']),
};
const PRODUCT_READERS: UrlReaders<ProductSearch> = { ...SORTED_READERS, product: urlId };

export const parseProductsSearch = (raw: Raw): ProductsSearch => readUrlState(PRODUCTS_READERS, raw);
export const parseProductSearch = (raw: Raw): ProductSearch => readUrlState(PRODUCT_READERS, raw);

const [FIRST_SORT] = PROFIT_SORTS;

export const sortsFor = ({ seesBuyPrices }: Sight): readonly ProfitSort[] =>
  PROFIT_SORTS.filter((sort) => seesBuyPrices || sort !== 'profit');

export const sortChosen = ({ sort = FIRST_SORT }: SortedSearch, sight: Sight): ProfitSort =>
  sortsFor(sight).includes(sort) ? sort : FIRST_SORT;

export const productsParamsOf = (search: ProductsSearch, range: ReportParams, sight: Sight): ReportParams => ({
  ...range,
  ...(sight.seesBuyPrices && urlParamsOf({ view: search.view, spread: search.spread })),
  sort: sortChosen(search, sight),
});

export const wilayasParamsOf = (search: ProductSearch, range: ReportParams, sight: Sight): ReportParams => ({
  ...range,
  sort: sortChosen(search, sight),
});

const PATHS = {
  report: '/finance',
  products: '/finance/products',
  wilayas: '/finance/wilayas',
  ads: '/finance/ads',
} as const;
export type ProfitPage = keyof typeof PATHS;
export type ProductPage = Extract<ProfitPage, 'wilayas' | 'ads'>;

export const linkTo = (page: ProfitPage, { days, from, to, store }: ReportSearch, product?: string) => ({
  to: PATHS[page],
  search: urlParamsOf({ days, from, to, store, product }),
});

import { readUrlState, urlDay, urlOneOf, urlParamsOf, type UrlReaders } from '@cod/shared';
import { COSTS_TABS, type CostsTab } from './access';

export interface CostsSearch {
  readonly tab?: CostsTab;
  readonly from?: string;
  readonly to?: string;
  readonly add?: 'cost';
}

const READERS: UrlReaders<CostsSearch> = {
  tab: urlOneOf(COSTS_TABS),
  from: urlDay,
  to: urlDay,
  add: urlOneOf(['cost']),
};

export const parseCostsSearch = (raw: Readonly<Record<string, unknown>>): CostsSearch => readUrlState(READERS, raw);

export const withCostsChange = (search: CostsSearch, change: Partial<CostsSearch>): CostsSearch => ({
  ...search,
  ...change,
});

export const dayParamsOf = ({ from, to }: CostsSearch): Record<string, string> => urlParamsOf({ from, to });

export const isDaysNarrowed = ({ from, to }: CostsSearch): boolean => from !== undefined || to !== undefined;

export const EVERY_DAY: Partial<CostsSearch> = { from: undefined, to: undefined };

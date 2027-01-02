import { OUTLOOK_WINDOWS, readUrlState, urlDay, urlOneOf, urlParamsOf, type UrlReaders } from '@cod/shared';
import { anId } from '../../model/finance-search';
import { COSTS_TABS, type CostsTab } from './access';

export const WITHOUT_WALLET = 'none';

export interface CostsSearch {
  readonly tab?: CostsTab;
  readonly from?: string;
  readonly to?: string;
  readonly add?: 'cost';
  readonly wallet?: typeof WITHOUT_WALLET;
  readonly due?: string;
  readonly cost?: string;
  readonly listFrom?: string;
  readonly listTo?: string;
}

const READERS: UrlReaders<CostsSearch> = {
  tab: urlOneOf(COSTS_TABS),
  from: urlDay,
  to: urlDay,
  add: urlOneOf(['cost']),
  wallet: urlOneOf([WITHOUT_WALLET]),
  due: urlOneOf(OUTLOOK_WINDOWS.map(String)),
  cost: anId,
  listFrom: urlDay,
  listTo: urlDay,
};

export const parseCostsSearch = (raw: Readonly<Record<string, unknown>>): CostsSearch => readUrlState(READERS, raw);

export const withCostsChange = (search: CostsSearch, change: Partial<CostsSearch>): CostsSearch => ({
  ...search,
  ...change,
});

export const dayParamsOf = ({ from, to }: CostsSearch): Record<string, string> => urlParamsOf({ from, to });

export const isDaysNarrowed = ({ from, to }: CostsSearch): boolean => from !== undefined || to !== undefined;

export const EVERY_DAY: Partial<CostsSearch> = { from: undefined, to: undefined };

export const entryParamsOf = ({ cost, ...days }: CostsSearch): Record<string, string> => ({
  ...dayParamsOf(days),
  ...urlParamsOf({ expenseId: cost }),
});

export const historyOf = ({ from, to }: CostsSearch, cost: string): Partial<CostsSearch> => ({
  ...EVERY_DAY,
  ...{ cost, listFrom: from, listTo: to },
});

export const allCostsOf = ({ cost, listFrom, listTo }: CostsSearch): Partial<CostsSearch> =>
  cost === undefined ? {} : { cost: undefined, from: listFrom, to: listTo, listFrom: undefined, listTo: undefined };

export const costParamsOf = ({ wallet, due }: CostsSearch): Record<string, string> =>
  urlParamsOf({ wallet, dueWithin: due });

export const areCostsNarrowed = (search: CostsSearch): boolean => Object.keys(costParamsOf(search)).length > 0;

export const EVERY_COST: Partial<CostsSearch> = { wallet: undefined, due: undefined };

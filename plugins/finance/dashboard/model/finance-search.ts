import {
  COMPENSATION_STATES,
  type CompensationState,
  LEDGER_DIRECTIONS,
  LEDGER_TYPES,
  type LedgerDirection,
  type LedgerType,
  OUTLOOK_WINDOWS,
  REFUND_STATES,
  type RefundState,
  readUrlState,
  urlDay,
  urlMatching,
  urlOneOf,
  urlParamsOf,
  type UrlReaders,
} from '@cod/shared';
import { FINANCE_TABS, type FinanceTab } from './access';

export interface FinanceSearch {
  readonly tab?: FinanceTab;
  readonly days?: string;
  readonly wallet?: string;
  readonly type?: LedgerType;
  readonly direction?: LedgerDirection;
  readonly from?: string;
  readonly to?: string;
  readonly carrier?: string;
  readonly refunds?: RefundState;
  readonly lost?: CompensationState;
  readonly parcel?: string;
}

export const anId = urlMatching(/^[1-9]\d{0,18}$/);

const READERS: UrlReaders<FinanceSearch> = {
  tab: urlOneOf(FINANCE_TABS),
  days: urlOneOf(OUTLOOK_WINDOWS.map(String)),
  wallet: anId,
  type: urlOneOf(LEDGER_TYPES),
  direction: urlOneOf(LEDGER_DIRECTIONS),
  from: urlDay,
  to: urlDay,
  carrier: anId,
  refunds: urlOneOf(REFUND_STATES),
  lost: urlOneOf(COMPENSATION_STATES),
  parcel: anId,
};

export const parseFinanceSearch = (raw: Readonly<Record<string, unknown>>): FinanceSearch => readUrlState(READERS, raw);

export const withChange = (search: FinanceSearch, change: Partial<FinanceSearch>): FinanceSearch => ({
  ...search,
  ...change,
});

export const ledgerParamsOf = ({ wallet, type, direction, from, to }: FinanceSearch): Record<string, string> =>
  urlParamsOf({ walletIds: wallet, types: type, direction, from, to });

export const isNarrowed = (search: FinanceSearch): boolean => Object.keys(ledgerParamsOf(search)).length > 0;

export const NO_LEDGER_FILTERS: Partial<FinanceSearch> = {
  ...{ wallet: undefined, type: undefined, direction: undefined, from: undefined, to: undefined },
};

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
}

type Reader<V> = (text: string) => V | undefined;
type Readers = { readonly [K in keyof FinanceSearch]-?: Reader<NonNullable<FinanceSearch[K]>> };

const oneOf =
  <V extends string>(values: readonly V[]): Reader<V> =>
  (text) =>
    values.find((value) => value === text);
const matching =
  (pattern: RegExp): Reader<string> =>
  (text) =>
    pattern.test(text) ? text : undefined;

const anId = matching(/^[1-9]\d{0,18}$/);
const aDay = matching(/^\d{4}-\d{2}-\d{2}$/);

const READERS: Readers = {
  tab: oneOf(FINANCE_TABS),
  days: oneOf(OUTLOOK_WINDOWS.map(String)),
  wallet: anId,
  type: oneOf(LEDGER_TYPES),
  direction: oneOf(LEDGER_DIRECTIONS),
  from: aDay,
  to: aDay,
  carrier: anId,
  refunds: oneOf(REFUND_STATES),
  lost: oneOf(COMPENSATION_STATES),
};

export const paramsOf = (state: object): Record<string, string> =>
  Object.fromEntries(
    Object.entries(state).flatMap(([key, value]: [string, unknown]) =>
      typeof value === 'string' && value !== '' ? [[key, value]] : [],
    ),
  );

export function parseFinanceSearch(raw: Readonly<Record<string, unknown>>): FinanceSearch {
  const read = Object.entries<Reader<string>>(READERS).map(([key, reader]) => {
    const value = raw[key];
    const isText = typeof value === 'string' || typeof value === 'number';
    return [key, isText ? reader(String(value)) : undefined] as const;
  });
  return paramsOf(Object.fromEntries(read));
}

export const ledgerParamsOf = ({ wallet, type, direction, from, to }: FinanceSearch): Record<string, string> =>
  paramsOf({ walletIds: wallet, types: type, direction, from, to });

export const isNarrowed = (search: FinanceSearch): boolean => Object.keys(ledgerParamsOf(search)).length > 0;

export const NO_LEDGER_FILTERS: Partial<FinanceSearch> = {
  ...{ wallet: undefined, type: undefined, direction: undefined, from: undefined, to: undefined },
};

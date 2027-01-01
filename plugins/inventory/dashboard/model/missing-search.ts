import { MISSING_KINDS, type MissingCarrierAccount, type MissingKind, NO_CARRIER_ACCOUNT } from '@cod/shared';
import {
  ALL_STORES,
  anId,
  anyText,
  oneOf,
  type PagePosition,
  paramsOf,
  readUrl,
  type StoresChoice,
  type UrlReaders,
} from './url-state';

export interface MissingSearch extends PagePosition {
  readonly kind?: MissingKind;
  readonly carrier?: string;
  readonly stores?: StoresChoice;
}

const READERS: UrlReaders<MissingSearch> = {
  kind: oneOf(MISSING_KINDS),
  carrier: (text) => (text === NO_CARRIER_ACCOUNT ? text : anId(text)),
  stores: oneOf([ALL_STORES]),
  after: anyText,
  before: anyText,
};

export const parseMissingSearch = (raw: Readonly<Record<string, unknown>>): MissingSearch => readUrl(READERS, raw);

export const kindOf = ({ kind }: MissingSearch): MissingKind => kind ?? 'missing';

export const carrierOf = (account: MissingCarrierAccount | null): string => account?.id ?? NO_CARRIER_ACCOUNT;

export const missingParamsOf = (search: MissingSearch, storeIds: string): Record<string, string> =>
  paramsOf({
    kind: kindOf(search),
    carrierAccountId: search.carrier,
    after: search.after,
    before: search.before,
    storeIds,
  });

export const NO_FILTERS: Partial<MissingSearch> = { carrier: undefined };

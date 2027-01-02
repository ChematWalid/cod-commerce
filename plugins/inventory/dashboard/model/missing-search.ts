import {
  MISSING_KINDS,
  type MissingCarrierAccount,
  type MissingKind,
  NO_CARRIER_ACCOUNT,
  readUrlState,
  urlOneOf,
  urlParamsOf,
  type UrlReaders,
} from '@cod/shared';
import { ALL_STORES, anId, anyText, type PagePosition, type StoresChoice } from './url-state';

export interface MissingSearch extends PagePosition {
  readonly kind?: MissingKind;
  readonly carrier?: string;
  readonly stores?: StoresChoice;
}

const READERS: UrlReaders<MissingSearch> = {
  kind: urlOneOf(MISSING_KINDS),
  carrier: (text) => (text === NO_CARRIER_ACCOUNT ? text : anId(text)),
  stores: urlOneOf([ALL_STORES]),
  after: anyText,
  before: anyText,
};

export const parseMissingSearch = (raw: Readonly<Record<string, unknown>>): MissingSearch => readUrlState(READERS, raw);

export const kindOf = ({ kind }: MissingSearch): MissingKind => kind ?? 'missing';

export const carrierOf = (account: MissingCarrierAccount | null): string => account?.id ?? NO_CARRIER_ACCOUNT;

export const missingParamsOf = (search: MissingSearch, openStoreId: string | undefined): Record<string, string> =>
  urlParamsOf({
    kind: kindOf(search),
    carrierAccountId: search.carrier,
    after: search.after,
    before: search.before,
    storeIds: search.stores === ALL_STORES ? undefined : openStoreId,
  });

export const NO_FILTERS: Partial<MissingSearch> = { carrier: undefined };

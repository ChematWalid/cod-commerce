import {
  BUYER_PHONE_FORMAT,
  type CustomerFilter,
  type CustomerListItemView,
  type CustomerSort,
  maskPhone,
  type SpamBlockReason,
  type StoreId,
} from '@cod/shared';
import type { BuyerContact } from './customer-row';
import type { DayRange } from './local-day';

/** A `cod_customer` row as the read side sees it (D4700). */
export interface CustomerRecord {
  readonly id: string;
  readonly phoneE164: string;
  readonly name: string | null;
  readonly wilayaCode: string | null;
  readonly communeOns: number | null;
  readonly ordersCount: number;
  readonly inProgressCount: number;
  readonly deliveredCount: number;
  readonly returnedCount: number;
  readonly canceledCount: number;
  readonly spent: number;
  readonly firstOrderAt: Date | null;
  readonly lastOrderAt: Date | null;
  readonly lastReturnedAt: Date | null;
  readonly storeIds: readonly string[];
  readonly internalNote: string;
  readonly isBanned: boolean;
  readonly banReason: SpamBlockReason | null;
  readonly bannedAt: Date | null;
}

/** Which customers a list or export reads, and in which order. */
export interface CustomerQuery {
  /** The filter without its search, which {@link searchOf} splits, and its days, which `lastOrder` bounds. */
  readonly filter: Omit<CustomerFilter, 'search' | 'lastOrderFrom' | 'lastOrderTo'>;
  /** The last order's range, the picked days read in the business's zone (D4719). */
  readonly lastOrder: DayRange;
  /** The stores a customer must have ordered in (D4710); null for every customer of the business. */
  readonly reachStores: readonly StoreId[] | null;
  /** Digits of the phone, matched anywhere in it. */
  readonly phoneDigits: string | null;
  /** Text matched anywhere in the name, letter case ignored. */
  readonly nameText: string | null;
  readonly sort: CustomerSort;
  readonly order: 'asc' | 'desc';
}

const DIGIT = /\d/u;
/** Text that can only be a phone: digits, spaces and the signs a number is written with. */
const PHONE_TEXT = /^[\d\s+().-]+$/u;
const NOT_DIGIT = /\D/gu;

/**
 * A search that can only be a phone number (see {@link isPhoneText}) is a phone search, else a name search, so
 * `Store 2` finds names and never reads as the digit 2. A national number loses its trunk prefix, so
 * `0555 12` finds `+213555 12…`.
 */
export function searchOf(search: string | undefined): Pick<CustomerQuery, 'phoneDigits' | 'nameText'> {
  if (search === undefined) return { phoneDigits: null, nameText: null };
  if (!isPhoneText(search)) return { phoneDigits: null, nameText: search };
  const digits = search.replace(NOT_DIGIT, '');
  const { trunkPrefix } = BUYER_PHONE_FORMAT;
  return { phoneDigits: digits.startsWith(trunkPrefix) ? digits.slice(trunkPrefix.length) : digits, nameText: null };
}

/** True when `search` is a phone search by its text alone (`0661 12`, `+213 5`), not a name that holds a digit (`Store 2`). */
export const isPhoneText = (search: string | undefined): boolean =>
  search !== undefined && DIGIT.test(search) && PHONE_TEXT.test(search);

/**
 * `records` with the contact of each one's latest order in the viewer's stores (D4722): the row holds the latest
 * order's contact business-wide, which a store-limited viewer must not see; a record without an order there gets none.
 */
export function withContacts(records: readonly CustomerRecord[], contacts: readonly BuyerContact[]): CustomerRecord[] {
  const byPhone = new Map(contacts.map((contact) => [contact.phoneE164, contact]));
  return records.map((record) => {
    const contact = byPhone.get(record.phoneE164);
    return {
      ...record,
      name: contact?.name ?? null,
      wilayaCode: contact?.wilayaCode ?? null,
      communeOns: contact?.communeOns ?? null,
    };
  });
}

/** The phone as the caller may see it (D4703). */
export const phoneFor = (phoneE164: string, seesPhone: boolean): string =>
  seesPhone ? phoneE164 : maskPhone(phoneE164);

/** What the caller may see of a record: the full phone (D4703) and the ban standing (D4718). */
export interface CustomerSight {
  readonly phone: boolean;
  readonly standing: boolean;
}

/** A list row of `record`, the standing omitted unless the caller may see it. */
export function listItemOf(record: CustomerRecord, sees: CustomerSight): CustomerListItemView {
  return {
    id: record.id,
    name: record.name,
    phone: phoneFor(record.phoneE164, sees.phone),
    wilayaCode: record.wilayaCode,
    communeOns: record.communeOns,
    ordersCount: record.ordersCount,
    deliveredCount: record.deliveredCount,
    returnedCount: record.returnedCount,
    spent: record.spent,
    lastOrderAt: record.lastOrderAt?.toISOString() ?? null,
    ...(sees.standing ? { isBanned: record.isBanned } : {}),
  };
}

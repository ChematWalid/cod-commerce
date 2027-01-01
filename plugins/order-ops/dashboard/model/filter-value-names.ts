import type { OrderListQuery } from '@cod/shared';
import type { FilterChip, MemberOption, ValueNamer } from './order-filters';
import { removalOf } from './order-filters';
import { DELIVERY_LABEL_IDS } from './order-row-view';
import { STATUS_LABEL_IDS } from './status-pill';

/** What a chip can look a filter value up in; a source that could not be read is `undefined`. */
export interface NameSources {
  /** Translates a catalogue id. */
  readonly text: (id: string) => string;
  readonly customStatuses: ReadonlyMap<string, string>;
  readonly wilayas: ReadonlyMap<string, string>;
  readonly offers: readonly { readonly id: string; readonly title: string }[] | undefined;
  readonly members: readonly MemberOption[] | undefined;
  /** The title of the product the filter names. */
  readonly productTitle: string | undefined;
}

/** The catalogue id of each built-in choice, by the filter it belongs to. */
const FIXED_VALUE_IDS: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  assignee: { me: 'order-ops.assignee-me', none: 'order-ops.assignee-none' },
  duplicates: { only: 'order-ops.duplicates-only', hide: 'order-ops.duplicates-hide' },
  stock: { short: 'order-ops.stock-short' },
  parcel: { 'in-doubt': 'order-ops.parcel-filter-in-doubt' },
  hasDiscount: { true: 'order-ops.discount-yes', false: 'order-ops.discount-no' },
  statuses: STATUS_LABEL_IDS,
  deliveryType: DELIVERY_LABEL_IDS,
};

const LOOKUPS: Readonly<Record<string, (sources: NameSources, value: string) => string | undefined>> = {
  customStatusId: (sources, value) => sources.customStatuses.get(value),
  wilayaCodes: (sources, value) => sources.wilayas.get(value),
  offerId: (sources, value) => sources.offers?.find((offer) => offer.id === value)?.title,
  productId: (sources) => sources.productTitle,
  assignee: (sources, value) => {
    const member = sources.members?.find((entry) => entry.administratorId === value);
    return member?.name ?? member?.email;
  },
};

/**
 * Words a filter value for its chip: a built-in choice from the catalogue, else the name its source knows. A value
 * nothing can name (an unreadable source, a deleted offer) is shown as it is.
 */
export const valueNamerOf =
  (sources: NameSources): ValueNamer =>
  (field, value) => {
    const fixedId = FIXED_VALUE_IDS[field]?.[value];
    return fixedId === undefined ? (LOOKUPS[field]?.(sources, value) ?? value) : sources.text(fixedId);
  };

/** The change that removes every chip at once: the filters go, the search and the tab stay. */
export const clearOf = (chips: readonly FilterChip[]): Partial<OrderListQuery> =>
  chips.reduce<Partial<OrderListQuery>>((change, chip) => ({ ...change, ...removalOf(chip) }), {});

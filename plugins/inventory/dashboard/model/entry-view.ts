import {
  isolateLtr,
  type StockEntryShipment,
  type StockEntryView,
  type StockReason,
  type StockStatus,
  type Words,
} from '@cod/shared';

export const REASON_LABEL_IDS: Readonly<Record<StockReason, string>> = {
  received: 'inventory.reason-received',
  correction: 'inventory.reason-correction',
  stock_count: 'inventory.reason-stock-count',
  damaged: 'inventory.reason-damaged',
  theft_or_loss: 'inventory.reason-theft-or-loss',
  promotion_or_gift: 'inventory.reason-promotion-or-gift',
  order_dispatched: 'inventory.reason-order-dispatched',
  dispatch_cancelled: 'inventory.reason-dispatch-cancelled',
  return_restocked: 'inventory.reason-return-restocked',
  return_damaged: 'inventory.reason-return-damaged',
  return_missing: 'inventory.reason-return-missing',
  return_reversed: 'inventory.reason-return-reversed',
  price_change: 'inventory.reason-price-change',
  parcel_lost: 'inventory.reason-parcel-lost',
  parcel_lost_reversed: 'inventory.reason-parcel-lost-reversed',
  missing_found: 'inventory.reason-missing-found',
  missing_damaged: 'inventory.reason-missing-damaged',
  missing_written_off: 'inventory.reason-missing-written-off',
  transfer: 'inventory.reason-transfer',
  moved_to_option: 'inventory.reason-moved-to-option',
  entry_corrected: 'inventory.reason-entry-corrected',
  found_after_count: 'inventory.reason-found-after-count',
};

export const reasonLabelIdOf = ({ reason, direction }: Pick<StockEntryView, 'reason' | 'direction'>): string =>
  reason === 'missing_written_off' && direction === 'in'
    ? 'inventory.reason-write-off-undone'
    : REASON_LABEL_IDS[reason];

export const otherOptionIdOf = ({ direction }: Pick<StockEntryView, 'direction'>): string =>
  direction === 'in' ? 'inventory.entry-from-option' : 'inventory.entry-to-option';

export const STATUS_LABEL_IDS: Readonly<Record<StockStatus, string>> = {
  low: 'inventory.status-low',
  out: 'inventory.status-out',
  'at-carrier': 'inventory.status-at-carrier',
  damaged: 'inventory.status-damaged',
};

export const BUCKET_LABEL_IDS: Readonly<Record<StockEntryView['bucket'], string>> = {
  shelf: 'inventory.bucket-shelf',
  damaged: 'inventory.bucket-damaged',
  carrier: 'inventory.bucket-carrier',
};

const SIGNS: Readonly<Record<StockEntryView['direction'], string>> = { in: '+', out: '−', none: '' };

export const signOf = ({ direction }: Pick<StockEntryView, 'direction'>): string => SIGNS[direction];

export function countedWordsOf({ order, units, isCounted }: StockEntryShipment): Words {
  const values = { count: units, counted: isCounted ? 'yes' : 'no' };
  const orderNumber = order?.orderNumber ?? null;
  return orderNumber === null
    ? { id: 'inventory.entry-counted-shipment-unnamed', values }
    : { id: 'inventory.entry-counted-shipment', values: { ...values, order: isolateLtr(orderNumber) } };
}

export type EntryChange =
  | { readonly kind: 'units'; readonly quantity: number }
  | { readonly kind: 'price'; readonly from: number | null; readonly to: number }
  | { readonly kind: 'words'; readonly words: Words };

const inWords = (id: string): EntryChange => ({ kind: 'words', words: { id } });

export function changeOf({ kind, quantity, price, previousPrice }: StockEntryView): EntryChange {
  if (kind === 'shelf-unchanged') return inWords('inventory.entry-shelf-unchanged');
  if (kind === 'counted-since') return inWords('inventory.entry-counted-since');
  if (kind === 'counted-none') return inWords('inventory.entry-counted-none');
  if (kind === 'counted') return inWords('inventory.entry-counted');
  if (kind === 'price') {
    return typeof price === 'number'
      ? { kind: 'price', from: previousPrice ?? null, to: price }
      : inWords('inventory.entry-price-changed');
  }
  return quantity === null ? inWords('inventory.entry-units-unknown') : { kind: 'units', quantity };
}

export const authorOf = ({ member }: Pick<StockEntryView, 'member'>): string | Words => {
  if (member === null) return { id: 'inventory.by-system' };
  return member.name ?? { id: 'inventory.by-outsider' };
};

import { BUSINESS_TIME_ZONE, dayOf, formatDzd } from '@cod/shared';
import texts from './label-texts.json';

/** What a parcel's label says. Buyer values are `cod_order`'s, edits included (issue 509). */
export interface ParcelLabel {
  readonly carrier: string;
  readonly orderNumber: string;
  readonly orderedAt: Date;
  readonly trackingNumber: string;
  readonly recipient: string;
  /** As dialled in the country. */
  readonly phone: string;
  readonly wilaya: string;
  readonly commune: string;
  readonly address: string | null;
  /** Cash to collect, whole DZD. */
  readonly collect: number;
  readonly openingAllowed: boolean;
  readonly items: readonly { readonly label: string | null; readonly quantity: number }[];
}

/** The boxes of a label that have a heading. */
export type LabelField = keyof typeof texts.headings;

/** Each box's heading, in the two languages couriers read. Data. */
export const LABEL_HEADINGS: Readonly<Record<LabelField, { readonly fr: string; readonly ar: string }>> =
  texts.headings;

/** What the page says that stands in for a carrier's label we could not print. */
export const UNPRINTABLE_LABEL: { readonly fr: string; readonly ar: string } = texts.unprintable;

/** The line that ends a list of items too long for the label: the packer must know some are missing. */
export const moreItemsOf = (count: number): string =>
  (count === 1 ? texts.moreItemsOne : texts.moreItems).replaceAll('{count}', String(count));

/** What each box says; a line per item. */
export function labelTextsOf(label: ParcelLabel): Record<LabelField, string> {
  return {
    carrier: label.carrier,
    orderNumber: label.orderNumber,
    date: dayOf(label.orderedAt, BUSINESS_TIME_ZONE),
    recipient: label.recipient,
    phone: label.phone,
    place: `${label.wilaya} / ${label.commune}`,
    address: label.address ?? texts.none,
    collect: formatDzd('fr', label.collect),
    opening: label.openingAllowed ? texts.openingAllowed : texts.openingRefused,
    items: label.items
      .map((item) => `${String(item.quantity)} × ${(item.label ?? texts.unnamedItem).replace(/\s+/g, ' ')}`)
      .join('\n'),
  };
}

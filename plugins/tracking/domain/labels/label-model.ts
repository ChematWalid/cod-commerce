import { BUSINESS_TIME_ZONE, dayOf, formatDzd, hasPackedGoods } from '@cod/shared';
import texts from './label-texts.json';

export interface LabelGoods {
  readonly label: string | null;
  readonly quantity: number;
}

export interface LabelItem extends LabelGoods {
  readonly components: readonly LabelGoods[];
}

interface Refusable {
  /** Units the buyer refused, of all the packs together for a packed product; absent when none was. */
  readonly refusedQuantity?: number;
}

export interface OrderedItem extends LabelGoods, Refusable {
  readonly components: readonly (LabelGoods & Refusable)[];
}

const keptGoodsOf = ({ label, quantity, refusedQuantity = 0 }: LabelGoods & Refusable): LabelGoods => ({
  label,
  quantity: quantity - refusedQuantity,
});

const isPartOfPack = ({ components }: OrderedItem): boolean =>
  components.some(({ refusedQuantity = 0 }) => refusedQuantity > 0);

/** The goods the buyer kept; a pack they kept a part of is listed as the products kept of it. */
export const keptItemsOf = (items: readonly OrderedItem[]): LabelItem[] =>
  items
    .flatMap((item) =>
      isPartOfPack(item)
        ? item.components.map((packed) => ({ ...keptGoodsOf(packed), components: [] }))
        : [{ ...keptGoodsOf(item), components: item.components.map(keptGoodsOf) }],
    )
    .filter(({ quantity }) => quantity > 0);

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
  readonly items: readonly LabelItem[];
}

/** The boxes of a label that have a heading. */
export type LabelField = keyof typeof texts.headings;

/** Each box's heading, in the two languages couriers read. Data. */
export const LABEL_HEADINGS: Readonly<Record<LabelField, { readonly fr: string; readonly ar: string }>> =
  texts.headings;

/** What the page says that stands in for a carrier's label we could not print. */
export const UNPRINTABLE_LABEL: { readonly fr: string; readonly ar: string } = texts.unprintable;

export const moreTextOf = (count: number): string =>
  (count === 1 ? texts.moreItemsOne : texts.moreItems).replaceAll('{count}', String(count));

interface ItemLine {
  readonly text: string;
  readonly isPackName: boolean;
}

const goodsLineOf = ({ label, quantity }: LabelGoods): string =>
  `${String(quantity)} × ${(label ?? texts.unnamedItem).replace(/\s+/g, ' ')}`;

const packNameOf = (pack: LabelItem): string =>
  pack.quantity > 1 ? `${goodsLineOf(pack)} (${texts.perPack})` : goodsLineOf(pack);

const inOnePackOf = ({ quantity: packs, components }: LabelItem): LabelGoods[] =>
  components.map(({ label, quantity }) => ({ label, quantity: quantity / packs }));

const itemLinesOf = ({ items }: Pick<ParcelLabel, 'items'>): ItemLine[] =>
  items.flatMap((item) =>
    hasPackedGoods(item)
      ? [
          { text: packNameOf(item), isPackName: true },
          ...inOnePackOf(item).map((packed) => ({ text: `- ${goodsLineOf(packed)}`, isPackName: false })),
        ]
      : [{ text: goodsLineOf(item), isPackName: false }],
  );

export const moreItemsOf = (label: ParcelLabel, hiddenLines: number): string =>
  moreTextOf(
    itemLinesOf(label)
      .slice(-hiddenLines)
      .filter(({ isPackName }) => !isPackName).length,
  );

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
    items: itemLinesOf(label)
      .map(({ text }) => text)
      .join('\n'),
  };
}

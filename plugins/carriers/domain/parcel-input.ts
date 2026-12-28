import { createHash } from 'node:crypto';
import { byCoreId, type ParcelInput, type ParcelRef } from '@cod/shared';
import { PARCEL_TEXTS } from './parcel-texts';
import type { CarrierAccountRecord } from './ports/account-store.port';
import type { DispatchGoods, DispatchOrderFacts, DispatchOrderItem, ProductFacts } from './ports/dispatch-orders.port';
import type { ReturnedGood } from './ports/returned-goods.port';

/** What only an exchange parcel is built from. */
export interface ExchangeSources {
  /** The delivered parcel it gives back. */
  readonly parcel: ParcelRef;
  readonly returned: readonly ReturnedGood[];
  /** The new goods after discounts, whole DZD, without delivery. */
  readonly goodsValue: number;
}

/** What one parcel is built from, all of it read when the carrier is called, never when the dispatch was asked. */
export interface ParcelSources {
  readonly reference: string;
  readonly order: DispatchOrderFacts;
  readonly account: Pick<CarrierAccountRecord, 'openingAllowed' | 'writeOpeningNote'>;
  /** By product id; a product missing here is gone, so nobody allowed opening it. */
  readonly products: ReadonlyMap<string, ProductFacts>;
  /** Null for an ordinary order, and never for an exchange. */
  readonly exchange: ExchangeSources | null;
}

/** The opening line first, when the account writes it, then the buyer's own note (D5107). */
function noteOf({ order, account }: ParcelSources, openingAllowed: boolean): string {
  const opening = openingAllowed ? PARCEL_TEXTS.openingAllowed : PARCEL_TEXTS.openingRefused;
  return [account.writeOpeningNote ? opening : '', order.buyerNote ?? ''].filter((part) => part !== '').join('. ');
}

export const linesAndPackedGoodsOf = ({ items }: Pick<DispatchOrderFacts, 'items'>): readonly DispatchGoods[] =>
  items.flatMap((line) => [line, ...line.components]);

const goodsToPackOf = (line: DispatchOrderItem): readonly DispatchGoods[] =>
  line.components.length === 0
    ? [line]
    : [...line.components].sort((left, right) => byCoreId(left.variantId, right.variantId));

/** The name a parcel carries for a line's goods. */
const labelOf = (label: string | null, facts: ProductFacts | undefined): string =>
  facts?.nameInDelivery ?? label ?? PARCEL_TEXTS.unnamedItem;

/** An ordinary parcel has `exchangeOf` null and neither other member, so its hash is what it always was. */
function exchangeMembersOf({ exchange, products }: ParcelSources) {
  if (exchange === null) return { exchangeOf: null };
  const goods = exchange.returned.map(({ productId, label, quantity }) => {
    const facts = productId === null ? undefined : products.get(productId);
    return `${labelOf(label, facts)} x${String(quantity)}`;
  });
  return { exchangeOf: exchange.parcel, exchangeGoods: goods.join(', '), goodsValue: exchange.goodsValue };
}

/** What the carrier is asked to carry. */
export function parcelInputOf(sources: ParcelSources): ParcelInput {
  const { reference, order, account, products } = sources;
  const factsOf = ({ productId }: DispatchGoods) => (productId === null ? undefined : products.get(productId));
  // One refusal is enough to protect a sealed product (D5107).
  const openingAllowed =
    account.openingAllowed &&
    linesAndPackedGoodsOf(order).every((goods) => factsOf(goods)?.allowParcelOpening === true);
  const weights = order.items.map((line) => (factsOf(line)?.weightGrams ?? NaN) * line.quantity);
  const weight = weights.reduce((sum, grams) => sum + grams, 0);
  return {
    reference,
    orderNumber: order.orderNumber ?? order.id,
    storeId: order.storeId,
    recipient: order.recipient,
    deliveryType: order.deliveryType,
    collect: order.collect,
    note: noteOf(sources, openingAllowed),
    openingAllowed,
    items: order.items.flatMap(goodsToPackOf).map((goods) => ({
      variantId: goods.variantId,
      label: labelOf(goods.label, factsOf(goods)),
      quantity: goods.quantity,
    })),
    // A partly known weight would understate the parcel, so it is all or nothing.
    weightGrams: Number.isNaN(weight) ? null : weight,
    ...exchangeMembersOf(sources),
  };
}

/** Tells one version of an order from another, so a parcel found later is known to be this one (B1). */
export const hashOf = (input: ParcelInput): string => createHash('sha256').update(JSON.stringify(input)).digest('hex');

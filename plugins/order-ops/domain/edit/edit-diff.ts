import { type CartLineFacts, cartLineKeyOf, type DashboardOrderClient, type ShippingPriceSource } from '@cod/shared';
import type { OrderEventPayload } from '../ports/order-event-store.port';

/** The buyer and delivery of an order as an edit compares them; their values never reach the timeline (D4309). */
export interface EditBuyer {
  readonly customerName: string;
  readonly phoneE164: string;
  readonly wilayaCode: DashboardOrderClient['wilayaCode'];
  readonly communeOns: string;
  readonly address: string | null;
  readonly deliveryType: 'home' | 'stopdesk';
  readonly buyerNote: string | null;
}

/** The buyer a merchant's form sends, as an edit compares it. */
export const buyerOf = (client: DashboardOrderClient): EditBuyer => ({
  customerName: client.name,
  phoneE164: client.phone,
  wilayaCode: client.wilayaCode,
  communeOns: client.communeOns,
  address: client.address ?? null,
  deliveryType: client.deliveryType,
  buyerNote: client.note ?? null,
});

/** One side of an edit's audit diff: money in whole DZD, units per variant. */
export interface EditSnapshot {
  readonly total: number;
  readonly shipping: number;
  readonly shippingSource: ShippingPriceSource;
  readonly quantities: ReadonlyMap<string, number>;
  /** The packs whose contents are recorded, one line per content. */
  readonly packs: readonly CartLineFacts[];
  readonly buyer: EditBuyer;
}

/** The i18n ids of what an edit changes (D4309): field names the dashboard translates, never prose or values. */
export const EDIT_FIELDS = {
  items: 'items',
  customerName: 'customerName',
  phone: 'phone',
  wilaya: 'wilayaCode',
  commune: 'communeOns',
  address: 'address',
  deliveryType: 'deliveryType',
  note: 'note',
  shippingSource: 'shippingPriceSource',
  shipping: 'shipping',
  total: 'total',
  /** A manual discount added or removed (D4303); the row's own amount is not in the diff, only the new sum. */
  manualDiscount: 'manualDiscount',
} as const;

const BUYER_FIELDS: readonly (readonly [keyof EditBuyer, string])[] = [
  ['customerName', EDIT_FIELDS.customerName],
  ['phoneE164', EDIT_FIELDS.phone],
  ['wilayaCode', EDIT_FIELDS.wilaya],
  ['communeOns', EDIT_FIELDS.commune],
  ['address', EDIT_FIELDS.address],
  ['deliveryType', EDIT_FIELDS.deliveryType],
  ['buyerNote', EDIT_FIELDS.note],
];

/** `"<variantId>:<before>:<after>"` for each variant whose units change, in variant order of both sides. */
export function qtyChangesOf(before: ReadonlyMap<string, number>, after: ReadonlyMap<string, number>): string[] {
  const variants = [...new Set([...before.keys(), ...after.keys()])];
  return variants.flatMap((variantId) => {
    const [from, to] = [before.get(variantId) ?? 0, after.get(variantId) ?? 0];
    return from === to ? [] : [`${variantId}:${String(from)}:${String(to)}`];
  });
}

const packUnitsOf = (packs: readonly CartLineFacts[]): ReadonlyMap<string, number> =>
  new Map(packs.map((pack) => [cartLineKeyOf(pack), pack.quantity]));

/** The packs of which some contents gain more units than the pack itself does: another choice was made (D6704). */
export function contentsChangedOf(before: EditSnapshot, after: EditSnapshot): string[] {
  const held = packUnitsOf(before.packs);
  const gained = new Map<string, number>();
  for (const pack of after.packs) {
    const rise = Math.max(0, pack.quantity - (held.get(cartLineKeyOf(pack)) ?? 0));
    gained.set(pack.variantId, (gained.get(pack.variantId) ?? 0) + rise);
  }
  const added = (variantId: string) =>
    Math.max(0, (after.quantities.get(variantId) ?? 0) - (before.quantities.get(variantId) ?? 0));
  return [...gained].flatMap(([variantId, units]) => (units > added(variantId) ? [variantId] : []));
}

/** The fields `after` changes from `before`, in {@link EDIT_FIELDS} order; unchanged ones are left out. */
export function changedFieldsOf(before: EditSnapshot, after: EditSnapshot): string[] {
  const fields: string[] = [];
  const changesItems =
    qtyChangesOf(before.quantities, after.quantities).length > 0 ||
    qtyChangesOf(packUnitsOf(before.packs), packUnitsOf(after.packs)).length > 0;
  if (changesItems) fields.push(EDIT_FIELDS.items);
  for (const [key, field] of BUYER_FIELDS) if (before.buyer[key] !== after.buyer[key]) fields.push(field);
  if (before.shippingSource !== after.shippingSource) fields.push(EDIT_FIELDS.shippingSource);
  if (before.shipping !== after.shipping) fields.push(EDIT_FIELDS.shipping);
  if (before.total !== after.total) fields.push(EDIT_FIELDS.total);
  return fields;
}

/** An edit's timeline facts: the changed field names and a flat payload of numbers and ids (D4309). */
export interface EditDiff {
  readonly changedFields: readonly string[];
  readonly payload: OrderEventPayload;
}

/** The audit diff of an edit from `before` to `after`, with the manual discounts the new total already takes off. */
export function buildEditDiff(before: EditSnapshot, after: EditSnapshot, manualDiscount: number): EditDiff {
  const changedFields = changedFieldsOf(before, after);
  return {
    changedFields,
    payload: {
      changedFields,
      totalBefore: before.total,
      totalAfter: after.total,
      shippingBefore: before.shipping,
      shippingAfter: after.shipping,
      shippingSource: after.shippingSource,
      manualDiscount,
      qtyChanges: qtyChangesOf(before.quantities, after.quantities),
      contentsChanged: contentsChangedOf(before, after),
    },
  };
}

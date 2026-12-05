import type { OrderContactInput, OrderEditInput } from '@cod/shared';
import { type EditItem, storedCartOf } from './cart';
import type { EditBuyer } from './edit-diff';

/** An order as a contact edit reads it, under the edit's lock: its lines, buyer and stored total. */
export interface ContactSource {
  readonly items: readonly EditItem[];
  readonly buyer: EditBuyer;
  readonly total: number;
}

/**
 * The full edit a contact edit stands for (D4305): the order's own cart, add-ons, delivery and note, with the new name,
 * phone and address. Built from the order read under the edit's lock, so a concurrent cart edit is never undone.
 */
export const contactEditOf = (order: ContactSource, contact: OrderContactInput): OrderEditInput => ({
  lines: storedCartOf(order.items).lines.map(({ variantId, quantity }) => ({ variantId, quantity })),
  client: {
    name: contact.name,
    phone: contact.phone,
    wilayaCode: order.buyer.wilayaCode,
    communeOns: order.buyer.communeOns,
    address: contact.address ?? null,
    deliveryType: order.buyer.deliveryType,
    note: order.buyer.buyerNote,
  },
  expectedTotal: contact.expectedTotal ?? order.total,
});

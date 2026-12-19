import type { DashboardOrderClient, OrderContactInput, OrderEditInput } from '@cod/shared';
import { type CartInput, type EditItem, storedCartOf } from './cart';
import type { EditBuyer } from './edit-diff';

/** An order as a contact edit reads it, under the edit's lock: its lines, buyer and stored total. */
export interface ContactSource {
  readonly items: readonly EditItem[];
  readonly buyer: EditBuyer;
  readonly total: number;
}

/** The order's own buyer, delivery and note as the edit form sends them. */
const clientOf = (buyer: EditBuyer): DashboardOrderClient => ({
  name: buyer.customerName,
  phone: buyer.phoneE164,
  wilayaCode: buyer.wilayaCode,
  communeOns: buyer.communeOns,
  address: buyer.address,
  deliveryType: buyer.deliveryType,
  note: buyer.buyerNote,
});

/**
 * The full edit a contact edit stands for (D4305): the order's own cart, add-ons, delivery and note, with the new name,
 * phone and address. Built from the order read under the edit's lock, so a concurrent cart edit is never undone. An
 * omitted `address` keeps the stored one and `null` clears it, on REST and GraphQL alike.
 */
export const contactEditOf = (order: ContactSource, contact: OrderContactInput): OrderEditInput => ({
  lines: storedCartOf(order.items).lines.map(({ variantId, quantity }) => ({ variantId, quantity })),
  client: {
    ...clientOf(order.buyer),
    name: contact.name,
    phone: contact.phone,
    address: contact.address === undefined ? order.buyer.address : contact.address,
  },
  expectedTotal: contact.expectedTotal ?? order.total,
});

/**
 * The edit of the order to `cart` (an upsell option or a re-price preview, D4304): no `client`, so the order keeps its
 * stored buyer, delivery and note; what the Switch sends to the edit, with the option's total as `expectedTotal`.
 */
export const cartEditOf = (order: Pick<ContactSource, 'total'>, cart: CartInput): OrderEditInput => ({
  lines: cart.lines.map(({ variantId, quantity }) => ({ variantId, quantity })),
  ...(cart.removeAddonOfferIds === undefined ? {} : { removeAddonOfferIds: [...cart.removeAddonOfferIds] }),
  expectedTotal: order.total,
});

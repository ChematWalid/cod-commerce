import type { DashboardOrderClient } from '@cod/shared';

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

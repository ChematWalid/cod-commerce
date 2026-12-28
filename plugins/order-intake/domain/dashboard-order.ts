import { type CartLineFacts, type DashboardOrderClient, quoteLineOf, type QuoteRequestInput } from '@cod/shared';
import type { PlacedDraft } from './cod-order-record';
import { DASHBOARD_INTAKE_CHANNEL } from './constants';

/** One line of a merchant's order: a variant, a quantity and what is in a pack; prices come from the server's quote only (ADR 0004). */
export type DashboardOrderLine = CartLineFacts;

/** An order a merchant places (D4110): the buyer and the cart lines, never a price or a total. */
export interface DashboardOrder {
  readonly client: DashboardOrderClient;
  readonly lines: readonly DashboardOrderLine[];
  /** The carrier account of the business's order it duplicates (M14); without one it takes the store's default. */
  readonly carrierAccountId?: string;
}

/**
 * The engine request of a merchant's order: the dashboard channel, set here and never by a client (D2420), with the
 * buyer's phone so the buyer's history prices it; no codes and no add-ons.
 */
export function dashboardQuoteRequestOf({ client, lines }: DashboardOrder): QuoteRequestInput {
  return {
    channel: DASHBOARD_INTAKE_CHANNEL,
    lines: lines.map(quoteLineOf),
    destination: {
      provinceCode: client.wilayaCode,
      townOns: client.communeOns,
      stopdesk: client.deliveryType === 'stopdesk',
    },
    phone: client.phone,
    codes: [],
    addons: [],
  };
}

/**
 * The draft facts a merchant's order records: the buyer as entered and the overweight fee the quote priced; no device,
 * form timings, attribution or pixel id, which only a storefront submit has.
 */
export function dashboardDraftOf({ client, lines }: DashboardOrder, overweightFee: number): PlacedDraft {
  const [address, note] = [client.address ?? undefined, client.note ?? undefined];
  return {
    orderClient: {
      name: client.name,
      phone: client.phone,
      provinceCode: client.wilayaCode,
      townOns: client.communeOns,
      ...(address === undefined ? {} : { address }),
      ...(note === undefined ? {} : { note }),
    },
    orderItems: lines.map(quoteLineOf),
    stopdesk: client.deliveryType === 'stopdesk',
    overweightFeeShown: overweightFee,
    deviceId: null,
    pageMs: null,
    formMs: null,
  };
}

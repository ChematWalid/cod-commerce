import type { StoreFixture } from '@cod/testing';
import type { IntakeSuite } from '../../../order-intake/tests/integration/order-intake-http-kit';
import { placeVerifiedToken } from '../../../order-intake/tests/integration/token-placement-kit';
import { orderActionsKit } from './order-actions-kit';
import { fieldsOf, type RestAnswer } from './settings-api-kit';

type Token = Parameters<typeof placeVerifiedToken>[2];

/** The ids of a gift-and-add-on order: the bought variant, its add-on variant and both offers. */
export interface GiftAndAddon {
  readonly giftable: string;
  readonly scarf: string;
  readonly giftOfferId: string;
  readonly addonOfferId: string;
}

/** One bought and one gifted unit of `giftable`, and the free scarf add-on riding on it: 1,000 + 500 delivery. */
export function aGiftAndAddonToken({ giftable, scarf, giftOfferId, addonOfferId }: GiftAndAddon): Token {
  const line = { variantId: giftable, quantity: 1, unitPrice: 1_000, originalPrice: 1_000, offerIds: [] };
  const addon = { offerId: addonOfferId, parentVariantId: giftable };
  return {
    total: 1_500,
    shipping: 500,
    lines: [line, { ...line, unitPrice: 0, offerIds: [giftOfferId], giftOfferId }],
    addons: [{ variantId: scarf, quantity: 1, unitPrice: 0, offerIds: [addonOfferId], addon }],
    discounts: [],
    applied: [],
    historyPriced: true,
    delivery: 'resolved',
  };
}

/** One edit line. */
export interface EditLine {
  readonly variantId: string;
  readonly quantity: number;
}

/** What a preview or an edit answers (`OrderEditPreview`). */
export interface PreviewBody {
  readonly before: { readonly total: number; readonly shipping: number } | null;
  readonly after: { readonly total: number; readonly shipping: number; readonly discounts: number };
  readonly delta: number;
  readonly drift: number | null;
  readonly fields: readonly string[];
}

/** The order actions kit plus the edit calls and the Vendure facts an edit must keep equal to the read model. */
export function orderEditKit(suite: IntakeSuite) {
  const kit = orderActionsKit(suite);

  /** The order's buyer as the edit form sends it back unchanged. */
  const clientOf = async (codOrderId: string) => {
    const row = await kit.rowOf(codOrderId);
    return {
      name: row['customerName'],
      phone: row['phoneE164'],
      wilayaCode: row['wilayaCode'],
      communeOns: String(row['communeOns']),
      address: row['address'],
      deliveryType: row['deliveryType'],
      note: row['buyerNote'],
    };
  };

  /** An edit body keeping the buyer, with `lines` and `extra` (a total of 0 unless given). */
  const bodyOf = async (codOrderId: string, lines: readonly EditLine[], extra: Record<string, unknown> = {}) => ({
    lines,
    client: await clientOf(codOrderId),
    expectedTotal: 0,
    ...extra,
  });

  const preview = (codOrderId: string, body: unknown): Promise<RestAnswer> =>
    kit.http().rest('POST', `/orders/${codOrderId}/edit-preview`, body);

  const edit = (codOrderId: string, body: unknown): Promise<RestAnswer> =>
    kit.http().rest('POST', `/orders/${codOrderId}/edit`, body);

  /** Previews `body`, then edits at the previewed total; both answers. */
  const editAtPreview = async (codOrderId: string, body: Record<string, unknown>) => {
    const seen = fieldsOf(await preview(codOrderId, body)) as unknown as PreviewBody;
    const answer = await edit(codOrderId, { ...body, expectedTotal: seen.after.total });
    return { seen, answer };
  };

  /** The Vendure order's total, its lines by variant and its payments. */
  const vendureOf = async (orderId: string) => {
    const [order] = await kit
      .http()
      .sql<{ total: number; customerId: number }>(
        'SELECT "subTotalWithTax" + "shippingWithTax" AS total, "customerId" FROM "order" WHERE id = $1',
        [orderId],
      );
    const lines = await kit
      .http()
      .sql<{ variantId: string; quantity: number }>(
        'SELECT "productVariantId"::text AS "variantId", quantity FROM order_line WHERE "orderId" = $1 ORDER BY id',
        [orderId],
      );
    const payments = await kit
      .http()
      .sql<{ amount: number; state: string }>('SELECT amount, state FROM payment WHERE "orderId" = $1', [orderId]);
    return { total: order?.total, customerId: order?.customerId, lines, payments };
  };

  /** The order's `edit` timeline payloads, oldest first. */
  const editRowsOf = async (codOrderId: string) =>
    (
      await kit
        .http()
        .sql<{ payload: Record<string, unknown> }>(
          `SELECT payload FROM order_event WHERE "codOrderId" = $1 AND kind = 'edit' ORDER BY "occurredAt", id`,
          [codOrderId],
        )
    ).map((row) => row.payload);

  /** The Vendure order's live lines with the gift, add-on and parent ids that keep them apart. */
  const keyedLinesOf = (orderId: string) =>
    kit.http().sql<Record<string, unknown>>(
      `SELECT "productVariantId"::text AS "variantId", quantity, "customFieldsGiftofferid" AS gift,
           "customFieldsAddonofferid" AS addon, "customFieldsAddonparentvariantid" AS parent
           FROM order_line WHERE "orderId" = $1 AND quantity > 0 ORDER BY id`,
      [orderId],
    );

  /** Places `token` in `store` of business A for a new buyer `phone`; the order's public and Vendure ids. */
  const placeToken = async (store: StoreFixture, token: Token, phone: string) => {
    const codOrderId = await placeVerifiedToken(suite.app, { business: suite.fixtures.a, store }, token, phone);
    const [row] = await kit
      .http()
      .sql<{ orderId: number }>('SELECT "orderId" FROM cod_order WHERE id = $1', [codOrderId]);
    return { codOrderId, orderId: String(row?.orderId) };
  };

  return { ...kit, clientOf, bodyOf, preview, edit, editAtPreview, vendureOf, editRowsOf, keyedLinesOf, placeToken };
}

import { randomBytes } from 'node:crypto';
import { publicOrderDraftSchema, type PublicOrderDraftInput, toBusinessId, toStoreId } from '@cod/shared';
import type { StoreFixture } from '@cod/testing';
import { OrderService } from '@vendure/core';
import { beforeAll, describe, expect, it } from 'vitest';
import { IntakeTransaction, type Placement } from '../../application/intake-transaction';
import type { VerifiedQuoteToken } from '../../domain/intake';
import { asOperationContext } from '../../domain/ports/operation-context.port';
import { accepted, aDraftOf, aQuotedDraft, intakeSuite, sql, submit } from './order-intake-http-kit';
import { aVariant, storeContext } from './order-mechanics-kit';

const suite = intakeSuite(988, 'test-order-intake-persistence');
const LIST_PRICE = 3_500;
const ADDON_PRICE = 1_200;
const NOTE = 'Call before 5 pm\nThe blue door';
const ADDRESS = '12 rue des Oliviers';
const held = {} as { plain: string; addon: string };

const storeA = (): StoreFixture => suite.fixtures.a.stores[0];
const clientWith = (fields: Partial<PublicOrderDraftInput['orderClient']>): Partial<PublicOrderDraftInput> => ({
  orderClient: { name: 'Amina Buyer', phone: '0555123456', provinceCode: '16', townOns: '1601', ...fields },
});

/** The read-model facts #352 adds, for the `cod_order` row `id`. */
async function buyerFactsOf(id: string): Promise<Record<string, unknown> | undefined> {
  const [row] = await sql<Record<string, unknown>>(
    suite.app,
    `SELECT "orderId", address, "buyerNote", "overweightFeeShown" FROM cod_order WHERE id = $1`,
    [id],
  );
  return row;
}

/** The line facts #353 adds, for the `cod_order` row `id`, cart lines first. */
const itemFactsOf = (id: string): Promise<Record<string, unknown>[]> =>
  sql(
    suite.app,
    `SELECT "variantId"::text AS "variantId", kind, "unitPrice", "originalUnitPrice", "giftOfferId"::text AS
       "giftOfferId", "addonOfferId"::text AS "addonOfferId", "parentVariantId"::text AS "parentVariantId"
       FROM cod_order_item WHERE "codOrderId" = $1 ORDER BY kind DESC, id`,
    [id],
  );

/** The Vendure order `orderId` as store A sees it. */
async function vendureOrder(orderId: unknown) {
  const order = await suite.app.get(OrderService).findOne(await storeContext(suite.app, storeA()), String(orderId));
  if (order === undefined) throw new Error('the Vendure order is missing');
  return order;
}

/** A token with a tier-priced cart line and an add-on riding with it: 3000 + 1200 + 500 delivery. */
const tokenWithAddon = (addonOfferId: string): VerifiedQuoteToken => ({
  total: 4_700,
  shipping: 500,
  lines: [{ variantId: held.plain, quantity: 1, unitPrice: 3_000, originalPrice: LIST_PRICE, offerIds: [] }],
  addons: [
    {
      variantId: held.addon,
      quantity: 1,
      unitPrice: ADDON_PRICE,
      offerIds: [addonOfferId],
      addon: { offerId: addonOfferId, parentVariantId: held.plain },
    },
  ],
  discounts: [],
  applied: [],
  historyPriced: true,
});

/** Places a verified add-on token through the intake transaction itself (the storefront sends no add-ons yet). */
async function placeWithAddon(addonOfferId: string): Promise<string> {
  const store = storeA();
  const extra = clientWith({ phone: '0555777001', address: ADDRESS, note: NOTE });
  const draft = publicOrderDraftSchema.parse(aDraftOf({ variantId: held.plain, extra }));
  const placement: Placement = {
    scope: { businessId: toBusinessId(suite.fixtures.a.businessId), storeId: toStoreId(store.id) },
    quoteHash: randomBytes(32).toString('hex'),
    token: tokenWithAddon(addonOfferId),
    draft,
    channel: 'storefront',
    signals: [],
    pricedWith: { orderCount: 0, uses: new Map() },
    receivedAt: new Date(),
  };
  const ctx = asOperationContext(await storeContext(suite.app, store));
  const outcome = await suite.app.get(IntakeTransaction).place(ctx, placement);
  if (outcome.kind !== 'placed') throw new Error(`the placement ended ${outcome.kind}`);
  return outcome.codOrderId;
}

beforeAll(async () => {
  held.plain = await aVariant(suite.app, storeA(), 'Kaftan', LIST_PRICE);
  held.addon = await aVariant(suite.app, storeA(), 'Scarf', ADDON_PRICE);
});

describe('what a placed order keeps of the submit (#352, #353)', () => {
  it('stores the note, the address and the overweight fee on cod_order and the note on the Vendure order', async () => {
    // Arrange
    const extra = { ...clientWith({ address: ADDRESS, note: NOTE }), overweightFeeShown: 150 };
    const { draft } = await aQuotedDraft(suite.app, suite.fixtures.a, storeA(), { variantId: held.plain, extra });

    // Act
    const body = accepted(await submit(suite.app, storeA().id, draft));

    // Assert
    const row = await buyerFactsOf(body.id);
    expect(row).toMatchObject({ address: ADDRESS, buyerNote: NOTE, overweightFeeShown: 150 });
    const order = await vendureOrder(row?.['orderId']);
    expect(order.customFields.buyerNote).toBe(NOTE);
    expect(order.shippingAddress.streetLine1).toBe(ADDRESS);
  });

  it('stores no address and no note when the buyer gave none, though Vendure shows the commune code', async () => {
    // Arrange
    const { draft } = await aQuotedDraft(suite.app, suite.fixtures.a, storeA(), { variantId: held.plain });

    // Act
    const body = accepted(await submit(suite.app, storeA().id, draft));

    // Assert
    const row = await buyerFactsOf(body.id);
    expect(row).toMatchObject({ address: null, buyerNote: null, overweightFeeShown: 0 });
    const order = await vendureOrder(row?.['orderId']);
    expect(order.customFields.buyerNote).toBeNull();
    expect(order.shippingAddress.streetLine1).toBe('1601');
  });

  it('stores each cart line as a cart row with its list price', async () => {
    // Arrange
    const { draft } = await aQuotedDraft(suite.app, suite.fixtures.a, storeA(), { variantId: held.plain });

    // Act
    const body = accepted(await submit(suite.app, storeA().id, draft));

    // Assert
    expect(await itemFactsOf(body.id)).toEqual([
      {
        variantId: held.plain,
        kind: 'cart',
        unitPrice: LIST_PRICE,
        originalUnitPrice: LIST_PRICE,
        giftOfferId: null,
        addonOfferId: null,
        parentVariantId: null,
      },
    ]);
  });

  it('a replay of the same token stores nothing new and keeps the first note', async () => {
    // Arrange
    const extra = clientWith({ note: NOTE });
    const { draft } = await aQuotedDraft(suite.app, suite.fixtures.a, storeA(), { variantId: held.plain, extra });
    const first = accepted(await submit(suite.app, storeA().id, draft));

    // Act
    const replay = await submit(suite.app, storeA().id, { ...draft, ...clientWith({ note: 'Another note' }) });

    // Assert
    expect(accepted(replay).id).toBe(first.id);
    const rows = await sql<{ buyerNote: string }>(
      suite.app,
      `SELECT "buyerNote" FROM cod_order WHERE "deviceId" = $1`,
      [draft.deviceId],
    );
    expect(rows).toEqual([{ buyerNote: NOTE }]);
    expect(await itemFactsOf(first.id)).toHaveLength(1);
  });

  it('an order with an add-on keeps the add-on identity and the cart list price, in cod_order_item and Vendure', async () => {
    // Arrange
    const addonOfferId = '9100000000000000063';

    // Act
    const codOrderId = await placeWithAddon(addonOfferId);

    // Assert
    expect(await itemFactsOf(codOrderId)).toEqual([
      {
        variantId: held.plain,
        kind: 'cart',
        unitPrice: 3_000,
        originalUnitPrice: LIST_PRICE,
        giftOfferId: null,
        addonOfferId: null,
        parentVariantId: null,
      },
      {
        variantId: held.addon,
        kind: 'addon',
        unitPrice: ADDON_PRICE,
        originalUnitPrice: null,
        giftOfferId: null,
        addonOfferId,
        parentVariantId: held.plain,
      },
    ]);
    const row = await buyerFactsOf(codOrderId);
    expect(row).toMatchObject({ address: ADDRESS, buyerNote: NOTE });
    const order = await vendureOrder(row?.['orderId']);
    expect(order.customFields.buyerNote).toBe(NOTE);
    const lines = order.lines.map((line) => [String(line.productVariant.id), line.customFields]);
    expect(lines).toEqual(
      expect.arrayContaining([
        [
          held.plain,
          expect.objectContaining({ quotedUnitPrice: 3_000, addonOfferId: null, addonParentVariantId: null }),
        ],
        [
          held.addon,
          expect.objectContaining({ quotedUnitPrice: ADDON_PRICE, addonOfferId, addonParentVariantId: held.plain }),
        ],
      ]),
    );
    expect(order.totalWithTax).toBe(4_700);
  });
});

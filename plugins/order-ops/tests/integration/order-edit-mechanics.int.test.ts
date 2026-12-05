import { asOperationContext as asOffersContext, OfferAdminService } from '@cod/plugin-offers';
import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import { toBusinessId, toStoreId } from '@cod/shared';
import type { StoreFixture } from '@cod/testing';
import { beforeAll, describe, expect, it } from 'vitest';
import { aTrackedVariant, storeContext } from '../../../order-intake/tests/integration/order-mechanics-kit';
import { ORDER_OPS_ERROR_CODES as C } from '../../domain/constants';
import { orderActionsSuite } from './order-actions-kit';
import { aGiftAndAddonToken, orderEditKit } from './order-edit-kit';
import { orderProcessKit } from './order-process-kit';
import { fieldsOf } from './settings-api-kit';

const suite = orderActionsSuite(954, 'test-order-edit-mechanics', {
  plugins: [RbacPlugin],
  partitionedSchemas: [ACTIVITY_LOG_SCHEMA],
});
const kit = orderEditKit(suite);
const buyer = orderProcessKit(suite);
const a = () => suite.fixtures.a;
const store = (): StoreFixture => a().stores[0];
const scope = () => ({ businessId: toBusinessId(a().businessId), storeId: toStoreId(store().id) });

let belt: string;
let tiered: string;
let offerId: string;
let giftable: string;
let scarf: string;
let giftOfferId: string;
let addonOfferId: string;
const giftAndAddonToken = () => aGiftAndAddonToken({ giftable, scarf, giftOfferId, addonOfferId });

beforeAll(async () => {
  belt = await aTrackedVariant(suite.app, store(), 'Edit belt', { listPrice: 900, stockOnHand: 50 });
  tiered = await aTrackedVariant(suite.app, store(), 'Edit tiered', { listPrice: 2_000, stockOnHand: 50 });
  const ctx = asOffersContext(await storeContext(suite.app, store(), 'admin'));
  const offers = suite.app.get(OfferAdminService);
  const draft = await offers.createDraft(ctx, scope(), {
    kind: 'quantity',
    title: 'Two or more',
    config: { priceMode: 'percent', tiers: [{ quantity: 2, price: 10 }] },
    targets: [{ refType: 'variant', refId: tiered }],
  });
  await offers.publish(ctx, scope(), draft.id);
  offerId = draft.id;
  giftable = await aTrackedVariant(suite.app, store(), 'Edit giftable', { listPrice: 1_000, stockOnHand: 50 });
  scarf = await aTrackedVariant(suite.app, store(), 'Edit scarf', { listPrice: 400, stockOnHand: 50 });
  const gift = await offers.createDraft(ctx, scope(), {
    kind: 'bxgy',
    title: 'Buy one get one',
    config: { appliesTo: 'targets', buyQuantity: 1, getQuantity: 1, getFrom: 'same', gift: { mode: 'free' } },
    targets: [{ refType: 'variant', refId: giftable }],
  });
  await offers.publish(ctx, scope(), gift.id);
  const addon = await offers.createDraft(ctx, scope(), {
    kind: 'addon',
    title: 'Scarf add-on',
    config: {
      condition: 'targets',
      price: { mode: 'fixed', value: 0 },
      maxPiecesPerOrder: 1,
      placement: 'order_form',
    },
    targets: [
      { role: 'buy', refType: 'variant', refId: giftable },
      { role: 'addon', refType: 'variant', refId: scarf },
    ],
  });
  await offers.publish(ctx, scope(), addon.id);
  [giftOfferId, addonOfferId] = [gift.id, addon.id];
});

/** The edited order's Vendure total, lines and payment agree with its read-model row. */
async function expectConsistent(order: { codOrderId: string; orderId: string }): Promise<void> {
  const row = await kit.rowOf(order.codOrderId);
  const vendure = await kit.vendureOf(order.orderId);
  expect(vendure.total).toBe(row['total']);
  expect(vendure.payments.filter((payment) => payment.state === 'Authorized')).toEqual([
    { amount: row['total'], state: 'Authorized' },
  ]);
  const held = vendure.lines.reduce((sum, line) => sum + line.quantity, 0);
  expect(held).toBe(row['itemCount']);
}

describe('the edit on a real Vendure order (D4302 review findings)', () => {
  const variant = () => kit.variantOf(store());

  it('removes a line: its units go back to stock and the new line takes its own', async () => {
    // Arrange
    const order = await kit.place(store());
    await kit.http().asOwner(a());
    const [kaftanBefore, beltBefore] = [await kit.stockOf(variant()), await kit.stockOf(belt)];

    // Act
    const { answer } = await kit.editAtPreview(
      order.codOrderId,
      await kit.bodyOf(order.codOrderId, [{ variantId: belt, quantity: 2 }]),
    );

    // Assert
    expect(answer.status).toBe(200);
    expect((await kit.stockOf(variant())).allocated).toBe(kaftanBefore.allocated - 1);
    expect((await kit.stockOf(belt)).allocated).toBe(beltBefore.allocated + 2);
    const { lines } = await kit.vendureOf(order.orderId);
    expect(lines).toEqual([
      { variantId: variant(), quantity: 0 },
      { variantId: belt, quantity: 2 },
    ]);
    const items = await kit
      .http()
      .sql('SELECT "variantId"::text AS "variantId", quantity FROM cod_order_item WHERE "codOrderId" = $1', [
        order.codOrderId,
      ]);
    expect(items).toEqual([{ variantId: belt, quantity: 2 }]);
    await expectConsistent(order);
  });

  it('refuses a raise beyond the stock and leaves the order untouched', async () => {
    // Arrange
    const order = await kit.place(store());
    await kit.http().asOwner(a());
    const [row, stock] = [await kit.rowOf(order.codOrderId), await kit.stockOf(variant())];

    // Act
    const { answer } = await kit.editAtPreview(
      order.codOrderId,
      await kit.bodyOf(order.codOrderId, [{ variantId: variant(), quantity: 500 }]),
    );

    // Assert
    expect([answer.status, fieldsOf(answer)['code']]).toEqual([422, C.ORDER_OUT_OF_STOCK]);
    expect(await kit.rowOf(order.codOrderId)).toEqual(row);
    expect(await kit.stockOf(variant())).toEqual(stock);
  });

  it('refuses items while a fulfilment holds the units, and still takes a note', async () => {
    // Arrange
    const order = await kit.place(store());
    await kit.http().asOwner(a());
    await kit.http().rest('POST', `/orders/confirm/${order.codOrderId}`);
    await kit.fulfil(store(), order.orderId);
    const body = await kit.bodyOf(order.codOrderId, [{ variantId: variant(), quantity: 1 }]);

    // Act
    const items = await kit.edit(order.codOrderId, { ...body, lines: [{ variantId: variant(), quantity: 2 }] });
    const row = await kit.rowOf(order.codOrderId);
    const note = await kit.edit(order.codOrderId, {
      ...body,
      client: { ...body.client, note: 'Ring twice' },
      expectedTotal: row['total'],
    });

    // Assert
    expect([items.status, fieldsOf(items)['code']]).toEqual([409, C.ORDER_NOT_EDITABLE]);
    expect(note.status).toBe(200);
    expect(await kit.rowOf(order.codOrderId)).toMatchObject({ buyerNote: 'Ring twice', total: row['total'] });
  });

  it('serialises an edit with a confirm and with a cancel: totals, lines and stock stay consistent', async () => {
    // Arrange
    const [confirmed, cancelled] = [await kit.place(store()), await kit.place(store())];
    await kit.http().asOwner(a());
    const stock = await kit.stockOf(variant());
    const bodies = await Promise.all(
      [confirmed, cancelled].map(async (order) =>
        kit.bodyOf(order.codOrderId, [{ variantId: variant(), quantity: 3 }], {
          expectedTotal: (
            fieldsOf(
              await kit.preview(
                order.codOrderId,
                await kit.bodyOf(order.codOrderId, [{ variantId: variant(), quantity: 3 }]),
              ),
            ) as { after: { total: number } }
          ).after.total,
        }),
      ),
    );

    // Act
    const answers = await Promise.all([
      kit.edit(confirmed.codOrderId, bodies[0]),
      kit.http().rest('POST', `/orders/confirm/${confirmed.codOrderId}`),
      kit.edit(cancelled.codOrderId, bodies[1]),
      kit.http().rest('POST', `/orders/cancel/${cancelled.codOrderId}`, {}),
    ]);

    // Assert
    const [edited, confirm, racing, cancel] = answers.map((answer) => answer.status);
    expect([edited, confirm, cancel]).toEqual([200, 200, 200]);
    expect([200, 409]).toContain(racing);
    expect(await kit.rowOf(confirmed.codOrderId)).toMatchObject({ status: 'Confirmed', itemCount: 3 });
    await expectConsistent(confirmed);
    expect(await kit.rowOf(cancelled.codOrderId)).toMatchObject({ status: 'Cancelled' });
    // The confirmed order gains 2 units; the cancelled one gives back all it holds whichever ran first.
    expect((await kit.stockOf(variant())).allocated).toBe(stock.allocated + 2 - 1);
  });

  it('serialises two edits of one order: the later one prices from the first one’s lines', async () => {
    // Arrange
    const order = await kit.place(store());
    await kit.http().asOwner(a());
    const stock = await kit.stockOf(variant());
    const bodyFor = async (quantity: number) => {
      const body = await kit.bodyOf(order.codOrderId, [{ variantId: variant(), quantity }]);
      const seen = fieldsOf(await kit.preview(order.codOrderId, body)) as { after: { total: number } };
      return { ...body, expectedTotal: seen.after.total };
    };
    const [two, three] = [await bodyFor(2), await bodyFor(3)];

    // Act
    const answers = await Promise.all([kit.edit(order.codOrderId, two), kit.edit(order.codOrderId, three)]);

    // Assert
    expect(answers.map((answer) => answer.status)).toEqual([200, 200]);
    const row = await kit.rowOf(order.codOrderId);
    expect((await kit.stockOf(variant())).allocated).toBe(stock.allocated + Number(row['itemCount']) - 1);
    await expectConsistent(order);
  });

  it('gives an offer use back once: kept over a raise, released when the edit drops the offer', async () => {
    // Arrange
    const order = await buyer.place(store(), tiered, 2);
    await kit.http().asOwner(a());
    const usage = async () =>
      (await kit.http().sql<{ n: number }>('SELECT "usageCount" AS n FROM offers_offer WHERE id = $1', [offerId]))[0]
        ?.n;
    const placed = await usage();

    // Act
    await kit.editAtPreview(order.codOrderId, await kit.bodyOf(order.codOrderId, [{ variantId: tiered, quantity: 3 }]));
    const raised = await usage();
    await kit.editAtPreview(order.codOrderId, await kit.bodyOf(order.codOrderId, [{ variantId: tiered, quantity: 1 }]));
    const dropped = await usage();

    // Assert
    expect([raised, dropped]).toEqual([placed, Number(placed) - 1]);
    expect(await kit.rowOf(order.codOrderId)).toMatchObject({ offerIds: [], hasDiscount: false });
    await expectConsistent(order);
  });

  it('keeps the gift and the add-on lines apart from the cart line over a raise, each with its own stock', async () => {
    // Arrange
    const order = await kit.placeToken(store(), giftAndAddonToken(), `+2135551${String(Date.now()).slice(-5)}`);
    await kit.http().asOwner(a());
    const [giftableBefore, scarfBefore] = [await kit.stockOf(giftable), await kit.stockOf(scarf)];

    // Act
    const { answer } = await kit.editAtPreview(
      order.codOrderId,
      await kit.bodyOf(order.codOrderId, [{ variantId: giftable, quantity: 4 }]),
    );

    // Assert
    expect(answer.status).toBe(200);
    expect(await kit.keyedLinesOf(order.orderId)).toEqual([
      { variantId: giftable, quantity: 2, gift: null, addon: null, parent: null },
      { variantId: giftable, quantity: 2, gift: giftOfferId, addon: null, parent: null },
      { variantId: scarf, quantity: 1, gift: null, addon: addonOfferId, parent: giftable },
    ]);
    expect((await kit.stockOf(giftable)).allocated).toBe(giftableBefore.allocated + 2);
    expect(await kit.stockOf(scarf)).toEqual(scarfBefore);
    await expectConsistent(order);
  });

  it('moves a phone change to the new buyer: its guest customer and its prior order count (D2442)', async () => {
    // Arrange
    await kit.place(store());
    const order = await kit.place(store());
    await kit.http().asOwner(a());
    const before = await kit.rowOf(order.codOrderId);
    const body = await kit.bodyOf(order.codOrderId, [{ variantId: variant(), quantity: 1 }]);
    const phone = `+2135550${String(Date.now()).slice(-5)}`;

    // Act
    const { answer } = await kit.editAtPreview(order.codOrderId, { ...body, client: { ...body.client, phone } });

    // Assert
    expect(answer.status).toBe(200);
    expect(Number(before['buyerOrdersBefore'])).toBeGreaterThan(0);
    expect(await kit.rowOf(order.codOrderId)).toMatchObject({ phoneE164: phone, buyerOrdersBefore: 0 });
    const { customerId } = await kit.vendureOf(order.orderId);
    const [customer] = await kit
      .http()
      .sql<{ phone: string }>('SELECT "phoneNumber" AS phone FROM customer WHERE id = $1', [customerId]);
    expect(customer?.phone).toBe(phone);
  });
});

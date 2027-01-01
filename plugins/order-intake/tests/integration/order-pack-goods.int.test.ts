import { RequestTenantScope } from '@cod/plugin-tenancy';
import { toBusinessId } from '@cod/shared';
import type { StoreFixture } from '@cod/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CodOrderCopyReader } from '../../infrastructure/cod-order-copy.reader';
import { CodOrderItemComponentRepository } from '../../infrastructure/cod-order-item-component.repository';
import { accepted, intakeSuite, sql, storedAndVendureTotals } from './order-intake-http-kit';
import { aTrackedVariant, storeContext } from './order-mechanics-kit';
import { PACK_PRICE, packGoodsKit, packLine } from './pack-goods-kit';
import { placeVerifiedToken } from './token-placement-kit';

const suite = intakeSuite(920, 'test-order-pack-goods');
const kit = packGoodsKit(suite);
const storeA = (): StoreFixture => suite.fixtures.a.stores[0];
const storeB = (): StoreFixture => suite.fixtures.b.stores[0];

const priceIs = (variantId: string, price: number) =>
  sql(suite.app, 'UPDATE product_variant_price SET price = $2 WHERE "variantId" = $1', [variantId, price]);
const vendureOrders = async (): Promise<number> =>
  (await sql<{ n: number }>(suite.app, 'SELECT count(*)::int AS n FROM "order"'))[0]?.n ?? 0;

afterEach(() => {
  vi.restoreAllMocks();
});

describe('the products of a pack in an order', () => {
  it('an order of a pack records its products, their units and shares', async () => {
    // Arrange
    const { pack, red, cap } = await kit.aShirtAndCap(storeA(), 'Recorded');

    // Act
    const id = await kit.place(storeA(), [packLine(pack, [red, cap], 2)]);

    // Assert
    const [item, ...others] = await kit.itemsOf(id);
    expect(others).toEqual([]);
    expect(item).toMatchObject({ variantId: pack, quantity: 2, totalPrice: 4_800 });
    expect(item?.components).toMatchObject([
      { variantId: red, quantity: 2, listPrice: 2_000, shareTotal: 3_200 },
      { variantId: cap, quantity: 2, listPrice: 1_000, shareTotal: 1_600 },
    ]);
    await kit.expectStockMatchesUnits(id);
  });

  it('keeps the total of the token, counts packs, and shows the buyer no line at 0 DZD', async () => {
    // Arrange
    const { pack, red, cap } = await kit.aShirtAndCap(storeA(), 'Shown');

    // Act
    const answer = await kit.placeAnswer(storeA(), [packLine(pack, [red, cap], 3)]);

    // Assert
    expect(answer.status).toBe(201);
    const { id, orderItems } = accepted(answer);
    expect(orderItems).toEqual([expect.objectContaining({ unitPrice: PACK_PRICE, quantity: 3 })]);
    const { stored, vendure } = await storedAndVendureTotals(suite.app, storeA(), id);
    expect(stored).toEqual(vendure);
    expect(stored.itemCount).toBe(3);
    await kit.expectStockMatchesUnits(id);
  });

  it('two of one pack in different colours are both recorded, one of them free (focus 3)', async () => {
    // Arrange
    const { pack, red, blue, cap } = await kit.aShirtAndCap(storeA(), 'Gifted');
    const paid = { variantId: pack, quantity: 1, unitPrice: PACK_PRICE, originalPrice: PACK_PRICE, offerIds: [] };
    const token = {
      ...{ total: PACK_PRICE + 500, shipping: 500, addons: [], discounts: [], applied: [] },
      lines: [paid, { ...paid, unitPrice: 0, giftOfferId: '4900000000000000001' }],
      ...{ historyPriced: true, delivery: 'resolved' as const },
    };
    const orderItems = [packLine(pack, [red, cap]), packLine(pack, [blue, cap])];
    const where = { business: suite.fixtures.a, store: storeA(), orderItems };

    // Act
    const id = await placeVerifiedToken(suite.app, where, token, '0555777001');

    // Assert
    const items = await kit.itemsOf(id);
    const recorded = items.map(({ totalPrice, components }) => [
      totalPrice,
      components.map(({ variantId, shareTotal }) => [variantId, shareTotal]),
    ]);
    expect(recorded).toEqual([
      [
        PACK_PRICE,
        [
          [red, 1_600],
          [cap, 800],
        ],
      ],
      [
        0,
        [
          [blue, 0],
          [cap, 0],
        ],
      ],
    ]);
    await kit.expectStockMatchesUnits(id);
  });

  it('a product priced 0, sold alone and in a pack, keeps two Vendure lines', async () => {
    // Arrange
    const { pack, red, cap } = await kit.aShirtAndCap(storeA(), 'Free shirt');
    await priceIs(red, 0);

    // Act
    const id = await kit.place(storeA(), [{ variantId: red, quantity: 1 }, packLine(pack, [red, cap])]);

    // Assert
    const ofRed = (await kit.vendureLinesOf(id)).filter(({ variantId }) => variantId === red);
    expect(ofRed.map(({ quantity, isContent }) => [quantity, isContent])).toEqual([
      [1, null],
      [1, true],
    ]);
    await kit.expectStockMatchesUnits(id);
  });

  it('the shares use the list prices at placement, and a later change of the pack changes no row', async () => {
    // Arrange
    const { pack, red, cap } = await kit.aShirtAndCap(storeA(), 'Frozen');
    await priceIs(cap, 2_000);
    const id = await kit.place(storeA(), [packLine(pack, [red, cap])]);
    const placed = await kit.itemsOf(id);

    // Act
    await priceIs(red, 9_000);
    await sql(suite.app, 'DELETE FROM catalog_pack_option WHERE "packVariantId" = $1', [pack]);
    await sql(suite.app, 'UPDATE product_variant SET "deletedAt" = now() WHERE id = $1', [pack]);

    // Assert
    expect(placed[0]?.components.map(({ listPrice, shareTotal }) => [listPrice, shareTotal])).toEqual([
      [2_000, 1_200],
      [2_000, 1_200],
    ]);
    expect(await kit.itemsOf(id)).toEqual(placed);
    await kit.expectStockMatchesUnits(id);
  });

  it('the price-0 lines always add up to the component rows', async () => {
    // Arrange
    const { pack, red, blue, cap } = await kit.aShirtAndCap(storeA(), 'Added up');
    const alone = { variantId: red, quantity: 1 };

    // Act
    const id = await kit.place(storeA(), [alone, packLine(pack, [red, cap], 2), packLine(pack, [blue, cap])]);

    // Assert
    const contents = (await kit.vendureLinesOf(id)).filter(({ isContent }) => isContent === true);
    const recorded = (await kit.itemsOf(id)).flatMap(({ components }) => components);
    const unitsOf = (rows: readonly { variantId: string; quantity: number }[], wanted: string) =>
      rows.filter(({ variantId }) => variantId === wanted).reduce((sum, { quantity }) => sum + quantity, 0);
    expect(contents).toHaveLength(3);
    expect([red, blue, cap].map((variantId) => unitsOf(contents, variantId))).toEqual([2, 1, 3]);
    expect([red, blue, cap].map((variantId) => unitsOf(recorded, variantId))).toEqual([2, 1, 3]);
    await kit.expectStockMatchesUnits(id);
  });

  it("the pack's own variant is never short", async () => {
    // Arrange
    const { pack, red, cap } = await kit.aShirtAndCap(storeA(), 'Own variant');
    const ofPack = async () => (await kit.stockOf(pack)) ?? { onHand: 0, allocated: 0 };
    const before = await ofPack();

    // Act
    const id = await kit.place(storeA(), [packLine(pack, [red, cap], 10)]);

    // Assert
    expect(before).toEqual({ onHand: 0, allocated: 0 });
    expect(await ofPack()).toEqual(before);
    expect(await kit.stockOf(red)).toEqual({ onHand: 10, allocated: 10 });
    await kit.expectStockMatchesUnits(id);
  });

  it('a pack of 10 ordered 200 times is placed', async () => {
    // Arrange
    const stock = { listPrice: 300, stockOnHand: 2_000 };
    const sock = await aTrackedVariant(suite.app, storeA(), 'Sock by ten', stock);
    const pack = await kit.packOf(storeA(), 'Ten socks', [{ variantIds: [sock], quantity: 10 }]);
    const contents = [{ variantId: sock, quantity: 10 }];

    // Act
    const id = await kit.place(storeA(), [{ variantId: pack, quantity: 200, contents }]);

    // Assert
    expect(await kit.stockOf(sock)).toEqual({ onHand: 2_000, allocated: 2_000 });
    await kit.expectStockMatchesUnits(id);
  });
});

describe('a placement of a pack that fails', () => {
  it('refuses the same shirt alone and in a pack when one is left, and places both when two are (focus 1)', async () => {
    // Arrange
    const { pack, red, cap } = await kit.aShirtAndCap(storeA(), 'Both ways', 2);
    const cart = [{ variantId: red, quantity: 1 }, packLine(pack, [red, cap])];
    const onHand = (units: number) =>
      sql(suite.app, 'UPDATE stock_level SET "stockOnHand" = $2 WHERE "productVariantId" = $1', [red, units]);
    const draft = await kit.quoted(storeA(), cart);
    await onHand(1);
    const before = await kit.componentCount();

    // Act
    const refused = await kit.submitted(storeA(), draft);
    const left = { rows: await kit.componentCount(), stock: await kit.stockOf(red) };
    await onHand(2);
    const id = await kit.place(storeA(), cart);

    // Assert
    expect(refused).toMatchObject({ status: 409, body: { code: 'QUOTE_MISMATCH' } });
    expect(left).toEqual({ rows: before, stock: { onHand: 1, allocated: 0 } });
    expect(await kit.stockOf(red)).toEqual({ onHand: 2, allocated: 2 });
    await kit.expectStockMatchesUnits(id);
  });

  it("leaves neither the rows nor Vendure's lines when the rows cannot be written", async () => {
    // Arrange
    const { pack, red, cap } = await kit.aShirtAndCap(storeA(), 'Broken');
    const draft = await kit.quoted(storeA(), [packLine(pack, [red, cap])]);
    const before = { orders: await vendureOrders(), rows: await kit.componentCount() };
    const insert = vi
      .spyOn(suite.app.get(CodOrderItemComponentRepository), 'insert')
      .mockRejectedValueOnce(new Error('the rows cannot be written'));

    // Act
    const answer = await kit.submitted(storeA(), draft);

    // Assert
    expect(insert).toHaveBeenCalledOnce();
    expect(answer.status).toBe(500);
    expect({ orders: await vendureOrders(), rows: await kit.componentCount() }).toEqual(before);
    expect(await kit.stockOf(red)).toEqual({ onHand: 10, allocated: 0 });
  });
});

describe('the packs of two businesses', () => {
  it('each order records its products under its own business, unread by the other', async () => {
    // Arrange
    const ofA = await kit.aShirtAndCap(storeA(), 'Of A');
    const ofB = await kit.aShirtAndCap(storeB(), 'Of B');
    const inA = await kit.place(storeA(), [packLine(ofA.pack, [ofA.red, ofA.cap])]);
    const inB = await kit.place(storeB(), [packLine(ofB.pack, [ofB.red, ofB.cap])]);
    const scopeOfB = new RequestTenantScope(
      await storeContext(suite.app, storeB(), 'admin'),
      toBusinessId(suite.fixtures.b.businessId),
    );

    // Act
    const [itemsOfA, itemsOfB] = [await kit.itemsOf(inA), await kit.itemsOf(inB)];
    const seenByB = await suite.app.get(CodOrderItemComponentRepository).withComponents(scopeOfB, itemsOfA);
    const copies = suite.app.get(CodOrderCopyReader);

    // Assert
    const ownersOf = (items: typeof itemsOfA) =>
      items.flatMap(({ components }) => components.map(({ businessId, storeId }) => [businessId, storeId]));
    expect(ownersOf(itemsOfA)).toEqual(Array(2).fill([suite.fixtures.a.businessId, storeA().id]));
    expect(ownersOf(itemsOfB)).toEqual(Array(2).fill([suite.fixtures.b.businessId, storeB().id]));
    expect(seenByB.flatMap(({ components }) => components)).toEqual([]);
    expect(await copies.find(scopeOfB, inA)).toBeNull();
    expect((await copies.find(scopeOfB, inB))?.lines[0]?.contents).toEqual([
      { variantId: ofB.red, quantity: 1 },
      { variantId: ofB.cap, quantity: 1 },
    ]);
  });
});

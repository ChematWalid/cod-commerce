import { asOperationContext as asOffersContext, OfferAdminService, OfferCodesService } from '@cod/plugin-offers';
import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import { toBusinessId, toStoreId } from '@cod/shared';
import type { StoreFixture } from '@cod/testing';
import { beforeAll, describe, expect, it } from 'vitest';
import { ORDER_OPS_ERROR_CODES as C } from '../../domain/constants';
import { accepted, aQuotedDraft, submit } from '../../../order-intake/tests/integration/order-intake-http-kit';
import { aTrackedVariant, storeContext } from '../../../order-intake/tests/integration/order-mechanics-kit';
import { orderActionsSuite } from './order-actions-kit';
import { orderEditKit } from './order-edit-kit';
import { fieldsOf, type RestAnswer } from './settings-api-kit';

const suite = orderActionsSuite(959, 'test-order-merge-api', {
  plugins: [RbacPlugin],
  partitionedSchemas: [ACTIVITY_LOG_SCHEMA],
});
const kit = orderEditKit(suite);
const MERGED = 'orders.order.merged';

/** A merge's answer: `MergeDuplicatesResult`. */
interface MergeBody {
  readonly keptId: string;
  readonly keptNumber: string;
  readonly mergedId: string;
  readonly mergedNumber: string;
  readonly preview: { readonly after: { readonly total: number } };
}

/** Duplicate merge over REST (P4.S5b, D4801–D4812), on a real placed order pair of one buyer. */
describe('merging duplicate orders over the API', () => {
  const a = () => suite.fixtures.a;
  const store = (): StoreFixture => a().stores[0];

  /** Places `quantity` of `variantId` (the store's own by default) in A's first store for the buyer `phone`. */
  const placeFor = async (phone: string, quantity = 1, variantId = kit.variantOf(store())) => {
    const { draft } = await aQuotedDraft(suite.app, a(), store(), { variantId, quantity, phone });
    const answer = await submit(suite.app, store().id, draft);
    if (answer.status !== 201) throw new Error(`placement answered ${String(answer.status)}`);
    const codOrderId = accepted(answer).id;
    const [row] = await kit
      .http()
      .sql<{ orderId: number }>('SELECT "orderId" FROM cod_order WHERE id = $1', [codOrderId]);
    return { codOrderId, orderId: String(row?.orderId) };
  };

  /** Two tracked variants on a "two or more, 10 % off" quantity offer: every order of 2 units uses it once. */
  let offerId: string;
  let tiered: string;
  let tieredScarce: string;
  beforeAll(async () => {
    tiered = await aTrackedVariant(suite.app, store(), 'Merge tiered', { listPrice: 2_000, stockOnHand: 50 });
    tieredScarce = await aTrackedVariant(suite.app, store(), 'Merge scarce', { listPrice: 2_000, stockOnHand: 4 });
    const scope = { businessId: toBusinessId(a().businessId), storeId: toStoreId(store().id) };
    const ctx = asOffersContext(await storeContext(suite.app, store(), 'admin'));
    const offers = suite.app.get(OfferAdminService);
    const draft = await offers.createDraft(ctx, scope, {
      kind: 'quantity',
      title: 'Two or more',
      config: { priceMode: 'percent', tiers: [{ quantity: 2, price: 10 }] },
      targets: [
        { refType: 'variant', refId: tiered },
        { refType: 'variant', refId: tieredScarce },
      ],
    });
    await offers.publish(ctx, scope, draft.id);
    offerId = draft.id;
  });

  const usageOf = async (): Promise<number | undefined> =>
    (await kit.http().sql<{ n: number }>('SELECT "usageCount" AS n FROM offers_offer WHERE id = $1', [offerId]))[0]?.n;

  const merge = (codOrderId: string): Promise<RestAnswer> => kit.http().rest('POST', `/orders/${codOrderId}/merge`);
  const codeOf = (answer: RestAnswer) => [answer.status, fieldsOf(answer)['code']];

  /** Units of `variantId` the buyer's pending orders hold, summed. */
  const pendingUnitsOf = async (phone: string, variantId: string): Promise<number> => {
    const [row] = await kit.http().sql<{ units: number }>(
      `SELECT COALESCE(sum(item.quantity), 0)::int AS units FROM cod_order o
         JOIN cod_order_item item ON item."codOrderId" = o.id AND item."businessId" = o."businessId"
       WHERE o."phoneE164" = $1 AND o.status = 'Pending' AND item."variantId" = $2`,
      [phone, variantId],
    );
    return row?.units ?? 0;
  };

  it('keeps the older order with both carts re-priced, cancels the newer one, frees its stock and links both', async () => {
    // Arrange
    const older = await placeFor('0555700001', 1);
    const newer = await placeFor('0555700001', 2);
    await kit.http().asOwner(a());
    const stockBefore = await kit.stockOf(kit.variantOf(store()));
    const activityBefore = await kit.http().activityCount(a(), MERGED);

    // Act
    const answer = await merge(newer.codOrderId);

    // Assert
    expect(answer.status).toBe(200);
    const body = fieldsOf(answer) as unknown as MergeBody;
    expect([body.keptId, body.mergedId]).toEqual([older.codOrderId, newer.codOrderId]);
    expect(await kit.rowOf(older.codOrderId)).toMatchObject({
      status: 'Pending',
      itemCount: 3,
      total: body.preview.after.total,
    });
    expect((await kit.vendureOf(older.orderId)).total).toBe(body.preview.after.total);
    expect(await kit.rowOf(newer.codOrderId)).toMatchObject({ status: 'Cancelled', cancelSource: 'system' });
    expect(await kit.stockOf(kit.variantOf(store()))).toEqual(stockBefore);
    expect(await kit.editRowsOf(newer.codOrderId)).toEqual([{ mergedInto: older.codOrderId }]);
    expect(await kit.editRowsOf(older.codOrderId)).toContainEqual({ mergedFrom: newer.codOrderId });
    expect(await kit.topicsOf(older.codOrderId)).toEqual(['order.placed', 'order.edited']);
    const cancelTopics = (await kit.topicsOf(newer.codOrderId)).filter((topic) => topic === 'order.canceled');
    expect(cancelTopics).toEqual(['order.canceled']);
    expect(await kit.http().activityCount(a(), MERGED)).toBe(activityBefore + 1);
    const timeline = fieldsOf(await kit.http().rest('GET', `/orders/${newer.codOrderId}/timeline`));
    const events = timeline['events'] as { mergedWith: string | null }[];
    expect(events.map((event) => event.mergedWith)).toContain(older.codOrderId);
  });

  it('refuses to restore the merged-away order, which would sell its goods twice (D4810)', async () => {
    // Arrange
    const older = await placeFor('0555700002');
    const newer = await placeFor('0555700002');
    await kit.http().asOwner(a());
    await merge(newer.codOrderId);

    // Act
    const restore = await kit.http().rest('PATCH', `/orders/${newer.codOrderId}`, { status: 'pending' });

    // Assert
    expect(codeOf(restore)).toEqual([409, C.ORDER_MERGE_RESTORE_REFUSED]);
    expect(await kit.rowOf(newer.codOrderId)).toMatchObject({ status: 'Cancelled' });
    expect(await kit.rowOf(older.codOrderId)).toMatchObject({ itemCount: 2 });
  });

  it("refuses Vendure's own transitionOrderToState restore of the merged-away order too (D4810)", async () => {
    // Arrange
    const older = await placeFor('0555700010');
    const newer = await placeFor('0555700010');
    await kit.http().asOwner(a());
    await merge(newer.codOrderId);
    const stockBefore = await kit.stockOf(kit.variantOf(store()));

    // Act
    const answer = await kit.moveAsSuperAdmin(newer.orderId, 'Pending');

    // Assert
    expect(answer.__typename).toBe('OrderStateTransitionError');
    expect(await kit.rowOf(newer.codOrderId)).toMatchObject({ status: 'Cancelled' });
    expect(await kit.rowOf(older.codOrderId)).toMatchObject({ status: 'Pending', itemCount: 2 });
    expect(await kit.stockOf(kit.variantOf(store()))).toEqual(stockBefore);
  });

  it("gives the merged order's offer use back and keeps the kept order's one for the summed cart", async () => {
    // Arrange
    const older = await placeFor('0555700011', 2, tiered);
    const newer = await placeFor('0555700011', 2, tiered);
    await kit.http().asOwner(a());
    const placed = await usageOf();

    // Act
    const answer = await merge(newer.codOrderId);

    // Assert
    expect(answer.status).toBe(200);
    expect(await usageOf()).toBe(Number(placed) - 1);
    expect(await kit.rowOf(older.codOrderId)).toMatchObject({ itemCount: 4, offerIds: [offerId] });
  });

  it("keeps the older order's five codes only and gives the newer order's code use back (D4802, issue 620)", async () => {
    // Arrange: six single-variant code offers that stack; the older order holds five codes, the newer one the sixth.
    const scope = { businessId: toBusinessId(a().businessId), storeId: toStoreId(store().id) };
    const ctx = asOffersContext(await storeContext(suite.app, store(), 'admin'));
    const offers = suite.app.get(OfferAdminService);
    const coded: { variantId: string; code: string; offerId: string }[] = [];
    for (const n of [1, 2, 3, 4, 5, 6]) {
      const code = `MERGE${String(n)}`;
      const variantId = await aTrackedVariant(suite.app, store(), `Merge coded ${String(n)}`, {
        listPrice: 2_000,
        stockOnHand: 10,
      });
      const draft = await offers.createDraft(ctx, scope, {
        kind: 'product_discount',
        title: code,
        config: { valueType: 'percent', value: 5, appliesTo: 'targets' },
        targets: [{ refType: 'variant', refId: variantId }],
        combinesWith: { product: true },
        method: 'codes',
      });
      await offers.publish(ctx, scope, draft.id);
      await suite.app.get(OfferCodesService).add(ctx, scope, draft.id, [{ code, usageLimit: 5 }]);
      coded.push({ variantId, code, offerId: draft.id });
    }
    const placeCoded = async (picked: typeof coded) => {
      const orderItems = picked.map(({ variantId }) => ({ variantId, quantity: 1 }));
      const extra = { orderItems, codes: picked.map(({ code }) => code) };
      const spec = { variantId: orderItems[0]?.variantId ?? '', phone: '0555700013', extra };
      const { draft } = await aQuotedDraft(suite.app, a(), store(), spec);
      const answer = await submit(suite.app, store().id, draft);
      if (answer.status !== 201) throw new Error(`placement answered ${String(answer.status)}`);
      return accepted(answer).id;
    };
    const usesOfCodes = async (): Promise<number[]> => {
      const rows = await kit
        .http()
        .sql<{ n: number }>(`SELECT "usageCount" AS n FROM offers_code WHERE code LIKE 'MERGE%' ORDER BY code`);
      return rows.map((row) => row.n);
    };
    const older = await placeCoded(coded.slice(0, 5));
    const newer = await placeCoded(coded.slice(5));
    await kit.http().asOwner(a());
    expect(await usesOfCodes()).toEqual([1, 1, 1, 1, 1, 1]);

    // Act
    const answer = await merge(newer);

    // Assert
    expect(answer.status).toBe(200);
    expect(await usesOfCodes()).toEqual([1, 1, 1, 1, 1, 0]);
    const kept = (await kit.rowOf(older)) as unknown as { itemCount: number; offerIds: string[] };
    expect(kept.itemCount).toBe(6);
    expect([...kept.offerIds].sort()).toEqual(
      coded
        .slice(0, 5)
        .map(({ offerId }) => offerId)
        .sort(),
    );
  });

  it('rolls the cancel back when the kept order’s edit refuses: the other order, its stock and uses as they were', async () => {
    // Arrange
    const older = await placeFor('0555700012', 2, tieredScarce);
    const newer = await placeFor('0555700012', 2, tieredScarce);
    await kit.http().asOwner(a());
    // One unit is gone since placement, so the kept order cannot also hold the newer one's two (stock 422).
    await kit.http().sql('UPDATE stock_level SET "stockOnHand" = 3 WHERE "productVariantId" = $1', [tieredScarce]);
    const before = {
      stock: await kit.stockOf(tieredScarce),
      usage: await usageOf(),
      activity: await kit.http().activityCount(a(), MERGED),
      older: await kit.rowOf(older.codOrderId),
      newer: await kit.rowOf(newer.codOrderId),
    };

    // Act
    const answer = await merge(newer.codOrderId);

    // Assert
    expect(codeOf(answer)).toEqual([422, C.ORDER_OUT_OF_STOCK]);
    expect(await kit.rowOf(newer.codOrderId)).toEqual(before.newer);
    expect(await kit.rowOf(older.codOrderId)).toEqual(before.older);
    const [vendure] = await kit
      .http()
      .sql<{ state: string }>('SELECT state FROM "order" WHERE id = $1', [newer.orderId]);
    expect(vendure?.state).toBe('Pending');
    expect(await kit.stockOf(tieredScarce)).toEqual(before.stock);
    expect(await usageOf()).toBe(before.usage);
    expect(await kit.editRowsOf(newer.codOrderId)).toEqual([]);
    expect(await kit.editRowsOf(older.codOrderId)).toEqual([]);
    expect(await kit.topicsOf(newer.codOrderId)).toEqual(['order.placed']);
    expect(await kit.topicsOf(older.codOrderId)).toEqual(['order.placed']);
    expect(await kit.http().activityCount(a(), MERGED)).toBe(before.activity);
  });

  it('merges when the stock holds exactly both orders’ units: the newer order is cancelled first (D4809)', async () => {
    // Arrange
    const scarce = await aTrackedVariant(suite.app, store(), 'Scarce kaftan', { listPrice: 2_500, stockOnHand: 3 });
    const older = await placeFor('0555700003', 1, scarce);
    const newer = await placeFor('0555700003', 2, scarce);
    await kit.http().asOwner(a());

    // Act
    const answer = await merge(newer.codOrderId);

    // Assert
    expect(answer.status).toBe(200);
    expect(await kit.rowOf(older.codOrderId)).toMatchObject({ itemCount: 3 });
    expect(await kit.stockOf(scarce)).toMatchObject({ onHand: 3, allocated: 3 });
  });

  it('loses no units when two merges race: a double click answers 409 once, two twins both join the oldest', async () => {
    // Arrange
    const variantId = kit.variantOf(store());
    const oldest = await placeFor('0555700004');
    const clicked = await placeFor('0555700004', 2);
    const first = await placeFor('0555700005');
    const second = await placeFor('0555700005', 2);
    const third = await placeFor('0555700005', 3);
    await kit.http().asOwner(a());

    // Act
    const doubleClick = await Promise.all([merge(clicked.codOrderId), merge(clicked.codOrderId)]);
    const chained = await Promise.all([merge(second.codOrderId), merge(third.codOrderId)]);

    // Assert
    expect(doubleClick.map((answer) => answer.status).sort()).toEqual([200, 409]);
    expect(await pendingUnitsOf('+213555700004', variantId)).toBe(3);
    expect(await kit.rowOf(oldest.codOrderId)).toMatchObject({ status: 'Pending', itemCount: 3 });
    expect(chained.map((answer) => answer.status)).toEqual([200, 200]);
    expect(await pendingUnitsOf('+213555700005', variantId)).toBe(6);
    expect(await kit.rowOf(first.codOrderId)).toMatchObject({ status: 'Pending', itemCount: 6 });
  });

  it('answers 409 for an order with no twin or no longer pending, and writes nothing', async () => {
    // Arrange
    const alone = await placeFor('0555700006');
    const cancelled = await placeFor('0555700007');
    await placeFor('0555700007');
    await kit.http().asOwner(a());
    await kit.http().rest('POST', `/orders/cancel/${cancelled.codOrderId}`, {});
    const activityBefore = await kit.http().activityCount(a(), MERGED);

    // Act
    const noTwin = await merge(alone.codOrderId);
    const notPending = await merge(cancelled.codOrderId);

    // Assert
    expect(codeOf(noTwin)).toEqual([409, C.ORDER_MERGE_NO_TWIN]);
    expect(codeOf(notPending)).toEqual([409, C.ORDER_MERGE_NOT_PENDING]);
    expect(await kit.http().activityCount(a(), MERGED)).toBe(activityBefore);
  });

  it('answers 403 without orders.cancel, and 404 for another business or a store out of reach', async () => {
    // Arrange
    const older = await placeFor('0555700008');
    const newer = await placeFor('0555700008');
    const before = [await kit.rowOf(older.codOrderId), await kit.rowOf(newer.codOrderId)];

    // Act
    await kit.http().asMember(a(), ['orders.view', 'orders.view-all', 'orders.edit']);
    const noCancel = await merge(newer.codOrderId);
    const grants = ['orders.view', 'orders.view-all', 'orders.edit', 'orders.cancel'] as const;
    await kit.http().asMember(a(), grants, [a().stores[1]]);
    const otherStore = await merge(newer.codOrderId);
    await kit.http().asOwner(suite.fixtures.b);
    const foreign = await merge(newer.codOrderId);

    // Assert
    expect(noCancel.status).toBe(403);
    expect(codeOf(otherStore)).toEqual([404, C.ORDER_NOT_FOUND]);
    expect(codeOf(foreign)).toEqual([404, C.ORDER_NOT_FOUND]);
    expect([await kit.rowOf(older.codOrderId), await kit.rowOf(newer.codOrderId)]).toEqual(before);
  });
});

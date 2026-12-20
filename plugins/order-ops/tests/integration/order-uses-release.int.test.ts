import { asOperationContext as asOffersContext, OfferAdminService, OfferCodesService } from '@cod/plugin-offers';
import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import { toBusinessId, toStoreId } from '@cod/shared';
import type { BusinessFixture, StoreFixture } from '@cod/testing';
import { beforeAll, describe, expect, it } from 'vitest';
import { ORDER_OPS_ERROR_CODES as C } from '../../domain/constants';
import { accepted, aQuotedDraft, submit } from '../../../order-intake/tests/integration/order-intake-http-kit';
import { aTrackedVariant, storeContext } from '../../../order-intake/tests/integration/order-mechanics-kit';
import { orderActionsSuite } from './order-actions-kit';
import { orderEditKit } from './order-edit-kit';
import { fieldsOf, type RestAnswer } from './settings-api-kit';

const suite = orderActionsSuite(993, 'test-order-uses-release', {
  plugins: [RbacPlugin],
  partitionedSchemas: [ACTIVITY_LOG_SCHEMA],
});
const kit = orderEditKit(suite);

/** A code with room for every order of the file, and one a single order uses up. */
const ROOMY = 'ROOMY50';
const ONCE = 'ONCE1';

/** One business's first store set up with a limited automatic offer and a code offer with limited codes. */
interface LimitedStore {
  readonly business: BusinessFixture;
  readonly store: StoreFixture;
  readonly offerId: string;
  readonly codeOfferId: string;
  readonly plain: string;
  readonly coded: string;
}

/** `business`'s first store: a 10 % automatic offer limited to 100 uses and a 5 % code offer, combinable, on two variants. */
async function limitedStoreOf(business: BusinessFixture): Promise<LimitedStore> {
  const store = business.stores[0];
  const plain = await aTrackedVariant(suite.app, store, 'Uses plain', { listPrice: 2_000, stockOnHand: 50 });
  const coded = await aTrackedVariant(suite.app, store, 'Uses coded', { listPrice: 3_000, stockOnHand: 50 });
  const scope = { businessId: toBusinessId(business.businessId), storeId: toStoreId(store.id) };
  const ctx = asOffersContext(await storeContext(suite.app, store, 'admin'));
  const offers = suite.app.get(OfferAdminService);
  const target = (refId: string) => [{ refType: 'variant' as const, refId }];
  const config = (value: number) => ({ valueType: 'percent' as const, value, appliesTo: 'targets' as const });
  const auto = await offers.createDraft(ctx, scope, {
    kind: 'product_discount',
    title: 'Limited ten',
    config: config(10),
    targets: target(plain),
    totalUsageLimit: 100,
    combinesWith: { product: true },
  });
  const codeOffer = await offers.createDraft(ctx, scope, {
    kind: 'product_discount',
    method: 'codes',
    title: 'Coded five',
    config: config(5),
    targets: target(coded),
    combinesWith: { product: true },
  });
  await offers.publish(ctx, scope, auto.id);
  await offers.publish(ctx, scope, codeOffer.id);
  await suite.app.get(OfferCodesService).add(ctx, scope, codeOffer.id, [
    { code: ROOMY, usageLimit: 50 },
    { code: ONCE, usageLimit: 1 },
  ]);
  return { business, store, offerId: auto.id, codeOfferId: codeOffer.id, plain, coded };
}

/**
 * Cancel and restore give back and take again an order's offer and code uses (D2447, issue 528, D4900–D4903), on a
 * real placed order with a limited automatic offer and a limited code, in the move's own transaction.
 */
describe('offer and code uses on cancel and restore', () => {
  let a: LimitedStore;
  let b: LimitedStore;
  beforeAll(async () => {
    a = await limitedStoreOf(suite.fixtures.a);
    b = await limitedStoreOf(suite.fixtures.b);
  });

  /** Places one of each variant with `code` for the buyer `phone` in `on`'s store. */
  const placeFor = async (on: LimitedStore, phone: string, code: string = ROOMY) => {
    const items = [
      { variantId: on.plain, quantity: 1 },
      { variantId: on.coded, quantity: 1 },
    ];
    const spec = { variantId: on.plain, phone, extra: { orderItems: items, codes: [code] } };
    const { draft } = await aQuotedDraft(suite.app, on.business, on.store, spec);
    const answer = await submit(suite.app, on.store.id, draft);
    if (answer.status !== 201) throw new Error(`placement answered ${String(answer.status)}`);
    const codOrderId = accepted(answer).id;
    const [row] = await kit
      .http()
      .sql<{ orderId: number }>('SELECT "orderId" FROM cod_order WHERE id = $1', [codOrderId]);
    return { codOrderId, orderId: String(row?.orderId) };
  };

  /** The automatic offer's and the code's stored use counts in `on`'s store. */
  const usesOf = async (on: LimitedStore, code: string = ROOMY) => {
    const [offer] = await kit
      .http()
      .sql<{ n: number }>('SELECT "usageCount" AS n FROM offers_offer WHERE id = $1', [on.offerId]);
    const [coded] = await kit
      .http()
      .sql<{ n: number }>('SELECT "usageCount" AS n FROM offers_code WHERE "offerId" = $1 AND code = $2', [
        on.codeOfferId,
        code,
      ]);
    return { offer: offer?.n, code: coded?.n };
  };

  const cancel = (codOrderId: string): Promise<RestAnswer> =>
    kit.http().rest('POST', `/orders/cancel/${codOrderId}`, {});
  const restore = (codOrderId: string): Promise<RestAnswer> =>
    kit.http().rest('PATCH', `/orders/${codOrderId}`, { status: 'pending' });

  it('takes one use of the offer and the code at placement and gives both back on cancel, once', async () => {
    // Arrange
    const before = await usesOf(a);
    const order = await placeFor(a, '0555710001');
    const placed = await usesOf(a);
    await kit.http().asOwner(a.business);

    // Act
    const first = await cancel(order.codOrderId);
    const cancelled = await usesOf(a);
    const again = await cancel(order.codOrderId);

    // Assert
    expect(await kit.rowOf(order.codOrderId)).toMatchObject({ status: 'Cancelled' });
    expect(placed).toEqual({ offer: Number(before.offer) + 1, code: Number(before.code) + 1 });
    expect([first.status, again.status]).toEqual([200, 200]);
    expect(cancelled).toEqual(before);
    expect(await usesOf(a)).toEqual(before);
  });

  it('takes the uses again on restore, and a second cancel gives them back again', async () => {
    // Arrange
    const order = await placeFor(a, '0555710002');
    await kit.http().asOwner(a.business);
    await cancel(order.codOrderId);
    const cancelled = await usesOf(a);

    // Act
    const restored = await restore(order.codOrderId);
    const afterRestore = await usesOf(a);
    await cancel(order.codOrderId);

    // Assert
    expect(restored.status).toBe(200);
    expect(afterRestore).toEqual({ offer: Number(cancelled.offer) + 1, code: Number(cancelled.code) + 1 });
    expect(await usesOf(a)).toEqual(cancelled);
  });

  it('refuses a restore once its code was used up meanwhile (422) and leaves the order and the counts as they were', async () => {
    // Arrange
    const first = await placeFor(a, '0555710003', ONCE);
    await kit.http().asOwner(a.business);
    await cancel(first.codOrderId);
    await placeFor(a, '0555710004', ONCE);
    await kit.http().asOwner(a.business);
    const before = { uses: await usesOf(a, ONCE), stock: await kit.stockOf(a.plain) };

    // Act
    const refused = await restore(first.codOrderId);

    // Assert
    expect([refused.status, fieldsOf(refused)['code']]).toEqual([422, C.RESTORE_OFFER_LIMIT]);
    expect(await kit.rowOf(first.codOrderId)).toMatchObject({ status: 'Cancelled' });
    expect(await usesOf(a, ONCE)).toEqual(before.uses);
    expect(await kit.stockOf(a.plain)).toEqual(before.stock);
  });

  it("gives the uses back on Vendure's own transitionOrderToState cancel too", async () => {
    // Arrange
    const before = await usesOf(a);
    const order = await placeFor(a, '0555710005');

    // Act
    const answer = await kit.moveAsSuperAdmin(order.orderId, 'Cancelled');

    // Assert
    expect(answer.__typename).toBe('Order');
    expect(await usesOf(a)).toEqual(before);
  });

  it('counts the merged-away order’s uses back once: the kept order still holds its own', async () => {
    // Arrange
    const before = await usesOf(a);
    const older = await placeFor(a, '0555710006');
    const newer = await placeFor(a, '0555710006');
    await kit.http().asOwner(a.business);

    // Act
    const merged = await kit.http().rest('POST', `/orders/${newer.codOrderId}/merge`);

    // Assert
    expect(merged.status).toBe(200);
    const kept = await kit.rowOf(older.codOrderId);
    expect(kept['status']).toBe('Pending');
    expect([...(kept['offerIds'] as string[])].sort()).toEqual([a.offerId, a.codeOfferId].sort());
    expect(await usesOf(a)).toEqual({ offer: Number(before.offer) + 1, code: Number(before.code) + 1 });
  });

  it("gives business B's uses back on B's cancel and leaves business A's counts alone", async () => {
    // Arrange
    const order = await placeFor(b, '0555710007');
    const placedB = await usesOf(b);
    const beforeA = await usesOf(a);
    await kit.http().asOwner(b.business);

    // Act
    const answer = await cancel(order.codOrderId);

    // Assert
    expect(answer.status).toBe(200);
    expect(await usesOf(b)).toEqual({ offer: Number(placedB.offer) - 1, code: Number(placedB.code) - 1 });
    expect(await usesOf(a)).toEqual(beforeA);
  });
});

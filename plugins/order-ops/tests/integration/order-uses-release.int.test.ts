import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import gql from 'graphql-tag';
import { beforeAll, describe, expect, it } from 'vitest';
import { ORDER_OPS_ERROR_CODES as C } from '../../domain/constants';
import { orderActionsSuite } from './order-actions-kit';
import { orderEditKit } from './order-edit-kit';
import { DOOMED, type LimitedStore, ONCE, orderUsesKit } from './order-uses-kit';
import { fieldsOf } from './settings-api-kit';

const suite = orderActionsSuite(993, 'test-order-uses-release', {
  plugins: [RbacPlugin],
  partitionedSchemas: [ACTIVITY_LOG_SCHEMA],
});
const kit = orderEditKit(suite);
const { limitedStoreOf, placeFor, usesOf, offerUsesOf, cancel, restore, merge } = orderUsesKit(suite, kit);

/** Vendure's own whole-order `cancelOrder`, as the superadmin: the answer's type. */
async function cancelAsSuperAdmin(orderId: string): Promise<string> {
  const { adminClient } = suite.environment;
  await adminClient.asSuperAdmin();
  const answer = await adminClient.query<{ cancelOrder: { __typename: string } }>(
    gql`
      mutation Cancel($id: ID!) {
        cancelOrder(input: { orderId: $id }) {
          __typename
        }
      }
    `,
    { id: orderId },
  );
  return answer.cancelOrder.__typename;
}

/**
 * Cancel and restore give back and take again an order's offer and code uses (D2447, issue 528, D4900–D4907), on a
 * real placed order with limited automatic offers and limited codes, in the move's own transaction.
 */
describe('offer and code uses on cancel and restore', () => {
  let a: LimitedStore;
  let b: LimitedStore;
  beforeAll(async () => {
    a = await limitedStoreOf(suite.fixtures.a);
    b = await limitedStoreOf(suite.fixtures.b);
  });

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

  it('restores an order whose code was deleted after the cancel, taking the offer uses again (D4907)', async () => {
    // Arrange
    const order = await placeFor(a, '0555710008', DOOMED);
    await kit.http().asOwner(a.business);
    await cancel(order.codOrderId);
    await kit.http().sql('DELETE FROM offers_code WHERE "offerId" = $1 AND code = $2', [a.codeOfferId, DOOMED]);
    const before = await offerUsesOf(a.offerId);

    // Act
    const restored = await restore(order.codOrderId);

    // Assert
    expect(restored.status).toBe(200);
    expect(await kit.rowOf(order.codOrderId)).toMatchObject({ status: 'Pending' });
    expect(await offerUsesOf(a.offerId)).toBe(Number(before) + 1);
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

  it("gives the uses and the units back on Vendure's own cancelOrder, which frees the stock first (D4905)", async () => {
    // Arrange
    const before = { uses: await usesOf(a), stock: await kit.stockOf(a.plain) };
    const order = await placeFor(a, '0555710009');

    // Act
    const answer = await cancelAsSuperAdmin(order.orderId);

    // Assert
    expect(answer).toBe('Order');
    expect(await kit.rowOf(order.codOrderId)).toMatchObject({ status: 'Cancelled' });
    expect(await usesOf(a)).toEqual(before.uses);
    expect(await kit.stockOf(a.plain)).toEqual(before.stock);
  });

  it('gives back the offer an edit moved the order to, not the one it was placed with', async () => {
    // Arrange
    const order = await placeFor(a, '0555710010');
    await kit.http().asOwner(a.business);
    const lines = [
      { variantId: a.other, quantity: 1 },
      { variantId: a.coded, quantity: 1 },
    ];
    const edited = await kit.editAtPreview(order.codOrderId, await kit.bodyOf(order.codOrderId, lines));
    const afterEdit = { placed: await offerUsesOf(a.offerId), other: await offerUsesOf(a.otherOfferId) };

    // Act
    const answer = await cancel(order.codOrderId);

    // Assert
    expect([edited.answer.status, answer.status]).toEqual([200, 200]);
    expect(await offerUsesOf(a.offerId)).toBe(afterEdit.placed);
    expect(await offerUsesOf(a.otherOfferId)).toBe(Number(afterEdit.other) - 1);
  });

  it('counts the merged-away order’s uses back once: the kept order still holds its own', async () => {
    // Arrange
    const before = await usesOf(a);
    const older = await placeFor(a, '0555710006');
    const newer = await placeFor(a, '0555710006');
    await kit.http().asOwner(a.business);

    // Act
    const merged = await merge(newer.codOrderId);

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

import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import type { StoreFixture } from '@cod/testing';
import { describe, expect, it } from 'vitest';
import { keyed, orderActionsKit, orderActionsSuite } from './order-actions-kit';
import { fieldsOf, type RestAnswer } from './settings-api-kit';

const suite = orderActionsSuite(980, 'test-order-duplicate-refusals', {
  plugins: [RbacPlugin],
  partitionedSchemas: [ACTIVITY_LOG_SCHEMA],
});
const kit = orderActionsKit(suite);

const CLIENT = {
  name: 'Amina Buyer',
  phone: '+213555123456',
  wilayaCode: '16',
  communeOns: '1601',
  deliveryType: 'home',
};
const bodyOf = (variantId: string) => ({ orderClient: CLIENT, orderItems: [{ variantId, quantity: 1 }] });
const answerOf = (answer: RestAnswer): [number, unknown] => [answer.status, fieldsOf(answer)['code']];

/** The prefill and the duplicate of an order whose store, variant or delivery changed since (T11 review, D4123). */
describe('duplicate refusals and prefill availability', () => {
  const a = () => suite.fixtures.a;
  // The second store, so the changes below never reach the files' other tests on the first.
  const store = (): StoreFixture => a().stores[1];
  const sql = (statement: string, parameters: readonly unknown[]) => kit.http().sql(statement, parameters);
  const prefillOf = (id: string) => kit.http().rest('GET', `/orders/${id}/duplicate-prefill`);
  const duplicateOf = (id: string) =>
    kit.http().rest('POST', `/orders/${id}/duplicate`, bodyOf(kit.variantOf(store())), keyed());

  it('names a disabled variant in the prefill and refuses its duplicate as out of stock', async () => {
    // Arrange
    const source = await kit.place(store());
    await kit.http().asOwner(a());
    await sql('UPDATE product_variant SET enabled = false WHERE id = $1', [kit.variantOf(store())]);

    // Act
    const prefill = await prefillOf(source.codOrderId);
    const duplicate = await duplicateOf(source.codOrderId);
    await sql('UPDATE product_variant SET enabled = true WHERE id = $1', [kit.variantOf(store())]);

    // Assert
    expect(prefill.status).toBe(200);
    expect(fieldsOf(prefill)['calculated']).toMatchObject({
      lineProblems: [{ variantId: kit.variantOf(store()), reason: 'not-available' }],
      deliveryPriced: true,
    });
    expect(answerOf(duplicate)).toEqual([422, 'order-ops.order-out-of-stock']);
  });

  it('marks an unpriced delivery in the prefill and refuses its duplicate as delivery unavailable', async () => {
    // Arrange
    const source = await kit.place(store());
    await kit.http().asOwner(a());
    const toggle = (enabled: boolean) =>
      sql(`UPDATE delivery_fee_rate SET "deliveryEnabled" = $1 WHERE "storeId" = $2 AND "provinceCode" = '16'`, [
        enabled,
        store().id,
      ]);
    await toggle(false);

    // Act
    const prefill = await prefillOf(source.codOrderId);
    const duplicate = await duplicateOf(source.codOrderId);
    await toggle(true);

    // Assert
    expect(fieldsOf(prefill)['calculated']).toMatchObject({ lineProblems: [], deliveryPriced: false });
    expect(answerOf(duplicate)).toEqual([422, 'order-ops.delivery-unavailable']);
  });

  const count = async () =>
    (await sql('SELECT count(*)::int AS n FROM cod_order WHERE "storeId" = $1', [store().id]))[0];

  it('answers a store without its COD delivery method as store unavailable, never 500, placing nothing', async () => {
    // Arrange
    const source = await kit.place(store());
    await kit.http().asOwner(a());
    const before = await count();
    const [method] = await kit.http().sql<{ shippingMethodId: number; channelId: number }>(
      `SELECT j.* FROM shipping_method_channels_channel j JOIN shipping_method m ON m.id = j."shippingMethodId"
        JOIN store s ON s."channelId" = j."channelId" WHERE m.code = 'cod-delivery' AND s.id = $1`,
      [store().id],
    );
    await sql('DELETE FROM shipping_method_channels_channel WHERE "shippingMethodId" = $1 AND "channelId" = $2', [
      method?.shippingMethodId,
      method?.channelId,
    ]);

    // Act
    const answer = await duplicateOf(source.codOrderId);
    await sql('INSERT INTO shipping_method_channels_channel ("shippingMethodId", "channelId") VALUES ($1, $2)', [
      method?.shippingMethodId,
      method?.channelId,
    ]);

    // Assert
    expect(answerOf(answer)).toEqual([409, 'order-ops.store-unavailable']);
    expect(await count()).toEqual(before);
  });

  it("keeps an archived store's orders out of reach: not found, never 500 (D4123)", async () => {
    // Arrange
    const source = await kit.place(store());
    await kit.http().asOwner(a());
    const before = await count();
    await sql(`UPDATE store SET status = 'archived' WHERE id = $1`, [store().id]);

    // Act
    const answers = [await prefillOf(source.codOrderId), await duplicateOf(source.codOrderId)];
    await sql(`UPDATE store SET status = 'active' WHERE id = $1`, [store().id]);

    // Assert
    expect(answers.map(answerOf)).toEqual([
      [404, 'order-ops.order-not-found'],
      [404, 'order-ops.order-not-found'],
    ]);
    expect(await count()).toEqual(before);
  });
});

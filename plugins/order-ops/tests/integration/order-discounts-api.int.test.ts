import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import type { StoreFixture } from '@cod/testing';
import { describe, expect, it } from 'vitest';
import { ORDER_OPS_ERROR_CODES as C } from '../../domain/constants';
import { orderActionsSuite } from './order-actions-kit';
import { orderEditKit } from './order-edit-kit';
import { fieldsOf } from './settings-api-kit';

const suite = orderActionsSuite(956, 'test-order-discounts-api', {
  plugins: [RbacPlugin],
  partitionedSchemas: [ACTIVITY_LOG_SCHEMA],
});
const kit = orderEditKit(suite);

describe('manual discounts and delivery options over the API (P4.S3 Task 6, D4303)', () => {
  const a = () => suite.fixtures.a;
  const store = (): StoreFixture => a().stores[0];
  const variant = () => kit.variantOf(store());
  const totalOf = async (codOrderId: string) => Number((await kit.rowOf(codOrderId))['total']);
  /** Adds a discount at `expectedTotal`, by default the order's stored total. */
  const discount = async (codOrderId: string, body: { amount: number; note: string }, expectedTotal?: number) =>
    kit.http().rest('POST', `/orders/${codOrderId}/discounts`, {
      ...body,
      expectedTotal: expectedTotal ?? (await totalOf(codOrderId)),
    });
  const removeAt = (codOrderId: string, discountId: string, expectedTotal: number) =>
    kit.http().rest('DELETE', `/orders/${codOrderId}/discounts/${discountId}?expectedTotal=${String(expectedTotal)}`);
  const discountRowsOf = (codOrderId: string) =>
    kit
      .http()
      .sql<{ amount: number }>('SELECT amount FROM order_manual_discount WHERE "codOrderId" = $1', [codOrderId]);

  it('takes exactly the amount off Vendure, the payment and the read model, and gives it back on delete', async () => {
    // Arrange
    const order = await kit.place(store());
    const placed = Number((await kit.rowOf(order.codOrderId))['total']);
    await kit.http().asOwner(a());

    // Act
    const added = await discount(order.codOrderId, { amount: 500, note: 'Late delivery' });
    const after = await kit.vendureOf(order.orderId);
    const discountId = String((fieldsOf(added)['discount'] as Record<string, unknown>)['id']);
    const removed = await removeAt(order.codOrderId, discountId, placed - 500);

    // Assert
    expect(added.status).toBe(201);
    expect((fieldsOf(added)['totals'] as { total: number }).total).toBe(placed - 500);
    expect([after.total, after.payments]).toEqual([placed - 500, [{ amount: placed - 500, state: 'Authorized' }]]);
    expect([removed.status, fieldsOf(removed)['total']]).toEqual([200, placed]);
    expect((await kit.vendureOf(order.orderId)).total).toBe(placed);
    expect(await kit.rowOf(order.codOrderId)).toMatchObject({ total: placed });
    expect(await discountRowsOf(order.codOrderId)).toEqual([]);
    expect(await kit.topicsOf(order.codOrderId)).toEqual(['order.placed', 'order.edited', 'order.edited']);
    const rows = await kit.editRowsOf(order.codOrderId);
    expect(rows.map((row) => [row['changedFields'], row['totalAfter'], row['manualDiscount']])).toEqual([
      [['manualDiscount', 'total'], placed - 500, 500],
      [['manualDiscount', 'total'], placed, 0],
    ]);
    expect(JSON.stringify(rows)).not.toContain('Late delivery');
  });

  it('refuses a retried add and a delete asked on a stale total with 409 and the stored total, taking off once', async () => {
    // Arrange
    const order = await kit.place(store());
    const placed = await totalOf(order.codOrderId);
    await kit.http().asOwner(a());
    const first = await discount(order.codOrderId, { amount: 500, note: 'Late delivery' }, placed);
    const discountId = String((fieldsOf(first)['discount'] as Record<string, unknown>)['id']);

    // Act
    const retried = await discount(order.codOrderId, { amount: 500, note: 'Late delivery' }, placed);
    const staleDelete = await removeAt(order.codOrderId, discountId, placed);
    const missingTotal = await kit.http().rest('DELETE', `/orders/${order.codOrderId}/discounts/${discountId}`);
    const viaGraphql = await kit.gql(
      'mutation ($id: String!, $input: CodOrderManualDiscountInput!) { addCodOrderDiscount(id: $id, input: $input) { totals { total } } }',
      { id: order.codOrderId, input: { amount: 500, note: 'Late delivery', expectedTotal: placed } },
    );

    // Assert
    expect([retried.status, fieldsOf(retried)['code']]).toEqual([409, C.ORDER_TOTAL_CHANGED]);
    expect(fieldsOf(retried)['preview']).toMatchObject({ after: { total: placed - 500 }, delta: 0 });
    expect([staleDelete.status, fieldsOf(staleDelete)['code']]).toEqual([409, C.ORDER_TOTAL_CHANGED]);
    expect(missingTotal.status).toBe(400);
    expect(viaGraphql.code).toBe(C.ORDER_TOTAL_CHANGED);
    expect(await discountRowsOf(order.codOrderId)).toEqual([{ amount: 500 }]);
    expect((await kit.vendureOf(order.orderId)).total).toBe(placed - 500);
  });

  it('keeps the manual discount over a later edit, which re-prices the cart', async () => {
    // Arrange
    const order = await kit.place(store());
    await kit.http().asOwner(a());
    await discount(order.codOrderId, { amount: 300, note: 'Goodwill' });

    // Act
    const body = await kit.bodyOf(order.codOrderId, [{ variantId: variant(), quantity: 2 }]);
    const { seen, answer } = await kit.editAtPreview(order.codOrderId, body);

    // Assert
    expect(answer.status).toBe(200);
    expect(seen.after.discounts).toBeGreaterThanOrEqual(300);
    expect((await kit.vendureOf(order.orderId)).total).toBe(seen.after.total);
    expect(await discountRowsOf(order.codOrderId)).toEqual([{ amount: 300 }]);
  });

  it('refuses a discount above the goods, and any discount once a fulfilment holds the units', async () => {
    // Arrange
    const order = await kit.place(store());
    await kit.http().asOwner(a());

    // Act
    const tooMuch = await discount(order.codOrderId, { amount: 2_501, note: 'All of it' });
    await kit.http().rest('POST', `/orders/confirm/${order.codOrderId}`);
    await kit.fulfil(store(), order.orderId);
    const dispatched = await discount(order.codOrderId, { amount: 100, note: 'Late' });

    // Assert
    expect([tooMuch.status, fieldsOf(tooMuch)['code']]).toEqual([422, C.MANUAL_DISCOUNT_EXCEEDS_GOODS]);
    expect([dispatched.status, fieldsOf(dispatched)['code']]).toEqual([409, C.ORDER_NOT_EDITABLE]);
    expect(await discountRowsOf(order.codOrderId)).toEqual([]);
  });

  it("answers 403 without orders.discount, 404 for another business's order and for another order's discount", async () => {
    // Arrange
    const [order, other] = [await kit.place(store()), await kit.place(store())];
    await kit.http().asOwner(a());
    const added = await discount(other.codOrderId, { amount: 100, note: 'Other' });
    const otherId = String((fieldsOf(added)['discount'] as Record<string, unknown>)['id']);

    // Act
    const crossOrder = await removeAt(order.codOrderId, otherId, await totalOf(order.codOrderId));
    await kit.http().asMember(a(), ['orders.view', 'orders.view-all', 'orders.edit']);
    const noPermission = await discount(order.codOrderId, { amount: 100, note: 'X' });
    await kit.http().asOwner(suite.fixtures.b);
    const foreign = await discount(order.codOrderId, { amount: 100, note: 'X' });
    const foreignDelete = await removeAt(other.codOrderId, otherId, await totalOf(other.codOrderId));

    // Assert
    expect([crossOrder.status, fieldsOf(crossOrder)['code']]).toEqual([404, C.MANUAL_DISCOUNT_NOT_FOUND]);
    expect(noPermission.status).toBe(403);
    expect([foreign.status, fieldsOf(foreign)['code']]).toEqual([404, C.ORDER_NOT_FOUND]);
    expect([foreignDelete.status, fieldsOf(foreignDelete)['code']]).toEqual([404, C.ORDER_NOT_FOUND]);
    expect(await discountRowsOf(other.codOrderId)).toEqual([{ amount: 100 }]);
    expect(await discountRowsOf(order.codOrderId)).toEqual([]);
  });

  it("quotes the order's parcel to a place and lists the active store's stop desks; another business's order is 404", async () => {
    // Arrange
    const order = await kit.place(store());
    await kit.http().asOwner(a());

    // Act
    const quote = await kit
      .http()
      .rest('GET', `/orders/${order.codOrderId}/shipping-quote?provinceCode=16&stopdesk=false`);
    const desks = await kit.http().rest('GET', '/orders/stopdesk-options?provinceCode=16');
    const invalid = await kit
      .http()
      .rest('GET', `/orders/${order.codOrderId}/shipping-quote?provinceCode=99&stopdesk=x`);
    const viaGraphql = await kit.gql(
      'query ($id: String!, $input: CodOrderShippingQuoteInput!) { codOrderShippingQuote(id: $id, input: $input) { price resolved } }',
      { id: order.codOrderId, input: { provinceCode: '16', stopdesk: false } },
    );
    await kit.http().asOwner(suite.fixtures.b);
    const foreign = await kit
      .http()
      .rest('GET', `/orders/${order.codOrderId}/shipping-quote?provinceCode=16&stopdesk=false`);

    // Assert
    expect(quote.status).toBe(200);
    expect(Object.keys(fieldsOf(quote)).sort()).toEqual(['price', 'resolved', 'source']);
    expect(viaGraphql.data?.['codOrderShippingQuote']).toMatchObject({ price: fieldsOf(quote)['price'] });
    expect(desks.status).toBe(200);
    const towns = desks.body as { isStopdesk: boolean; provinceCode: string }[];
    expect(towns.length).toBeGreaterThan(0);
    expect(towns.every((town) => town.isStopdesk && town.provinceCode === '16')).toBe(true);
    expect(invalid.status).toBe(400);
    expect([foreign.status, fieldsOf(foreign)['code']]).toEqual([404, C.ORDER_NOT_FOUND]);
  });
});

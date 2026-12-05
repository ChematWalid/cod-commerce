import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import type { StoreFixture } from '@cod/testing';
import { describe, expect, it } from 'vitest';
import { ORDER_OPS_ERROR_CODES as C } from '../../domain/constants';
import { orderActionsSuite } from './order-actions-kit';
import { orderEditKit, type PreviewBody } from './order-edit-kit';
import { fieldsOf } from './settings-api-kit';

const suite = orderActionsSuite(953, 'test-order-edit-api', {
  plugins: [RbacPlugin],
  partitionedSchemas: [ACTIVITY_LOG_SCHEMA],
});
const kit = orderEditKit(suite);

describe('editing an order over the API (P4.S3 Task 5, D4301, D4309)', () => {
  const a = () => suite.fixtures.a;
  const store = (): StoreFixture => a().stores[0];
  const variant = () => kit.variantOf(store());
  const twoUnits = () => [{ variantId: variant(), quantity: 2 }];

  it('previews, then applies a raise at the engine total as a non-move with a numbers-only timeline row', async () => {
    // Arrange
    const order = await kit.place(store());
    const placed = await kit.rowOf(order.codOrderId);
    await kit.http().asOwner(a());
    const stockBefore = await kit.stockOf(variant());
    const statusRows = await kit.eventsOf(order.codOrderId);

    // Act
    const { seen, answer } = await kit.editAtPreview(order.codOrderId, await kit.bodyOf(order.codOrderId, twoUnits()));

    // Assert
    expect(answer.status).toBe(200);
    expect(fieldsOf(answer)).toEqual(seen);
    expect(seen).toMatchObject({ fields: ['items', 'total'], drift: 0 });
    const total = seen.after.total;
    expect(await kit.rowOf(order.codOrderId)).toMatchObject({ total, itemCount: 2, status: 'Pending' });
    const vendure = await kit.vendureOf(order.orderId);
    expect(vendure.total).toBe(total);
    expect(vendure.payments).toEqual([{ amount: total, state: 'Authorized' }]);
    expect((await kit.stockOf(variant())).allocated).toBe(stockBefore.allocated + 1);
    expect(await kit.eventsOf(order.codOrderId)).toEqual([...statusRows, null]);
    expect(await kit.topicsOf(order.codOrderId)).toEqual(['order.placed', 'order.edited']);
    const [row] = await kit.editRowsOf(order.codOrderId);
    expect(row).toMatchObject({ totalBefore: placed['total'], totalAfter: total, qtyChanges: [`${variant()}:1:2`] });
    expect(JSON.stringify(row)).not.toMatch(new RegExp(`${String(placed['customerName'])}|555123456`));
    const timeline = fieldsOf(await kit.http().rest('GET', `/orders/${order.codOrderId}/timeline`));
    const events = timeline['events'] as {
      kind: string;
      changedFields: string[];
      diff: { totalAfter: number } | null;
    }[];
    const editEvent = events.find((event) => event.kind === 'edit');
    expect([editEvent?.changedFields, editEvent?.diff?.totalAfter]).toEqual([['items', 'total'], total]);
  });

  it('refuses a stale expected total with the fresh preview and writes nothing', async () => {
    // Arrange
    const order = await kit.place(store());
    await kit.http().asOwner(a());
    const before = await kit.rowOf(order.codOrderId);

    // Act
    const answer = await kit.edit(
      order.codOrderId,
      await kit.bodyOf(order.codOrderId, twoUnits(), { expectedTotal: 1 }),
    );

    // Assert
    expect([answer.status, fieldsOf(answer)['code']]).toEqual([409, C.ORDER_TOTAL_CHANGED]);
    expect((fieldsOf(answer)['preview'] as PreviewBody).after.total).toBeGreaterThan(Number(before['total']));
    expect(await kit.rowOf(order.codOrderId)).toEqual(before);
    expect(await kit.editRowsOf(order.codOrderId)).toEqual([]);
  });

  it('answers 403 without orders.edit, and 404 for another business or an order an assigned-only agent lacks', async () => {
    // Arrange
    const order = await kit.place(store());
    const body = await kit.bodyOf(order.codOrderId, twoUnits());

    // Act
    await kit.http().asMember(a(), ['orders.view', 'orders.view-all']);
    const noEdit = await kit.edit(order.codOrderId, body);
    await kit.http().asMember(a(), ['orders.view', 'orders.edit']);
    const unassigned = await kit.preview(order.codOrderId, body);
    await kit.http().asOwner(suite.fixtures.b);
    const foreign = await kit.edit(order.codOrderId, body);

    // Assert
    expect(noEdit.status).toBe(403);
    expect([unassigned.status, fieldsOf(unassigned)['code']]).toEqual([404, C.ORDER_NOT_FOUND]);
    expect([foreign.status, fieldsOf(foreign)['code']]).toEqual([404, C.ORDER_NOT_FOUND]);
    expect(await kit.rowOf(order.codOrderId)).toMatchObject({ itemCount: 1 });
  });

  it('takes a typed shipping price only with orders.discount, and keeps it over a later edit', async () => {
    // Arrange
    const order = await kit.place(store());
    const free = await kit.bodyOf(order.codOrderId, [{ variantId: variant(), quantity: 1 }], {
      shippingPrice: 0,
      shippingPriceSource: 'manual',
    });

    // Act
    await kit.http().asMember(a(), ['orders.view', 'orders.view-all', 'orders.edit']);
    const refused = await kit.edit(order.codOrderId, free);
    await kit.http().asOwner(a());
    const typed = await kit.editAtPreview(order.codOrderId, free);
    const later = await kit.editAtPreview(order.codOrderId, await kit.bodyOf(order.codOrderId, twoUnits()));

    // Assert
    expect([refused.status, fieldsOf(refused)['code']]).toEqual([403, C.DISCOUNT_PERMISSION_REQUIRED]);
    expect(typed.answer.status).toBe(200);
    expect(typed.seen.after.shipping).toBe(0);
    expect(later.answer.status).toBe(200);
    expect(later.seen.after.shipping).toBe(0);
    expect(await kit.rowOf(order.codOrderId)).toMatchObject({
      shippingPriceSource: 'manual',
      total: later.seen.after.total,
    });
    expect((await kit.vendureOf(order.orderId)).total).toBe(later.seen.after.total);
  });

  it('mirrors preview and edit on the Admin API, with the stable code of a stale total', async () => {
    // Arrange
    const order = await kit.place(store());
    await kit.http().asOwner(a());
    const input = await kit.bodyOf(order.codOrderId, twoUnits(), { expectedTotal: 1 });
    const variables = { id: order.codOrderId, input };

    // Act
    const previewed = await kit.gql(
      'query ($id: String!, $input: CodOrderEditInput!) { codOrderEditPreview(id: $id, input: $input) { delta fields } }',
      variables,
    );
    const stale = await kit.gql(
      'mutation ($id: String!, $input: CodOrderEditInput!) { editCodOrder(id: $id, input: $input) { delta } }',
      variables,
    );

    // Assert
    expect(previewed.data?.['codOrderEditPreview']).toMatchObject({ fields: ['items', 'total'] });
    expect(stale.code).toBe(C.ORDER_TOTAL_CHANGED);
    const fresh = stale.extensions?.['preview'] as PreviewBody | undefined;
    expect(fresh?.after.total).toBeGreaterThan(1);
  });

  it('refuses a variant of another store of the business and one of business B, and writes nothing', async () => {
    // Arrange
    const order = await kit.place(store());
    await kit.http().asOwner(a());
    const before = await kit.rowOf(order.codOrderId);
    const foreign = [kit.variantOf(a().stores[1]), kit.variantOf(suite.fixtures.b.stores[0])];

    // Act
    const answers = [];
    for (const variantId of foreign) {
      answers.push(await kit.edit(order.codOrderId, await kit.bodyOf(order.codOrderId, [{ variantId, quantity: 1 }])));
    }

    // Assert
    expect(answers.map((answer) => [answer.status, fieldsOf(answer)['code']])).toEqual([
      [422, C.EDIT_VARIANT_UNAVAILABLE],
      [422, C.EDIT_VARIANT_UNAVAILABLE],
    ]);
    expect(await kit.rowOf(order.codOrderId)).toEqual(before);
    expect(await kit.editRowsOf(order.codOrderId)).toEqual([]);
  });
});

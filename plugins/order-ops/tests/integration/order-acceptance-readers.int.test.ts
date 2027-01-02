import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import { beforeAll, describe, expect, it } from 'vitest';
import { orderActionsKit, orderActionsSuite } from './order-actions-kit';

const suite = orderActionsSuite(904, 'test-order-acceptance-readers', {
  plugins: [RbacPlugin],
  partitionedSchemas: [ACTIVITY_LOG_SCHEMA],
});
const kit = orderActionsKit(suite);

const DETAIL = `query ($id: String!) { codOrderDetail(id: $id) {
  acceptance { acceptanceId kind cash } pills { delivery payment } totals { total collected }
  items { quantity refusedQuantity components { refusedQuantity } } allowedActions
} }`;
const LIST = 'query ($query: JSON) { codOrderList(query: $query) { items { id total collect isPartlyAccepted } } }';

describe('what a buyer kept or paid, on the Admin API (P6.S6)', () => {
  beforeAll(async () => {
    await kit.http().sql('CREATE EXTENSION IF NOT EXISTS pg_trgm');
  });

  const ended = async (columns: string) => {
    const { codOrderId } = await kit.place(suite.fixtures.a.stores[0], 3);
    await kit.http().sql(`UPDATE cod_order SET total = 3500, ${columns} WHERE id = $1`, [codOrderId]);
    return codOrderId;
  };
  const partlyAccepted = async () => {
    const id = await ended(
      `status = 'Delivered', "deliveredAt" = now(), "acceptanceId" = 77, "acceptanceVersion" = 77, "acceptedTotal" = 2500`,
    );
    await kit.http().sql('UPDATE cod_order_item SET "acceptedQuantity" = 2 WHERE "codOrderId" = $1', [id]);
    return id;
  };
  const pageOf = async (id: string) => (await kit.gql(DETAIL, { id })).data?.['codOrderDetail'];
  const rowOf = async (id: string) => {
    const { data } = await kit.gql(LIST, { query: { ids: [id] } });
    return (data?.['codOrderList'] as { items: Record<string, unknown>[] }).items[0];
  };

  it('tells the cash, the refused unit and the mark of a partly accepted order', async () => {
    const id = await partlyAccepted();
    await kit.http().asOwner(suite.fixtures.a);

    expect(await pageOf(id)).toMatchObject({
      acceptance: { acceptanceId: '77', kind: 'partly-accepted', cash: 2_500 },
      pills: { delivery: 'partially_delivered', payment: 'collected' },
      totals: { total: 3_500, collected: 2_500 },
      items: [{ quantity: 3, refusedQuantity: 1 }],
      allowedActions: expect.arrayContaining(['correct_acceptance']) as string[],
    });
    expect(await rowOf(id)).toEqual({ id, total: 3_500, collect: 2_500, isPartlyAccepted: true });
  });

  it('tells the cash paid on a parcel that came back, and 0 of one that brought in none', async () => {
    const back = `status = 'Returned', "returnedAt" = now()`;
    const paid = await ended(`${back}, "acceptanceId" = 78, "acceptanceVersion" = 78, "returnedCash" = 500`);
    const unpaid = await ended(back);
    await kit.http().asOwner(suite.fixtures.a);

    expect(await pageOf(paid)).toMatchObject({
      acceptance: { kind: 'paid-on-return', cash: 500 },
      pills: { delivery: 'returned', payment: 'collected' },
      totals: { collected: 500 },
    });
    expect(await pageOf(unpaid)).toMatchObject({
      acceptance: null,
      pills: { delivery: 'returned', payment: 'not_due' },
      totals: { collected: 0 },
    });
    expect(await rowOf(paid)).toEqual({ id: paid, total: 3_500, collect: 500, isPartlyAccepted: null });
    expect(await rowOf(unpaid)).toMatchObject({ total: 3_500, collect: 0 });
  });

  it('is told to no other business', async () => {
    const id = await partlyAccepted();
    await kit.http().asOwner(suite.fixtures.b);

    expect((await kit.gql(DETAIL, { id })).code).toBe('order-ops.order-not-found');
    expect(await rowOf(id)).toBeUndefined();
  });
});

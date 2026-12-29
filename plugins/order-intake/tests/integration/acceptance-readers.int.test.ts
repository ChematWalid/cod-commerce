import { createTwoBusinesses, PLUGIN_TEST_INITIAL_DATA, type TwoBusinesses } from '@cod/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { BuyerOrders } from '../../infrastructure/buyer-orders.reader';
import { CodOrderDispatchReader } from '../../infrastructure/cod-order-dispatch.reader';
import { CodOrderReader } from '../../infrastructure/cod-order.reader';
import { projectionKit, storesOf } from './cod-order-projection-kit';
import { orderIntakeTestEnvironment } from './order-intake-test-plugins';

const BOOT_TIMEOUT_MS = 120_000;
const SNOWFLAKE_WORKER_ID = 905;
const PHONE = '+213661000035';
const PARTLY_ACCEPTED = `"deliveredAt" = now(), "acceptanceId" = 77, "acceptedTotal" = 2500`;

/** What the readers of `cod_order` say once a parcel ended (P6.S6, issue 811), on a real Postgres. */
describe('the readers of an ended order', () => {
  const { server, adminClient } = orderIntakeTestEnvironment(SNOWFLAKE_WORKER_ID, 'test-acceptance-readers');
  let fixtures: TwoBusinesses;
  let kit: ReturnType<typeof projectionKit>;

  beforeAll(async () => {
    await server.init({ initialData: PLUGIN_TEST_INITIAL_DATA, customerCount: 0 });
    fixtures = await createTwoBusinesses(adminClient);
    kit = projectionKit(server.app, 80_000);
  }, BOOT_TIMEOUT_MS);

  afterAll(async () => {
    await server.destroy();
  });

  const ended = async (status: string, columns: string): Promise<string> => {
    const { a } = fixtures;
    const { id } = await kit.seedOrder(a, a.stores[0], { phone: PHONE, status, total: 3_500 });
    await kit.sql(`UPDATE cod_order SET ${columns} WHERE id = $1`, [id]);
    return id;
  };

  it("say on a buyer's orders what each brought in where that is not its total", async () => {
    const { a, b } = fixtures;
    const partly = await ended('Delivered', PARTLY_ACCEPTED);
    const paid = await ended('Returned', '"returnedAt" = now(), "acceptanceId" = 78, "returnedCash" = 500');
    const lost = await ended('Returned', '"lostAt" = now()');
    const full = await ended('Delivered', '"deliveredAt" = now()');
    const ordersAs = async (business: typeof a) =>
      server.app
        .get(BuyerOrders)
        .ordersOf(await kit.scopeOf(business), [a.stores[0].id], PHONE, { offset: 0, limit: 10 });

    const { items } = await ordersAs(a);
    const theirs = await ordersAs(b);

    const rowOf = (id: string) => items.find((item) => item.id === id);
    expect(rowOf(partly)).toMatchObject({ total: 3_500, collected: 2_500, isPartlyAccepted: true });
    expect(rowOf(paid)).toMatchObject({ total: 3_500, collected: 500 });
    expect(rowOf(paid)).not.toHaveProperty('isPartlyAccepted');
    expect(rowOf(lost)).toMatchObject({ total: 3_500, collected: 0 });
    expect(rowOf(full)).toEqual({
      ...{ id: full, storeId: a.stores[0].id, orderNumber: null, status: 'Delivered', total: 3_500 },
      ...{ createdAt: expect.any(Date) as Date, itemCount: 2 },
    });
    expect(theirs.items).toEqual([]);
  });

  it('say beside each ordered quantity what the buyer refused, and count it for an export', async () => {
    const { a, b } = fixtures;
    const id = await ended('Delivered', PARTLY_ACCEPTED);
    const whole = await ended('Delivered', '"deliveredAt" = now()');
    await kit.packInto(id, '31', 4);
    await kit.sql('UPDATE cod_order_item_component SET "acceptedQuantity" = 1 WHERE "variantId" = 31');
    const scope = await kit.scopeOf(a);

    const [sent] = await server.app.get(CodOrderDispatchReader).findForDispatch(scope, storesOf(a), [id]);
    const page = await server.app.get(CodOrderReader).findForEdit(scope, id);
    const facts = await server.app.get(CodOrderReader).exportFactsOf(scope, [id, whole]);
    const theirs = await server.app.get(CodOrderReader).exportFactsOf(await kit.scopeOf(b), [id]);

    expect(sent?.items).toMatchObject([{ quantity: 2, components: [{ quantity: 4, refusedQuantity: 3 }] }]);
    expect(sent?.items[0]).not.toHaveProperty('refusedQuantity');
    expect(page?.items).toMatchObject([{ quantity: 2, packed: [{ quantity: 2, refusedQuantity: 3 }] }]);
    expect([facts.get(id)?.refusedUnits, facts.get(whole)?.refusedUnits]).toEqual([3, 0]);
    expect(theirs.size).toBe(0);
  });
});

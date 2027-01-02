import {
  type CodOrderEditFields,
  CodOrderProjector,
  CodOrderReader,
  FixedOrderLinesError,
} from '@cod/plugin-order-intake';
import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import { RequestTenantScope } from '@cod/plugin-tenancy';
import { toBusinessId } from '@cod/shared';
import { TransactionalConnection } from '@vendure/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { storeContext } from '../../../order-intake/tests/integration/order-mechanics-kit';
import { ORDER_OPS_ERROR_CODES as C } from '../../domain/constants';
import { fixedLinesKit } from './fixed-lines-kit';
import { orderActionsSuite } from './order-actions-kit';
import { orderEditKit } from './order-edit-kit';

const suite = orderActionsSuite(998, 'test-order-fixed-lines', {
  plugins: [RbacPlugin],
  partitionedSchemas: [ACTIVITY_LOG_SCHEMA],
});
const kit = orderEditKit(suite);
const { placeFor, discounted, goodsOf, editNote, attemptsOf, gqlAttemptsOf, merge } = fixedLinesKit(suite, kit);

const NOT_EDITABLE = [409, C.ORDER_NOT_EDITABLE];
/** Each fact that fixes an order's lines, alone. */
const FACTS = [
  `status = 'Delivered'`,
  `status = 'Returned'`,
  `status = 'Confirmed', "deliveredAt" = now()`,
  `status = 'Confirmed', "returnedAt" = now()`,
];
let phones = 0;
const aPhone = (): string => `05557700${String((phones += 1)).padStart(2, '0')}`;

const set = (codOrderId: string, columns: string) =>
  kit.http().sql(`UPDATE cod_order SET ${columns} WHERE id = $1`, [codOrderId]);

/** An order lines and all as its next edit would write it, on its store's channel. */
async function storedEdit(codOrderId: string) {
  const { a } = suite.fixtures;
  const scope = new RequestTenantScope(await storeContext(suite.app, a.stores[0], 'admin'), toBusinessId(a.businessId));
  const row = await suite.app.get(CodOrderReader).findForEdit(scope, codOrderId);
  if (row === null) throw new Error('no such order');
  const { items, ...order } = row;
  const { appliedOffers, shippingPriceSource } = order;
  const fields: CodOrderEditFields = {
    ...order,
    appliedOffers,
    hasDiscount: order.discountTotal > 0,
    offerIds: appliedOffers.map(({ offerId }) => offerId),
    shippingPriceSource: shippingPriceSource ?? 'quote',
  };
  return { scope, fields, items };
}

describe('the lines of an order whose goods can come back (P5.S3)', () => {
  beforeEach(() => kit.http().asOwner(suite.fixtures.a));

  it.each(FACTS)('refuses every line and price change with %s, and still takes a note', async (fact) => {
    // Arrange
    const order = await discounted(await placeFor(aPhone(), 2));
    await set(order.codOrderId, fact);
    const before = await goodsOf(order.codOrderId);

    // Act
    const attempts = Object.entries(await attemptsOf(order));
    const mutations = Object.values(await gqlAttemptsOf(order));
    const noted = await editNote(order.codOrderId, 'Call before noon');

    // Assert
    expect(attempts).toEqual(attempts.map(([name]) => [name, NOT_EDITABLE]));
    expect(mutations).toEqual(Array(4).fill(C.ORDER_NOT_EDITABLE));
    expect(noted).toEqual([200, undefined]);
    expect(await kit.rowOf(order.codOrderId)).toMatchObject({ buyerNote: 'Call before noon' });
    expect(await goodsOf(order.codOrderId)).toEqual(before);
  });

  it('keeps the line ids of an order still open when a note or a discount changes no line', async () => {
    // Arrange
    const order = await placeFor(aPhone(), 2);
    const { lines } = await goodsOf(order.codOrderId);

    // Act
    const noted = await editNote(order.codOrderId, 'Second floor');
    await discounted(order);

    // Assert
    expect(noted).toEqual([200, undefined]);
    expect((await goodsOf(order.codOrderId)).lines).toEqual(lines);
  });

  it('offers neither the edit nor the discount on the order page', async () => {
    // Arrange
    const order = await placeFor(aPhone());
    await set(order.codOrderId, `status = 'Confirmed', "returnedAt" = now()`);

    // Act
    const { body } = await kit.http().rest('GET', `/orders/${order.codOrderId}/detail`);

    // Assert
    expect(body).toMatchObject({ editable: false, editReach: 'note-only' });
    const { allowedActions } = body as { allowedActions: string[] };
    expect(allowedActions).toContain('duplicate');
    expect(allowedActions.filter((action) => action === 'edit' || action === 'discount')).toEqual([]);
  });

  it.each(['the older', 'the newer'])('merges nothing when %s order had its parcel back', async (side) => {
    // Arrange
    const phone = aPhone();
    const pair = [await placeFor(phone), await placeFor(phone)];
    const ids = pair.map(({ codOrderId }) => codOrderId);
    await set(ids[side === 'the older' ? 0 : 1] ?? '', `"returnedAt" = now()`);
    const before = await Promise.all(ids.map((id) => kit.rowOf(id)));

    // Act
    const answers = [await merge(ids[0] ?? ''), await merge(ids[1] ?? '')];

    // Assert
    expect(answers).toEqual([NOT_EDITABLE, NOT_EDITABLE]);
    expect(await Promise.all(ids.map((id) => kit.rowOf(id)))).toEqual(before);
  });

  it.each(FACTS)('throws in the projector itself when lines or a price are passed with %s', async (fact) => {
    // Arrange
    const { codOrderId } = await placeFor(aPhone());
    await set(codOrderId, fact);
    const before = await goodsOf(codOrderId);
    const { scope, fields, items } = await storedEdit(codOrderId);
    const projector = suite.app.get(CodOrderProjector);

    // Act
    const withLines = projector.applyEdit(
      scope,
      codOrderId,
      fields,
      items.map((item, index) => ({ ...item, id: String(index + 1) })),
    );
    await expect(withLines).rejects.toBeInstanceOf(FixedOrderLinesError);
    const repriced = projector.applyEdit(scope, codOrderId, { ...fields, total: fields.total - 1 }, null);
    await expect(repriced).rejects.toBeInstanceOf(FixedOrderLinesError);

    // Assert
    expect(await projector.applyEdit(scope, codOrderId, fields, null)).toBe(true);
    expect(await goodsOf(codOrderId)).toEqual(before);
  });

  it.each(['items', 'discount'])(
    'changes nothing when the parcel comes back while an edit of %s waits',
    async (what) => {
      // Arrange: the edit has read the order as Pending and waits for its row.
      const order = await placeFor(aPhone());
      const { codOrderId } = order;
      const before = { goods: await goodsOf(codOrderId), vendure: await kit.vendureOf(order.orderId) };
      const variantId = kit.variantOf(suite.fixtures.a.stores[0]);
      const body = await kit.bodyOf(codOrderId, [{ variantId, quantity: 2 }]);
      const { after } = (await kit.preview(codOrderId, body)).body as { after: { total: number } };
      const parcel = suite.app.get(TransactionalConnection).rawConnection.createQueryRunner();
      await parcel.startTransaction();
      await parcel.query('SELECT 1 FROM cod_order WHERE id = $1 FOR UPDATE', [codOrderId]);

      // Act
      const editing =
        what === 'items'
          ? kit.edit(codOrderId, { ...body, expectedTotal: after.total })
          : kit.http().rest('POST', `/orders/${codOrderId}/discounts`, {
              amount: 100,
              note: 'x',
              expectedTotal: before.goods.total,
            });
      await vi.waitFor(async () => {
        const waiting = await kit
          .http()
          .sql(`SELECT 1 FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'`);
        expect(waiting).toHaveLength(1);
      }, 10_000);
      await parcel.query('UPDATE cod_order SET "returnedAt" = now() WHERE id = $1', [codOrderId]);
      await parcel.commitTransaction();
      await parcel.release();
      const answer = await editing;

      // Assert
      expect([answer.status, answer.body]).toMatchObject(
        NOT_EDITABLE.map((value, at) => (at === 0 ? value : { code: value })),
      );
      expect({ goods: await goodsOf(codOrderId), vendure: await kit.vendureOf(order.orderId) }).toEqual(before);
    },
  );
});

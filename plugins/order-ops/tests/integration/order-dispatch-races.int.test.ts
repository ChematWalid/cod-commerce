import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import type { StoreFixture } from '@cod/testing';
import { TransactionalConnection } from '@vendure/core';
import { describe, expect, it } from 'vitest';
import { untilOneWaitsOnALock } from '../../../order-intake/tests/integration/deadlock-kit';
import { ORDER_OPS_ERROR_CODES as C } from '../../domain/constants';
import { orderActionsSuite } from './order-actions-kit';
import { orderDispatchKit } from './order-dispatch-kit';
import { orderEditKit, type PreviewBody } from './order-edit-kit';
import { fieldsOf } from './settings-api-kit';

const suite = orderActionsSuite(950, 'test-order-dispatch-races', {
  plugins: [RbacPlugin],
  partitionedSchemas: [ACTIVITY_LOG_SCHEMA],
});
const kit = orderEditKit(suite);
const dispatch = orderDispatchKit(suite, kit);

/** How Postgres shows a flow that waits for the order row, and one that waits for a stock row. */
const ORDER_ROW = 'FROM "order" "o"';
const STOCK_ROW = 'stock_level';

/**
 * A dispatch racing an edit or a cancel of the same order. A third connection holds the stock row, so the first flow
 * stops between its two locks while the second one arrives: were either to take the stock before the order row, the two
 * would wait on each other (40P01).
 */
describe('opening a fulfilment under a concurrent edit or cancel (P5.S1, D4967)', () => {
  const a = () => suite.fixtures.a;
  const store = (): StoreFixture => a().stores[0];

  /** Starts `first`, then `second` once `first` waits for the stock; lets both go once `second` waits too. */
  async function interleaved<F, S>(first: () => Promise<F>, second: () => Promise<S>): Promise<[F, S]> {
    const holder = suite.app.get(TransactionalConnection).rawConnection.createQueryRunner();
    await holder.connect();
    await holder.startTransaction();
    try {
      await holder.query('SELECT id FROM stock_level WHERE "productVariantId" = $1 FOR UPDATE', [
        kit.variantOf(store()),
      ]);
      const leading = first();
      await untilOneWaitsOnALock(suite.app, STOCK_ROW);
      const following = second();
      await untilOneWaitsOnALock(suite.app, ORDER_ROW);
      await holder.commitTransaction();
      return await Promise.all([leading, following]);
    } finally {
      if (holder.isTransactionActive) await holder.rollbackTransaction();
      await holder.release();
    }
  }

  /** The edit of the order to three units at the total it shows now. */
  const editToThree = async (codOrderId: string) => {
    await kit.http().asOwner(a());
    const body = await kit.bodyOf(codOrderId, [{ variantId: kit.variantOf(store()), quantity: 3 }]);
    const seen = fieldsOf(await kit.preview(codOrderId, body)) as unknown as PreviewBody;
    return () => kit.edit(codOrderId, { ...body, expectedTotal: seen.after.total });
  };

  const cancelOf = async (codOrderId: string) => {
    await kit.http().asOwner(a());
    return () => kit.http().rest('POST', `/orders/cancel/${codOrderId}`, {});
  };

  it('refuses the edit that arrives while the fulfilment opens', async () => {
    // Arrange
    const order = await dispatch.confirmed(store());
    const edit = await editToThree(order.codOrderId);

    // Act
    const [opening, answer] = await interleaved(() => dispatch.open(a(), order), edit);

    // Assert
    expect(opening.kind).toBe('opened');
    expect([answer.status, fieldsOf(answer)['code']]).toEqual([409, C.ORDER_NOT_EDITABLE]);
    expect(await dispatch.fulfilmentsOf(order.orderId)).toMatchObject([{ units: 1 }]);
  });

  it('opens the edited units when the edit came first', async () => {
    // Arrange
    const order = await dispatch.confirmed(store());
    const edit = await editToThree(order.codOrderId);

    // Act
    const [answer, opening] = await interleaved(edit, () => dispatch.open(a(), order));

    // Assert
    expect(answer.status).toBe(200);
    expect(opening.kind).toBe('opened');
    expect(await dispatch.fulfilmentsOf(order.orderId)).toMatchObject([{ units: 3 }]);
  });

  it('refuses the cancel that arrives while the fulfilment opens', async () => {
    // Arrange
    const order = await dispatch.confirmed(store());
    const cancel = await cancelOf(order.codOrderId);

    // Act
    const [opening, answer] = await interleaved(() => dispatch.open(a(), order), cancel);

    // Assert
    expect(opening.kind).toBe('opened');
    expect(fieldsOf(answer)['code']).toBe(C.CANCEL_FULFILMENT_FIRST);
    expect(await kit.rowOf(order.codOrderId)).toMatchObject({ status: 'Confirmed' });
  });

  it('answers not confirmed when the cancel came first', async () => {
    // Arrange
    const before = await kit.stockOf(kit.variantOf(store()));
    const order = await dispatch.confirmed(store());
    const cancel = await cancelOf(order.codOrderId);

    // Act
    const [answer, opening] = await interleaved(cancel, () => dispatch.open(a(), order));

    // Assert
    expect(answer.status).toBe(200);
    expect(opening).toEqual({ kind: 'refused', reason: 'notConfirmed' });
    expect(await kit.stockOf(kit.variantOf(store()))).toEqual(before);
  });
});

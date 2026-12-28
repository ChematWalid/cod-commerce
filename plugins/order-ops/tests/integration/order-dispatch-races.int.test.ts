import { StockRowLocks } from '@cod/plugin-order-intake';
import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import type { StoreFixture } from '@cod/testing';
import { OrderService, type RequestContext, TransactionalConnection } from '@vendure/core';
import type { QueryRunner } from 'typeorm';
import { describe, expect, it } from 'vitest';
import {
  COUNTING_QUEUE,
  ORDER_QUEUE,
  untilOneWaitsOnALock,
  whileCountingStarts,
} from '../../../order-intake/tests/integration/deadlock-kit';
import { aVariant, storeContext } from '../../../order-intake/tests/integration/order-mechanics-kit';
import { ORDER_OPS_ERROR_CODES as C } from '../../domain/constants';
import { orderActionsSuite } from './order-actions-kit';
import { orderDispatchKit } from './order-dispatch-kit';
import { orderEditKit, type PreviewBody } from './order-edit-kit';
import { orderProcessKit } from './order-process-kit';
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

describe('orders of an uncounted variant (D6102)', () => {
  const a = () => suite.fixtures.a;
  const store = (): StoreFixture => a().stores[0];
  const anUncountedVariant = (name: string) => aVariant(suite.app, store(), name, 900);
  const orderOf = async (variantId: string, quantity: number) => ({
    ...(await orderProcessKit(suite).place(store(), variantId, quantity)),
    storeId: store().id,
  });
  const confirmedOrderOf = async (variantId: string, quantity: number) => {
    const order = await orderOf(variantId, quantity);
    await kit.move(store(), order.orderId, 'Confirmed');
    return order;
  };

  const startCounting = async (variantId: string, onStart: () => void): Promise<void> => {
    const caller = await dispatch.ownerContext(a());
    await suite.app.get(TransactionalConnection).withTransaction(caller, async (ctx) => {
      await suite.app.get(StockRowLocks).lockForCounting(ctx, [variantId]);
      onStart();
    });
  };

  it('go out side by side while the start of counting waits for them', async () => {
    const variantId = await anUncountedVariant('Hot and uncounted');
    const first = await confirmedOrderOf(variantId, 1);
    const second = await confirmedOrderOf(variantId, 1);
    const steps: string[] = [];
    let counting: Promise<void> = Promise.resolve();

    await dispatch.openPaused(a(), first, async () => {
      steps.push(`second ${(await dispatch.open(a(), second)).kind}`);
      counting = startCounting(variantId, () => steps.push('counting'));
      await untilOneWaitsOnALock(suite.app, COUNTING_QUEUE);
      steps.push('first commits');
    });
    await counting;

    expect(steps).toEqual(['second opened', 'first commits', 'counting']);
  });

  it('keep the start of counting waiting even when the variant had no stock row', async () => {
    const variantId = await anUncountedVariant('Without a stock row');
    const order = await confirmedOrderOf(variantId, 1);
    await kit.http().sql('DELETE FROM stock_level WHERE "productVariantId" = $1', [variantId]);
    const steps: string[] = [];
    let counting: Promise<void> = Promise.resolve();

    await dispatch.openPaused(a(), order, async () => {
      counting = startCounting(variantId, () => steps.push('counting'));
      await untilOneWaitsOnALock(suite.app, COUNTING_QUEUE);
      steps.push('order commits');
    });
    await counting;

    expect(steps).toEqual(['order commits', 'counting']);
    expect(await kit.http().sql('SELECT 1 FROM stock_level WHERE "productVariantId" = $1', [variantId])).toHaveLength(
      1,
    );
  });

  const fulfilInVendure = (ctx: RequestContext, orderId: string) => kit.fulfil(store(), orderId, ctx);
  const cancelFulfilmentInVendure = async (ctx: RequestContext, orderId: string) => {
    const [fulfilment] = await dispatch.fulfilmentsOf(orderId);
    const moved = await suite.app
      .get(OrderService)
      .transitionFulfillmentToState(ctx, String(fulfilment?.id), 'Cancelled');
    expect(moved).toMatchObject({ state: 'Cancelled' });
  };

  it.each([
    ['fulfils one', false, fulfilInVendure],
    ['cancels the fulfilment of one', true, cancelFulfilmentInVendure],
  ])("keep the start of counting waiting while Vendure's admin %s", async (name, isFulfilled, moveInVendure) => {
    const variantId = await anUncountedVariant(`Admin ${name}`);
    const { orderId } = await confirmedOrderOf(variantId, 1);
    if (isFulfilled) await kit.fulfil(store(), orderId);
    const steps: string[] = [];
    let counting: Promise<void> = Promise.resolve();

    const admin = await storeContext(suite.app, store(), 'admin');
    await suite.app.get(TransactionalConnection).withTransaction(admin, async (ctx) => {
      await moveInVendure(ctx, orderId);
      counting = startCounting(variantId, () => steps.push('counting'));
      await untilOneWaitsOnALock(suite.app, COUNTING_QUEUE);
      steps.push('admin commits');
    });
    await counting;

    expect(steps).toEqual(['admin commits', 'counting']);
  });

  it('that are dispatched again wait for the count, then use the same fulfilment and sell nothing twice', async () => {
    const variantId = await anUncountedVariant('Dispatched again');
    const order = await confirmedOrderOf(variantId, 2);
    const fulfilmentId = await dispatch.opened(a(), order);
    const sold = await dispatch.movementsOf(order.orderId);

    const again = await whileCountingStarts(suite.app, { variantId, onHand: 5 }, () => dispatch.open(a(), order));

    expect(again).toEqual({ kind: 'opened', fulfilmentId });
    expect(await dispatch.movementsOf(order.orderId)).toEqual(sold);
    expect(await kit.stockOf(variantId)).toEqual({ onHand: 5, allocated: 0 });
  });

  it('that arrive after a waiting count are served after it', async () => {
    const variantId = await anUncountedVariant('Hot and soon counted');
    const early = await confirmedOrderOf(variantId, 1);
    const late = await confirmedOrderOf(variantId, 1);
    const served: string[] = [];
    let waiting: Promise<unknown> = Promise.resolve();

    await dispatch.openPaused(a(), early, async () => {
      const counting = startCounting(variantId, () => served.push('counting'));
      await untilOneWaitsOnALock(suite.app, COUNTING_QUEUE);
      const ordering = dispatch.open(a(), late).then(() => served.push('late order'));
      await untilOneWaitsOnALock(suite.app, ORDER_QUEUE);
      waiting = Promise.all([counting, ordering]);
    });
    await waiting;

    expect(served).toEqual(['counting', 'late order']);
  });

  it('are checked against the count they waited for', async () => {
    const variantId = await anUncountedVariant('Counted before dispatch');
    const order = await confirmedOrderOf(variantId, 2);

    const opening = await whileCountingStarts(suite.app, { variantId, onHand: 1 }, () => dispatch.open(a(), order));

    expect(opening).toEqual({ kind: 'refused', reason: 'stockShort' });
    expect(await kit.stockOf(variantId)).toEqual({ onHand: 1, allocated: 0 });
  });

  it('give back on an edit the units that the count they waited for held for them', async () => {
    const variantId = await anUncountedVariant('Counted before edit');
    const order = await orderOf(variantId, 2);
    await kit
      .http()
      .sql('DELETE FROM stock_movement m USING order_line l WHERE l.id = m."orderLineId" AND l."orderId" = $1', [
        order.orderId,
      ]);
    await kit.http().asOwner(a());
    const body = await kit.bodyOf(order.codOrderId, [{ variantId, quantity: 1 }]);
    const seen = fieldsOf(await kit.preview(order.codOrderId, body)) as unknown as PreviewBody;
    const holdOpenOrders = async (counting: QueryRunner) => {
      await counting.query(
        `INSERT INTO stock_movement (type, discriminator, quantity, "productVariantId", "stockLocationId", "orderLineId")
         SELECT 'ALLOCATION', 'Allocation', l.quantity, l."productVariantId", s."stockLocationId", l.id
         FROM order_line l JOIN stock_level s ON s."productVariantId" = l."productVariantId" WHERE l."orderId" = $1`,
        [order.orderId],
      );
      await counting.query('UPDATE stock_level SET "stockAllocated" = 2 WHERE "productVariantId" = $1', [variantId]);
    };

    const answer = await whileCountingStarts(suite.app, { variantId, onHand: 5, holdOpenOrders }, () =>
      kit.edit(order.codOrderId, { ...body, expectedTotal: seen.after.total }),
    );

    expect(answer.status).toBe(200);
    expect(await kit.stockOf(variantId)).toEqual({ onHand: 5, allocated: 1 });
  });
});

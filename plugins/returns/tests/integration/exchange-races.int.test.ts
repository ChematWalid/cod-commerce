import { RETURN_ERROR_CODES as C } from '@cod/shared';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { fieldsOf } from '../../../order-ops/tests/integration/settings-api-kit';
import { exchangeKit, refusalOf } from './exchange-kit';
import { returnsKit, returnsSuite } from './returns-kit';

const suite = returnsSuite(993);
const orders = orderEditKit(suite);
const dispatching = dispatchKit(suite, orders);
const returns = returnsKit(suite, dispatching);
const kit = { ...dispatching, ...returns, ...exchangeKit(suite, orders, dispatching, returns) };

const nothing = () => Promise.resolve();

/** Each race is held on the original's row until every side waits, so none depends on luck. */
describe('exchanges of one order at once', { timeout: TEST_TIMEOUT_MS }, () => {
  beforeEach(() => kit.api().asOwner(suite.fixtures.a));
  afterAll(async () => {
    const [found] = await kit
      .api()
      .sql<{ deadlocks: string }>('SELECT deadlocks::text FROM pg_stat_database WHERE datname = current_database()');
    expect(found?.deadlocks).toBe('0');
  });

  const anOrder = async () => {
    const original = await kit.aDelivered(2);
    const { codOrderId } = original;
    const itemId = await kit.lineOf(codOrderId);
    const { body } = await kit.quotedBody(codOrderId, [{ itemId, quantity: 1 }]);
    return { original, codOrderId, itemId, body };
  };
  const exchangesOf = (codOrderId: string) =>
    kit.api().sql<{ id: string }>('SELECT id FROM cod_order WHERE "exchangeOfOrderId" = $1', [codOrderId]);

  it('places one of two, and the other hears that the order is exchanged', async () => {
    // Arrange
    const { codOrderId, body } = await anOrder();
    const stock = await kit.stockIn();

    // Act
    const answers = await kit.whileHeld(
      codOrderId,
      () => [kit.place(codOrderId, body), kit.place(codOrderId, body)],
      nothing,
    );

    // Assert
    expect(answers.map(refusalOf).sort()).toEqual([
      [201, undefined],
      [409, 'returns.exchange-already-exchanged'],
    ]);
    const placed = answers.find(({ status }) => status === 201);
    expect(await exchangesOf(codOrderId)).toEqual([{ id: fieldsOf(placed ?? { status: 0, body: {} })['id'] }]);
    expect(await kit.returnsOf(codOrderId)).toHaveLength(1);
    expect((await kit.stockIn()).allocated).toBe(stock.allocated + 1);
  });

  it('answers one order to a double click', async () => {
    // Arrange
    const { codOrderId, body } = await anOrder();
    const key = randomUUID();

    // Act: the first waits for the original, the second for the first one's key
    const answers = await kit.whileHeld(
      codOrderId,
      () => [kit.place(codOrderId, body, key), kit.place(codOrderId, body, key)],
      nothing,
    );

    // Assert
    expect(answers.map(({ status }) => status)).toEqual([201, 201]);
    const ids = answers.map((answer) => fieldsOf(answer)['id']);
    expect(await exchangesOf(codOrderId)).toEqual([{ id: ids[0] }]);
    expect(ids[1]).toBe(ids[0]);
    expect(await kit.linksOf(codOrderId)).toHaveLength(1);
  });

  it('gives the goods to an exchange or to a return of the same order, never to both', async () => {
    // Arrange
    const { codOrderId, itemId, body } = await anOrder();

    // Act
    const [exchanged, opened] = await kit.whileHeld<{ status: number; body: unknown }>(
      codOrderId,
      () => [kit.place(codOrderId, body), kit.open(codOrderId, [{ itemId, quantity: 2 }])],
      nothing,
    );

    // Assert
    const codes = [exchanged, opened].map((answer) => refusalOf(answer ?? { status: 0, body: {} }));
    expect([
      [
        [201, undefined],
        [409, C.IN_PROGRESS],
      ],
      [
        [409, 'returns.exchange-in-progress'],
        [201, undefined],
      ],
    ]).toContainEqual(codes);
    expect(await kit.returnsOf(codOrderId)).toHaveLength(1);
  });

  it('sees goods that came back while it waited for the order', async () => {
    // Arrange
    const { codOrderId, body } = await anOrder();

    // Act
    const [answer] = await kit.whileHeld(
      codOrderId,
      () => [kit.place(codOrderId, body)],
      (sql) => sql('UPDATE cod_order SET "returnedAt" = now() WHERE id = $1', [codOrderId]),
    );

    // Assert
    expect(refusalOf(answer ?? { status: 0, body: {} })).toEqual([409, 'returns.exchange-not-delivered']);
    expect(await exchangesOf(codOrderId)).toEqual([]);
  });

  it('exchanges two orders of the same goods at once without a deadlock', async () => {
    // Arrange: both allocate the same variant, each behind its own original
    const [first, second] = [await anOrder(), await anOrder()];
    const stock = await kit.stockIn();

    // Act
    const answers = await Promise.all([
      kit.place(first.codOrderId, first.body),
      kit.place(second.codOrderId, second.body),
    ]);

    // Assert: they share one buyer, so the later one may be asked to look at its price again
    const placed = answers.filter(({ status }) => status === 201).length;
    expect(answers.map(refusalOf)).toEqual(
      answers.map(({ status }) => (status === 201 ? [201, undefined] : [409, 'order-ops.order-changed'])),
    );
    expect(placed).toBeGreaterThan(0);
    expect((await kit.stockIn()).allocated).toBe(stock.allocated + placed);
  });
});

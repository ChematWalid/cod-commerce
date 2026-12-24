import { type PermissionKey, RETURN_ERROR_CODES as C } from '@cod/shared';
import { Logger } from '@vendure/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { RecordingLogger } from '../../../carriers/tests/fixtures/recording-logger';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { ReturnProcessedOutbox } from '../../infrastructure/return-processed.outbox';
import { codeOf, processKit } from './process-kit';
import { returnsKit, returnsSuite } from './returns-kit';

const suite = returnsSuite(1007);
const dispatching = dispatchKit(suite);
const kit = { ...dispatching, ...returnsKit(suite, dispatching), ...processKit(dispatching) };

const PROCESS: PermissionKey = 'orders.returns.process';
const a = () => suite.fixtures.a;

/** A delivered order with an open return of every one of its `quantity` units. */
const anOpenReturn = async (quantity = 2, store = a().stores[0]) => {
  const { codOrderId } = await kit.delivered(quantity, store);
  const goods = await kit.goodsOf(codOrderId);
  const returnId = await kit.opened(codOrderId, { itemId: await kit.lineOf(codOrderId), quantity });
  const body = { products: [{ ...goods, totalQuantity: quantity, damageQuantity: 0 }] };
  return { codOrderId, returnId, goods, body };
};

describe('processing returns in bulk (P5.S3, D5306)', { timeout: TEST_TIMEOUT_MS }, () => {
  beforeEach(() => kit.api().asOwner(a()));

  it('answers each return on its own: done, processed before, unknown, and one that broke', async () => {
    // Arrange
    const [first, before, broken, last] = [
      await anOpenReturn(2),
      await anOpenReturn(1),
      await anOpenReturn(1),
      await anOpenReturn(3),
    ];
    await kit.processReturn(before.returnId, before.body);
    const logger = new RecordingLogger();
    Logger.useLogger(logger);
    const outbox = suite.app.get(ReturnProcessedOutbox);
    const publish = outbox.processed.bind(outbox);
    const spy = vi
      .spyOn(outbox, 'processed')
      .mockImplementation((scope, processed) =>
        processed.record.id === broken.returnId
          ? Promise.reject(new TypeError('phone +213555000001'))
          : publish(scope, processed),
      );

    // Act
    const answer = await kit
      .processAll([first.returnId, before.returnId, '4242', broken.returnId, last.returnId], 'damaged')
      .finally(() => {
        spy.mockRestore();
      });

    // Assert
    expect([answer.status, answer.body]).toEqual([
      200,
      {
        results: [
          { id: first.returnId, status: 'done' },
          { id: before.returnId, status: 'failed', code: C.ALREADY_PROCESSED },
          { id: '4242', status: 'failed', code: C.NOT_FOUND },
          { id: broken.returnId, status: 'failed', code: C.INTERNAL },
          { id: last.returnId, status: 'done' },
        ],
      },
    ]);
    const all = { restockQty: 0, missingQty: 0 };
    expect(await kit.storedLinesOf(first.returnId)).toEqual([{ ...first.goods, ...all, damagedQty: 2 }]);
    expect(await kit.storedLinesOf(last.returnId)).toEqual([{ ...last.goods, ...all, damagedQty: 3 }]);
    const events = [];
    for (const { codOrderId } of [first, before, broken, last]) {
      events.push((await kit.processedEventsOf(codOrderId)).length);
    }
    expect(events).toEqual([1, 1, 0, 1]);
    expect(await kit.returnsOf(broken.codOrderId)).toMatchObject([{ state: 'open' }]);
    const failed = logger.lines.filter((line) => line.includes('"outcome":"failed"'));
    expect(failed).toHaveLength(1);
    expect(failed[0]).toContain(`"returnId":"${broken.returnId}"`);
    expect(logger.lines.join('\n')).not.toContain('+213555000001');
  });

  it('restocks everything two returns expected', async () => {
    // Arrange
    const [first, second] = [await anOpenReturn(1), await anOpenReturn(2)];

    // Act
    await kit.processAll([first.returnId, second.returnId], 'restock');

    // Assert
    const all = { damagedQty: 0, missingQty: 0 };
    expect(await kit.storedLinesOf(first.returnId)).toEqual([{ ...first.goods, ...all, restockQty: 1 }]);
    expect(await kit.storedLinesOf(second.returnId)).toEqual([{ ...second.goods, ...all, restockQty: 2 }]);
  });

  it('refuses a list that is empty, too long or names one twice, and an unknown outcome', async () => {
    // Arrange
    const { codOrderId, returnId } = await anOpenReturn();
    const tooMany = Array.from({ length: 101 }, (_, at) => String(at + 1));

    // Act
    const answers = [
      await kit.processAll([], 'restock'),
      await kit.processAll(tooMany, 'restock'),
      await kit.processAll([returnId, returnId], 'restock'),
      await kit.processAll([returnId], 'burn'),
    ];

    // Assert
    expect(answers.map(codeOf)).toEqual(Array(4).fill([422, C.INVALID_INPUT]));
    expect(await kit.processedEventsOf(codOrderId)).toEqual([]);
  });
});

describe('who may process a return (D5305)', { timeout: TEST_TIMEOUT_MS }, () => {
  beforeEach(() => kit.api().asOwner(a()));

  /** Both routes on one return, as the signed-in member: the single answer, then the bulk's result. */
  const attempt = async ({ returnId, body }: Awaited<ReturnType<typeof anOpenReturn>>) => {
    const single = await kit.processReturn(returnId, body);
    const bulk = await kit.processAll([returnId], 'restock');
    return [codeOf(single), bulk.body['results']];
  };
  const notFound = (id: string) => [[404, C.NOT_FOUND], [{ id, status: 'failed', code: C.NOT_FOUND }]];

  it("finds nothing of business A's for business B, and changes nothing", async () => {
    // Arrange
    const theirs = await anOpenReturn();
    const before = await kit.writtenFor(theirs.codOrderId);
    await kit.api().asOwner(suite.fixtures.b);

    // Act
    const answers = await attempt(theirs);

    // Assert
    expect(answers).toEqual(notFound(theirs.returnId));
    expect(await kit.writtenFor(theirs.codOrderId)).toEqual(before);
  });

  it('finds nothing in a store the member does not hold, nor for one who may not see orders', async () => {
    // Arrange
    const theirs = await anOpenReturn();
    const before = await kit.writtenFor(theirs.codOrderId);

    // Act
    await kit.api().asMember(a(), ['orders.view', 'orders.view-all', PROCESS], [a().stores[1]]);
    const elsewhere = await attempt(theirs);
    await kit.api().asMember(a(), [PROCESS]);
    const blind = await attempt(theirs);

    // Assert
    expect([elsewhere, blind]).toEqual([notFound(theirs.returnId), notFound(theirs.returnId)]);
    expect(await kit.writtenFor(theirs.codOrderId)).toEqual(before);
  });

  it('lets a member without orders.view-all process the returns of their own orders only', async () => {
    // Arrange
    const [theirs, own] = [await anOpenReturn(), await anOpenReturn()];
    const member = await kit.api().member(a(), ['orders.view', PROCESS]);
    await kit.set(own.codOrderId, `"assigneeId" = ${String(member.administratorId)}`);
    await kit.api().team.signIn(member, a().stores[0]);

    // Act
    const refused = await attempt(theirs);
    const answer = await kit.processReturn(own.returnId, { ...own.body, notes: 'mine' });

    // Assert
    expect(refused).toEqual(notFound(theirs.returnId));
    expect(answer.status).toBe(200);
  });

  it('processes the reachable returns of one bulk and finds none of the others', async () => {
    // Arrange: business B's, another store's and another member's, between two of the member's own
    const [own, last, others] = [await anOpenReturn(), await anOpenReturn(), await anOpenReturn()];
    const elsewhere = await anOpenReturn(1, a().stores[1]);
    await kit.api().asOwner(suite.fixtures.b);
    const foreign = await anOpenReturn(1, suite.fixtures.b.stores[0]);
    const unreachable = [foreign, elsewhere, others];
    const before = [];
    for (const { codOrderId } of unreachable) before.push(await kit.writtenFor(codOrderId));
    await kit.api().asOwner(a());
    const member = await kit.api().member(a(), ['orders.view', PROCESS], [a().stores[0]]);
    for (const { codOrderId } of [own, last, elsewhere]) {
      await kit.set(codOrderId, `"assigneeId" = ${String(member.administratorId)}`);
    }
    await kit.api().team.signIn(member, a().stores[0]);
    const ids = [own, ...unreachable, last].map(({ returnId }) => returnId);

    // Act
    const answer = await kit.processAll(ids, 'restock');

    // Assert
    const notReached = unreachable.map(({ returnId: id }) => ({ id, status: 'failed', code: C.NOT_FOUND }));
    expect(answer.body['results']).toEqual([
      { id: own.returnId, status: 'done' },
      ...notReached,
      { id: last.returnId, status: 'done' },
    ]);
    const after = [];
    for (const { codOrderId } of unreachable) after.push(await kit.writtenFor(codOrderId));
    expect(after).toEqual(before);
  });

  it('refuses a member without orders.returns.process', async () => {
    // Arrange
    const { returnId, body } = await anOpenReturn();
    await kit.api().asMember(a(), ['orders.view', 'orders.view-all', 'orders.returns.view', 'orders.returns.create']);

    // Act
    const answers = [await kit.processReturn(returnId, body), await kit.processAll([returnId], 'restock')];

    // Assert
    expect(answers.map(({ status }) => status)).toEqual([403, 403]);
  });
});

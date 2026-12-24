import { requestContextOf } from '@cod/plugin-tenancy';
import { MOVE_CONFLICT_CODE, RETURN_ERROR_CODES as C } from '@cod/shared';
import { TransactionalConnection } from '@vendure/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TEST_TIMEOUT_MS, untilOneWaits } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { ReturnRecordEntity } from '../../infrastructure/return-record.entity';
import { ReturnRepository } from '../../infrastructure/return.repository';
import { consumerKit } from './consumer-kit';
import { codeOf, processKit } from './process-kit';
import { returnsKit, returnsSuite } from './returns-kit';

const suite = returnsSuite(1006);
const dispatching = dispatchKit(suite);
const kit = {
  ...dispatching,
  ...returnsKit(suite, dispatching),
  ...consumerKit(suite, dispatching),
  ...processKit(dispatching),
};

const nothing = () => Promise.resolve();

/** Each race is held on the order's row until every side waits for it, so none depends on luck. */
describe('one return processed twice at once (Review Focus 1)', { timeout: TEST_TIMEOUT_MS }, () => {
  beforeEach(() => kit.api().asOwner(suite.fixtures.a));

  const anOpenReturn = async () => {
    const { codOrderId } = await kit.delivered(3);
    const itemId = await kit.lineOf(codOrderId);
    const returnId = await kit.opened(codOrderId, { itemId, quantity: 2 });
    const goods = await kit.goodsOf(codOrderId);
    const process = (damageQuantity: number) =>
      kit.processReturn(returnId, { products: [{ ...goods, totalQuantity: 2, damageQuantity }] });
    return { codOrderId, itemId, returnId, process };
  };

  it('is processed once, with one event, and the other member hears so', async () => {
    // Arrange
    const { codOrderId, returnId, process } = await anOpenReturn();

    // Act
    const answers = await kit.whileHeld(codOrderId, () => [process(0), process(2)], nothing);

    // Assert
    expect(answers.map(codeOf).sort()).toEqual([
      [200, undefined],
      [409, C.ALREADY_PROCESSED],
    ]);
    const winner = answers.find(({ status }) => status === 200);
    const events = await kit.processedEventsOf(codOrderId);
    expect(events.map(({ lines }) => lines)).toEqual([winner?.body['lines']]);
    expect(await kit.storedLinesOf(returnId)).toEqual(winner?.body['lines']);
    expect(await kit.historyOf(codOrderId)).toHaveLength(2);
  });

  it('is processed once when one member does it in bulk', async () => {
    // Arrange
    const { codOrderId, returnId, process } = await anOpenReturn();

    // Act
    const [single, bulk] = await kit.whileHeld(
      codOrderId,
      () => [process(0), kit.processAll([returnId], 'damaged')],
      nothing,
    );

    // Assert
    const results = bulk?.body['results'];
    const refused = [{ id: returnId, status: 'failed', code: C.ALREADY_PROCESSED }];
    expect([
      { single: 200, results: refused },
      { single: 409, results: [{ id: returnId, status: 'done' }] },
    ]).toContainEqual({ single: single?.status, results });
    expect(await kit.processedEventsOf(codOrderId)).toHaveLength(1);
  });

  it('is either processed or cancelled, never both', async () => {
    // Arrange
    const { codOrderId, returnId, process } = await anOpenReturn();

    // Act
    const answers = await kit.whileHeld(codOrderId, () => [process(0), kit.cancel(returnId)], nothing);

    // Assert
    const [{ state } = { state: '' }] = await kit.returnsOf(codOrderId);
    expect([
      {
        answers: [
          [200, undefined],
          [409, C.NOT_CANCELLABLE],
        ],
        state: 'processed',
        events: 1,
      },
      {
        answers: [
          [409, C.NOT_RETURNED],
          [200, undefined],
        ],
        state: 'void',
        events: 0,
      },
    ]).toContainEqual({
      answers: answers.map(codeOf),
      state,
      events: (await kit.processedEventsOf(codOrderId)).length,
    });
  });

  it('counts no unit twice when the rest is asked for meanwhile', async () => {
    // Arrange
    const { codOrderId, itemId, process } = await anOpenReturn();

    // Act
    const [, opened] = await kit.whileHeld(
      codOrderId,
      () => [process(0), kit.open(codOrderId, [{ itemId, quantity: 2 }])],
      nothing,
    );

    // Assert: refused either way, for the open return or for its units
    expect([
      [409, C.IN_PROGRESS],
      [422, C.UNITS_EXCEEDED],
    ]).toContainEqual(opened === undefined ? undefined : codeOf(opened));
    expect(await kit.leftOf(codOrderId)).toEqual({ status: 'ok', left: [1] });
  });

  it('answers that somebody else changed the order when Postgres breaks a deadlock, and works when asked again', async () => {
    // Arrange: another session holds the return, then asks for the order the request holds. The request looks for the
    // cycle after 5 s and the other session after 60 s, so Postgres always aborts the request.
    const { codOrderId, returnId, process } = await anOpenReturn();
    const before = await kit.writtenFor(codOrderId);
    const connection = suite.app.get(TransactionalConnection);
    const returns = suite.app.get(ReturnRepository);
    const claim = returns.claim.bind(returns);
    const spy = vi.spyOn(returns, 'claim').mockImplementationOnce(async (scope, ...rest) => {
      const ctx = requestContextOf(scope);
      await connection.getRepository(ctx, ReturnRecordEntity).query("SET LOCAL deadlock_timeout = '5s'");
      return claim(scope, ...rest);
    });
    const other = connection.rawConnection.createQueryRunner();
    await other.startTransaction();

    // Act
    const answer = await (async () => {
      try {
        await other.query("SET LOCAL deadlock_timeout = '60s'");
        await other.query('SELECT 1 FROM return_record WHERE id = $1 FOR UPDATE', [returnId]);
        const answering = process(0);
        await untilOneWaits(kit.api());
        await other.query('SELECT 1 FROM cod_order WHERE id = $1 FOR UPDATE', [codOrderId]);
        await other.commitTransaction();
        return await answering;
      } finally {
        if (other.isTransactionActive) await other.rollbackTransaction();
        await other.release();
        spy.mockRestore();
      }
    })();
    const after = await kit.writtenFor(codOrderId);
    const again = await process(0);

    // Assert
    expect(codeOf(answer)).toEqual([409, MOVE_CONFLICT_CODE]);
    expect(answer.body['message']).toBe('The order was changed at the same time. Reload it and try again.');
    expect(after).toEqual(before);
    expect(again.status).toBe(200);
  });

  it('names the parcel that was heard while the member waited', async () => {
    // Arrange
    const { codOrderId, returnId, process } = await anOpenReturn();

    // Act
    const [answer] = await kit.whileHeld(
      codOrderId,
      () => [process(0)],
      (sql) => sql(`UPDATE return_record SET "parcelId" = 77 WHERE id = $1`, [returnId]),
    );

    // Assert
    expect(answer?.status).toBe(200);
    expect(await kit.processedEventsOf(codOrderId)).toMatchObject([{ parcelId: '77' }]);
  });
});

describe('what waited while a return was in progress', { timeout: TEST_TIMEOUT_MS }, () => {
  beforeEach(() => kit.api().asOwner(suite.fixtures.a));

  /** Processes a return whose first variant came back as one good unit. */
  const arrivedOne = async (codOrderId: string, returnId: string) => {
    const goods = await kit.goodsOf(codOrderId);
    return kit.processReturn(returnId, { products: [{ ...goods, totalQuantity: 1, damageQuantity: 0 }] });
  };

  it('opens the return of a parcel that came back while this one was in progress (R18)', async () => {
    // Arrange
    const { codOrderId } = await kit.delivered(3);
    const itemId = await kit.lineOf(codOrderId);
    const returnId = await kit.opened(codOrderId, { itemId, quantity: 1 });
    await kit.set(codOrderId, '"returnedAt" = now()');
    await kit.tell('order.returned', codOrderId);

    // Act
    const answer = await arrivedOne(codOrderId, returnId);

    // Assert
    expect(answer.status).toBe(200);
    expect(await kit.returnsOf(codOrderId)).toMatchObject([
      { id: returnId, state: 'processed', units: { [itemId]: 1 } },
      { kind: 'undelivered', state: 'open', openedById: null, units: { [itemId]: 2 } },
    ]);
    expect(await kit.processedEventsOf(codOrderId)).toHaveLength(1);
  });

  it('reopens the return of a delivered exchange that waited for this one (R18, R19)', async () => {
    // Arrange: cancelled by hand, so staff could open another; then the carrier delivered it after all
    const original = await kit.delivered(3);
    const { codOrderId } = original;
    const itemId = await kit.lineOf(codOrderId);
    const exchange = await kit.exchanged(original, [{ itemId, quantity: 2 }]);
    await kit.api().asOwner(suite.fixtures.a);
    await kit.set(exchange.codOrderId, `status = 'Cancelled'`);
    const blocker = await kit.opened(codOrderId, { itemId, quantity: 1 });
    await kit.set(exchange.codOrderId, '"deliveredAt" = now()');
    await kit.tell('order.delivered', exchange.codOrderId);
    const [waiting] = await kit.returnsOf(codOrderId);

    // Act
    const answer = await arrivedOne(codOrderId, blocker);

    // Assert
    expect(waiting).toMatchObject({ kind: 'exchange', state: 'void', conflictAt: expect.any(Date) as Date });
    expect(answer.status).toBe(200);
    expect(await kit.returnsOf(codOrderId)).toMatchObject([
      { kind: 'exchange', state: 'open', conflictAt: null, units: { [itemId]: 2 } },
      { id: blocker, state: 'processed', units: { [itemId]: 1 } },
    ]);
  });

  it("processes an exchange's return although nobody heard the exchange was delivered (R5)", async () => {
    // Arrange
    const original = await kit.delivered(1);
    const { codOrderId } = original;
    const exchange = await kit.exchanged(original, [{ itemId: await kit.lineOf(codOrderId), quantity: 1 }]);
    await kit.api().asOwner(suite.fixtures.a);
    await kit.set(exchange.codOrderId, `status = 'Delivered', "deliveredAt" = now()`);
    const [planned] = await kit.returnsOf(codOrderId);

    // Act
    const answer = await arrivedOne(codOrderId, planned?.id ?? '');

    // Assert
    expect([planned?.state, answer.status]).toEqual(['planned', 200]);
    const history = await kit.historyOf(codOrderId);
    expect(history.map(({ payload }) => payload['returnState'])).toEqual(['open', 'processed']);
    expect(await kit.processedEventsOf(codOrderId)).toMatchObject([{ kind: 'exchange', codOrderId }]);
  });
});

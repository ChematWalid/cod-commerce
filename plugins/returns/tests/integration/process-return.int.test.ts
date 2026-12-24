import { ORDER_COMMENT_LIMIT_CODE, RETURN_ERROR_CODES as C } from '@cod/shared';
import { Logger } from '@vendure/core';
import { QueryFailedError } from 'typeorm';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { RecordingLogger } from '../../../carriers/tests/fixtures/recording-logger';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { ReturnProcessedOutbox } from '../../infrastructure/return-processed.outbox';
import { consumerKit } from './consumer-kit';
import { codeOf, processKit } from './process-kit';
import { returnsKit, returnsSuite } from './returns-kit';

const suite = returnsSuite(1005);
const dispatching = dispatchKit(suite);
const kit = {
  ...dispatching,
  ...returnsKit(suite, dispatching),
  ...consumerKit(suite, dispatching),
  ...processKit(dispatching),
};

const NOTES = 'Box torn, call 0555 00 00 01';
const COMMENTS_MAX = 200;

describe('processing a return (P5.S3, D5301 to D5304)', { timeout: TEST_TIMEOUT_MS }, () => {
  const a = () => suite.fixtures.a;
  beforeEach(() => kit.api().asOwner(a()));

  /** A delivered order of `quantity` units and an open return of `coming` of them. */
  const anOpenReturn = async (quantity = 3, coming = quantity) => {
    const order = await kit.delivered(quantity);
    const { codOrderId } = order;
    const itemId = await kit.lineOf(codOrderId);
    const goods = await kit.goodsOf(codOrderId);
    const returnId = await kit.opened(codOrderId, { itemId, quantity: coming });
    const arrived = (totalQuantity: number, damageQuantity: number) => ({
      products: [{ ...goods, totalQuantity, damageQuantity }],
    });
    return { order, codOrderId, itemId, goods, returnId, arrived };
  };

  it("takes the brief's body and tells where every unit went, in the rows and in one event", async () => {
    // Arrange
    const { order, codOrderId, goods, returnId, arrived } = await anOpenReturn(4);
    const member = await kit.api().member(a(), ['orders.view', 'orders.view-all', 'orders.returns.process']);
    await kit.api().team.signIn(member, a().stores[0]);
    const before = [await kit.stockIn(), (await kit.orderRowOf(order))['status']];
    const logger = new RecordingLogger();
    Logger.useLogger(logger);

    // Act
    const answer = await kit.processReturn(returnId, { ...arrived(3, 1), notes: NOTES });

    // Assert
    const lines = [{ ...goods, restockQty: 2, damagedQty: 1, missingQty: 1 }];
    expect([answer.status, answer.body]).toEqual([200, { id: returnId, lines }]);
    expect(await kit.storedLinesOf(returnId)).toEqual(lines);
    const [row] = await kit
      .api()
      .sql('SELECT state, "processedAt", "processedById" FROM return_record WHERE id = $1', [returnId]);
    expect(row).toEqual({
      state: 'processed',
      processedAt: expect.any(Date) as Date,
      processedById: member.administratorId,
    });
    expect(await kit.processedEventsOf(codOrderId)).toEqual([
      {
        ...{ returnId, codOrderId, orderId: order.orderId, storeId: order.storeId },
        ...{ parcelId: null, exchangeOrderId: null },
        kind: 'after-delivery',
        processedAt: (row?.['processedAt'] as Date).toISOString(),
        lines,
      },
    ]);
    const text = `${goods.productId}:${goods.variantId}:2:1:1`;
    expect(await kit.rawEventsOf(codOrderId)).toMatchObject([{ lines: text }]);
    expect(await kit.commentsOf(codOrderId)).toEqual([{ authorId: member.administratorId, body: NOTES }]);
    expect((await kit.historyOf(codOrderId)).at(-1)).toEqual({
      actorKind: 'staff',
      actorId: member.administratorId,
      payload: {
        ...{ returnId, returnKind: 'after-delivery', returnState: 'processed', units: 4 },
        ...{ restock: 2, damaged: 1, missing: 1 },
      },
    });
    expect(await kit.summariesOf(codOrderId)).toEqual(['Return opened', 'Order comment added', 'Return processed']);
    expect([await kit.stockIn(), (await kit.orderRowOf(order))['status']]).toEqual(before);
    const logged = logger.lines.filter((line) => line.includes('returns.process'));
    expect(logged).toHaveLength(1);
    expect(JSON.parse(logged[0]?.slice(logged[0].indexOf('{')) ?? '')).toEqual({
      event: 'returns.processed',
      ...{ businessId: a().businessId, returnId, mode: 'single', outcome: 'ok', codOrderId, kind: 'after-delivery' },
      units: { restock: 2, damaged: 1, missing: 1 },
    });
    expect(logger.lines.join('\n')).not.toContain(NOTES);
  });

  it('answers "already processed" the second time, whatever is sent, and tells nobody again (case 9)', async () => {
    // Arrange
    const { codOrderId, returnId, arrived } = await anOpenReturn();
    await kit.processReturn(returnId, arrived(3, 0));
    const once = await kit.writtenFor(codOrderId);
    const logger = new RecordingLogger();
    Logger.useLogger(logger);

    // Act
    const answers = [
      await kit.processReturn(returnId, arrived(3, 0)),
      await kit.processReturn(returnId, { ...arrived(9, 0), notes: NOTES }),
      await kit.cancel(returnId),
    ];

    // Assert
    expect(answers.map(codeOf)).toEqual([
      [409, C.ALREADY_PROCESSED],
      [409, C.ALREADY_PROCESSED],
      [409, C.NOT_CANCELLABLE],
    ]);
    expect(await kit.writtenFor(codOrderId)).toEqual(once);
    expect(once.events).toHaveLength(1);
    const refused = logger.lines.filter((line) => line.includes('returns.process'));
    expect(refused).toHaveLength(2);
    for (const line of refused) {
      expect(line).toContain('"event":"returns.process.refused"');
      expect(line).toContain(`"code":"${C.ALREADY_PROCESSED}"`);
    }
  });

  it('tells each of two returns of one order apart (case 9)', async () => {
    // Arrange
    const { codOrderId, itemId, returnId, arrived } = await anOpenReturn(3, 2);
    await kit.processReturn(returnId, arrived(2, 0));

    // Act
    const second = await kit.opened(codOrderId, { itemId, quantity: 1 });
    await kit.processReturn(second, arrived(1, 1));

    // Assert
    const events = await kit.processedEventsOf(codOrderId);
    expect(events.map((event) => [event.returnId, event.lines[0]?.restockQty, event.lines[0]?.damagedQty])).toEqual([
      [returnId, 2, 0],
      [second, 0, 1],
    ]);
  });

  it('refuses quantities that do not add up, or an id that is no open return, writing nothing', async () => {
    // Arrange
    const { codOrderId, goods, returnId, arrived } = await anOpenReturn();
    const cancelled = await anOpenReturn();
    await kit.cancel(cancelled.returnId);
    const before = await kit.writtenFor(codOrderId);
    const [product] = arrived(3, 0).products;

    // Act
    const answers = [
      await kit.processReturn(returnId, arrived(4, 0)),
      await kit.processReturn(returnId, arrived(1, 2)),
      await kit.processReturn(returnId, { products: [{ ...product, variantId: '999999' }] }),
      await kit.processReturn(returnId, { products: [{ ...product, productId: '999999' }] }),
      await kit.processReturn(returnId, {
        products: [product ?? {}, { variantId: '999999', totalQuantity: 0, damageQuantity: 0 }],
      }),
      await kit.processReturn(returnId, { products: [product ?? {}, { ...product }] }),
      await kit.processReturn(returnId, { products: [] }),
      await kit.processReturn(returnId, { products: [{ ...goods, totalQuantity: -1, damageQuantity: 0 }] }),
      await kit.processReturn(cancelled.returnId, cancelled.arrived(3, 0)),
      await kit.processReturn('not-an-id', arrived(3, 0)),
      await kit.processReturn(codOrderId, arrived(3, 0)),
    ];

    // Assert
    expect(answers.map(codeOf)).toEqual([
      ...Array<unknown>(5).fill([422, C.QUANTITY_INVALID]),
      ...Array<unknown>(3).fill([422, C.INVALID_INPUT]),
      [409, C.NOT_RETURNED],
      [404, C.NOT_FOUND],
      [404, C.NOT_FOUND],
    ]);
    expect(await kit.writtenFor(codOrderId)).toEqual(before);
  });

  it('writes nothing when the order can take no more comments, and says why (Review Focus 3)', async () => {
    // Arrange
    const { codOrderId, returnId, arrived } = await anOpenReturn();
    await kit.fillComments(codOrderId, COMMENTS_MAX);
    const before = await kit.writtenFor(codOrderId);

    // Act
    const answer = await kit.processReturn(returnId, { ...arrived(3, 0), notes: NOTES });
    const after = await kit.writtenFor(codOrderId);
    const withoutNotes = await kit.processReturn(returnId, arrived(3, 0));

    // Assert
    expect(codeOf(answer)).toEqual([422, ORDER_COMMENT_LIMIT_CODE]);
    expect(answer.body['message']).toBe('This order has reached its comment limit.');
    expect(after).toEqual(before);
    expect(withoutNotes.status).toBe(200);
  });

  it('counts a cart line and a gift line of one variant once, though it was deleted since (Review Focus 2)', async () => {
    // Arrange
    const { codOrderId } = await kit.delivered(2);
    const giftId = await kit.addGift(codOrderId, 1);
    const paidId = (await kit.linesOf(codOrderId)).find((id) => id !== giftId) ?? '';
    const goods = await kit.goodsOf(codOrderId);
    const units = [
      { itemId: paidId, quantity: 2 },
      { itemId: giftId, quantity: 1 },
    ];
    const returnId = await kit.opened(codOrderId, ...units);
    const deleted = (at: string) =>
      kit.api().sql(`UPDATE product_variant SET "deletedAt" = ${at} WHERE id = $1`, [goods.variantId]);
    await deleted('now()');

    // Act: the other tests' orders need the variant back
    const answer = await kit
      .processReturn(returnId, { products: [{ ...goods, totalQuantity: 3, damageQuantity: 1 }] })
      .finally(() => deleted('NULL'));

    // Assert
    expect(answer.status).toBe(200);
    const lines = [{ ...goods, restockQty: 2, damagedQty: 1, missingQty: 0 }];
    expect(await kit.storedLinesOf(returnId)).toEqual(lines);
    expect((await kit.processedEventsOf(codOrderId)).map((event) => event.lines)).toEqual([lines]);
  });

  it("tells an exchange's return with the original order and the exchange's parcel, the absent units missing (case 5)", async () => {
    // Arrange
    const original = await kit.aDelivered(3);
    const itemId = await kit.lineOf(original.codOrderId);
    const exchange = await kit.exchanged(original, [{ itemId, quantity: 2 }]);
    await kit.api().asOwner(a());
    const [planned] = await kit.returnsOf(original.codOrderId);
    const returnId = planned?.id ?? '';
    const goods = await kit.goodsOf(original.codOrderId);
    const body = { products: [{ ...goods, totalQuantity: 1, damageQuantity: 0 }] };
    const early = await kit.processReturn(returnId, body);
    const parcelId = await kit.dispatched(exchange);
    await kit.hear(parcelId, 'delivered');
    await kit.consume(exchange.codOrderId);

    // Act
    const answer = await kit.processReturn(returnId, body);

    // Assert
    expect(codeOf(early)).toEqual([409, C.NOT_RETURNED]);
    expect(answer.status).toBe(200);
    const { codOrderId, orderId } = original;
    expect(await kit.processedEventsOf(codOrderId)).toMatchObject([
      { returnId, codOrderId, orderId, parcelId, kind: 'exchange', lines: [{ restockQty: 1, missingQty: 1 }] },
    ]);
    expect(await kit.processedEventsOf(exchange.codOrderId)).toEqual([]);
  });

  it('writes nothing at all when its event cannot be written, and logs the return by id only', async () => {
    // Arrange
    const { codOrderId, returnId, arrived } = await anOpenReturn();
    const before = await kit.writtenFor(codOrderId);
    const logger = new RecordingLogger();
    Logger.useLogger(logger);
    const outbox = vi
      .spyOn(suite.app.get(ReturnProcessedOutbox), 'processed')
      .mockRejectedValueOnce(new QueryFailedError('INSERT', [], Object.assign(new Error(NOTES), { code: '23514' })));

    // Act
    const answer = await kit.processReturn(returnId, { ...arrived(3, 0), notes: NOTES });
    const after = await kit.writtenFor(codOrderId);
    outbox.mockRestore();
    const again = await kit.processReturn(returnId, { ...arrived(3, 0), notes: NOTES });

    // Assert
    expect(answer.status).toBe(500);
    expect(after).toEqual(before);
    expect(again.status).toBe(200);
    const [failed] = logger.lines.filter((line) => line.includes('returns.process.failed'));
    const facts = { businessId: a().businessId, returnId, mode: 'single', outcome: 'failed' };
    const fault = { kind: 'after-delivery', errorClass: 'QueryFailedError', sqlState: '23514' };
    expect(JSON.parse(failed?.slice(failed.indexOf('{')) ?? '')).toEqual({
      event: 'returns.process.failed',
      ...facts,
      ...fault,
    });
    expect(logger.lines.filter((line) => line.includes('returns.process')).join('\n')).not.toContain(NOTES);
  });
});

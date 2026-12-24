import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import {
  DomainError,
  MOVE_CONFLICT_CODE,
  ORDER_COMMENT_LIMIT_CODE,
  ORDER_NOT_FOUND_CODE,
  RETURN_ERROR_CODES as C,
  RETURN_ROUTES,
} from '@cod/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { pathOf, TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { ProcessReturnService } from '../../application/process-return.service';
import { consumerKit } from './consumer-kit';
import { codeOf, processKit } from './process-kit';
import { returnsKit, returnsSuite } from './returns-kit';

const suite = returnsSuite(1018);
const dispatching = dispatchKit(suite);
const kit = {
  ...dispatching,
  ...returnsKit(suite, dispatching),
  ...consumerKit(suite, dispatching),
  ...processKit(dispatching),
};

/** What one return's event and row say of its parcel: a published event is never corrected (P5.S3, R20). */
describe('the parcel a processed return names', { timeout: TEST_TIMEOUT_MS }, () => {
  const a = () => suite.fixtures.a;
  beforeEach(() => kit.api().asOwner(a()));

  /** Processes return `returnId` of the order with `units` good units of its first variant. */
  const arrive = async (codOrderId: string, returnId: string, units: number) => {
    const goods = await kit.goodsOf(codOrderId);
    const body = { products: [{ ...goods, totalQuantity: units, damageQuantity: 0 }] };
    const answer = await kit.processReturn(returnId, body);
    expect([answer.status, answer.text]).toEqual([200, expect.any(String)]);
  };
  /** The parcel and the exchange of each of the order's events, and the parcel its row holds. */
  const toldOf = async (codOrderId: string) => {
    const returns = await kit.returnsOf(codOrderId);
    return (await kit.processedEventsOf(codOrderId)).map(({ returnId, kind, parcelId, exchangeOrderId }) => ({
      ...{ kind, parcelId, exchangeOrderId },
      saved: returns.find(({ id }) => id === returnId)?.parcelId,
    }));
  };

  it("is the exchange's, though the parcel's event was not heard yet", async () => {
    // Arrange
    const original = await kit.aDelivered(2);
    const { codOrderId } = original;
    const exchange = await kit.exchanged(original, [{ itemId: await kit.lineOf(codOrderId), quantity: 2 }]);
    const parcelId = await kit.dispatched(exchange);
    await kit.hear(parcelId, 'delivered');
    const [planned] = await kit.returnsOf(codOrderId);

    // Act
    await arrive(codOrderId, planned?.id ?? '', 2);

    // Assert
    expect(planned).toMatchObject({ state: 'planned', parcelId: null });
    const told = { kind: 'exchange', parcelId, exchangeOrderId: exchange.codOrderId, saved: parcelId };
    expect(await toldOf(codOrderId)).toEqual([told]);
    expect((await kit.rawEventsOf(codOrderId))[0]).toMatchObject({ parcelId, exchangeOrderId: exchange.codOrderId });
  });

  it("is the order's, though only the order's own event was heard", async () => {
    // Arrange
    const order = await kit.confirmed(a().stores[0], 2);
    const { codOrderId } = order;
    const parcelId = await kit.dispatched(order);
    await kit.hear(parcelId, 'returned');
    await kit.consumeOne(codOrderId, 'order.returned');
    const [opened] = await kit.returnsOf(codOrderId);

    // Act
    await arrive(codOrderId, opened?.id ?? '', 2);
    await kit.consumeOne(codOrderId, 'parcel.status_changed');

    // Assert
    expect(opened).toMatchObject({ kind: 'undelivered', state: 'open', parcelId: null });
    expect(await toldOf(codOrderId)).toEqual([
      { kind: 'undelivered', parcelId, exchangeOrderId: null, saved: parcelId },
    ]);
  });

  it("is the order's for a return opened late, and none for goods the buyer brought back before", async () => {
    // Arrange: staff opened a return of one unit, then the parcel came back with the rest
    const order = await kit.confirmed(a().stores[0], 3);
    const { codOrderId } = order;
    const parcelId = await kit.dispatched(order);
    await kit.hear(parcelId, 'delivered');
    const first = await kit.opened(codOrderId, { itemId: await kit.lineOf(codOrderId), quantity: 1 });
    await kit.set(codOrderId, '"returnedAt" = now()');
    await arrive(codOrderId, first, 1);
    const late = (await kit.returnsOf(codOrderId))[1];

    // Act
    await arrive(codOrderId, late?.id ?? '', 2);

    // Assert
    expect(late).toMatchObject({ kind: 'undelivered', state: 'open', parcelId: null });
    expect(await toldOf(codOrderId)).toEqual([
      { kind: 'after-delivery', parcelId: null, exchangeOrderId: null, saved: null },
      { kind: 'undelivered', parcelId, exchangeOrderId: null, saved: parcelId },
    ]);
  });

  it('is none for an order no carrier took', async () => {
    // Arrange: its one parcel failed
    const order = await kit.confirmed();
    const { codOrderId } = order;
    const failed = await kit.parcel(order, await kit.account('finds'));
    await kit.api().sql(`UPDATE parcel SET state = 'failed' WHERE id = $1`, [failed]);
    await kit.set(codOrderId, `status = 'Returned'`);
    const returnId = await kit.opened(codOrderId, { itemId: await kit.lineOf(codOrderId), quantity: 1 });

    // Act
    await arrive(codOrderId, returnId, 1);

    // Assert
    expect(await toldOf(codOrderId)).toEqual([
      { kind: 'undelivered', parcelId: null, exchangeOrderId: null, saved: null },
    ]);
  });

  it('refuses the return of a parcel the buyer has, alone and in bulk, and says to cancel it (R20)', async () => {
    // Arrange: marked Returned by hand, then the carrier delivered it
    const order = await kit.confirmed(a().stores[0], 2);
    const { codOrderId } = order;
    const parcelId = await kit.dispatched(order);
    await kit.moveOrder(order, 'Returned');
    await kit.consume(codOrderId);
    await kit.api().asOwner(a());
    await kit.hear(parcelId, 'delivered');
    const returnId = (await kit.returnsOf(codOrderId))[0]?.id ?? '';
    const goods = await kit.goodsOf(codOrderId);
    const before = await kit.writtenFor(codOrderId);

    // Act
    const single = await kit.processReturn(returnId, {
      products: [{ ...goods, totalQuantity: 2, damageQuantity: 0 }],
    });
    const bulk = await kit.processAll([returnId], 'restock');
    const after = await kit.writtenFor(codOrderId);
    const cancelled = await kit.cancel(returnId);

    // Assert
    expect(codeOf(single)).toEqual([409, C.NOT_RETURNED]);
    expect(single.body['message']).toBe(
      'These goods have not come back. If the buyer has them, cancel the open return.',
    );
    expect(bulk.body['results']).toEqual([{ id: returnId, status: 'failed', code: C.NOT_RETURNED }]);
    expect(after).toEqual(before);
    expect(cancelled.status).toBe(200);
  });
});

class OrderOpsRefusal extends DomainError {
  constructor(readonly code: string) {
    super('not for the client');
  }
}

describe('a refusal of order-ops, on the returns routes', { timeout: TEST_TIMEOUT_MS }, () => {
  it.each([
    [MOVE_CONFLICT_CODE, 409, MOVE_CONFLICT_CODE],
    [ORDER_COMMENT_LIMIT_CODE, 422, ORDER_COMMENT_LIMIT_CODE],
    // One answer on every route for an order out of reach.
    [ORDER_NOT_FOUND_CODE, 404, C.NOT_FOUND],
  ])('reads %s in Arabic and in English', async (thrown, statusCode, code) => {
    // Arrange
    await kit.api().asOwner(suite.fixtures.a);
    const { port } = (suite.app.getHttpServer() as Server).address() as AddressInfo;
    const service = suite.app.get(ProcessReturnService);
    const spy = vi.spyOn(service, 'process').mockRejectedValue(new OrderOpsRefusal(thrown));
    const body = JSON.stringify({ products: [{ variantId: '1', totalQuantity: 1, damageQuantity: 0 }] });
    const readIn = async (language: string): Promise<unknown> => {
      const url = `http://localhost:${String(port)}${pathOf(RETURN_ROUTES.process, '7')}`;
      const headers = { 'accept-language': language };
      return (await suite.environment.adminClient.fetch(url, { method: 'POST', headers, body })).json();
    };

    // Act
    const [ar, en] = [await readIn('ar'), await readIn('en')];
    spy.mockRestore();

    // Assert
    expect(ar).toEqual({
      statusCode,
      code,
      message: expect.stringMatching(/^[\u0600-\u06FF][\u0600-\u06FF .]+$/) as string,
    });
    expect(en).toEqual({ statusCode, code, message: expect.stringMatching(/^[A-Z][a-z .A-Z]+$/) as string });
  });
});

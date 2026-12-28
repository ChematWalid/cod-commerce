import { RETURN_ERROR_CODES as C } from '@cod/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { type ConfirmedOrder, dispatchKit, fakes } from '../../../carriers/tests/integration/dispatch-kit';
import { consumerKit } from './consumer-kit';
import { returnsKit, returnsSuite } from './returns-kit';

const suite = returnsSuite(1003);
const dispatching = dispatchKit(suite);
const kit = { ...dispatching, ...returnsKit(suite, dispatching), ...consumerKit(suite, dispatching) };

const codeOf = ({ status, body }: { status: number; body: Record<string, unknown> }) => [status, body['code']];

/** The return planned for an exchange, settled by what became of the exchange (P5.S3, R5). */
describe('the return an exchange plans', { timeout: TEST_TIMEOUT_MS }, () => {
  /** A delivered order of three units, two of them planned to come back for an exchange. */
  const anExchange = async (deliver: (quantity: number) => Promise<ConfirmedOrder> = kit.aDelivered) => {
    const original = await deliver(3);
    const itemId = await kit.lineOf(original.codOrderId);
    const exchange = await kit.exchanged(original, [{ itemId, quantity: 2 }]);
    await kit.api().asOwner(suite.fixtures.a);
    return { original, itemId, exchange };
  };
  const stateOf = async ({ codOrderId }: ConfirmedOrder) =>
    (await kit.returnsOf(codOrderId)).map(({ kind, state }) => [kind, state]);
  beforeEach(() => kit.api().asOwner(suite.fixtures.a));

  it('holds its units and blocks every other return until the exchange ends', async () => {
    // Arrange
    const { original, itemId } = await anExchange();

    // Act
    const answer = await kit.open(original.codOrderId, [{ itemId, quantity: 1 }]);

    // Assert
    expect(codeOf(answer)).toEqual([409, C.IN_PROGRESS]);
    expect(await kit.leftOf(original.codOrderId)).toEqual({ status: 'in-progress', left: [1] });
    expect(await stateOf(original)).toEqual([['exchange', 'planned']]);
    expect(await kit.historyOf(original.codOrderId)).toEqual([]);
  });

  it('opens once when the exchange is delivered, with its parcel', async () => {
    // Arrange
    const { original, itemId, exchange } = await anExchange();
    const parcelId = await kit.dispatched(exchange);
    await kit.hear(parcelId, 'delivered');

    // Act
    await kit.consume(exchange.codOrderId);
    await kit.consume(exchange.codOrderId);

    // Assert
    const [opened, ...others] = await kit.returnsOf(original.codOrderId);
    expect(others).toEqual([]);
    expect(opened).toMatchObject({
      kind: 'exchange',
      state: 'open',
      parcelId,
      exchangeOrderId: exchange.codOrderId,
      units: { [itemId]: 2 },
      openedAt: expect.any(Date) as Date,
    });
    expect(await kit.historyOf(original.codOrderId)).toMatchObject([
      { actorKind: 'system', payload: { returnState: 'open', units: 2 } },
    ]);
    expect(await kit.returnsOf(exchange.codOrderId)).toEqual([]);
  });

  it('leaves the goods of the delivered exchange to a return of their own (case 8b)', async () => {
    // Arrange
    const { original, exchange } = await anExchange();
    await kit.hear(await kit.dispatched(exchange), 'delivered');
    await kit.consume(exchange.codOrderId);
    const line = await kit.lineOf(exchange.codOrderId);

    // Act
    await kit.opened(exchange.codOrderId, { itemId: line, quantity: 1 });

    // Assert
    expect(await kit.returnsOf(exchange.codOrderId)).toMatchObject([
      { kind: 'after-delivery', state: 'open', exchangeOrderId: null, units: { [line]: 1 } },
    ]);
    expect(await stateOf(original)).toEqual([['exchange', 'open']]);
  });

  it('is void when the exchange is refused at the door, whose own goods come back instead', async () => {
    // Arrange
    const { original, itemId, exchange } = await anExchange();
    const parcelId = await kit.dispatched(exchange);
    await kit.hear(parcelId, 'returned');

    // Act
    await kit.consume(exchange.codOrderId);
    const { status, items } = await kit.viewOf(original.codOrderId);
    const returnId = await kit.opened(original.codOrderId, { itemId, quantity: 2 });
    const [suggestedAgain] = (await kit.viewOf(original.codOrderId)).items;

    // Assert
    expect(await kit.returnsOf(exchange.codOrderId)).toMatchObject([{ kind: 'undelivered', state: 'open', parcelId }]);
    expect(status).toBe('ok');
    expect(items).toMatchObject([{ itemId, ordered: 3, left: 3, suggested: 2 }]);
    expect(suggestedAgain?.suggested).toBe(0);
    expect(await stateOf(original)).toEqual([
      ['exchange', 'void'],
      ['after-delivery', 'open'],
    ]);
    expect((await kit.returnsOf(original.codOrderId))[1]?.id).toBe(returnId);
  });

  it('is void for a cancelled exchange once staff open another, which suggests nothing', async () => {
    // Arrange: no event of ours says it, and none is needed.
    const { original, itemId, exchange } = await anExchange();
    await kit.set(exchange.codOrderId, `status = 'Cancelled'`);

    // Act
    const view = await kit.viewOf(original.codOrderId);
    const planned = await stateOf(original);
    await kit.opened(original.codOrderId, { itemId, quantity: 3 });

    // Assert
    expect(view).toMatchObject({ status: 'ok', items: [{ left: 3, suggested: 0 }] });
    expect(planned).toEqual([['exchange', 'planned']]);
    expect(await stateOf(original)).toEqual([
      ['exchange', 'void'],
      ['after-delivery', 'open'],
    ]);
  });

  it('stays planned for one cancelled while its parcel is still at a carrier (case 4c)', async () => {
    // Arrange
    const { original, itemId, exchange } = await anExchange();
    await kit.set(exchange.codOrderId, `status = 'Cancelled', "dispatchedAt" = now()`);

    // Act
    const answer = await kit.open(original.codOrderId, [{ itemId, quantity: 1 }]);

    // Assert
    expect(codeOf(answer)).toEqual([409, C.IN_PROGRESS]);
    expect(await stateOf(original)).toEqual([['exchange', 'planned']]);
  });

  it('opens on the next request when the delivery event was lost, though that request is refused (R5)', async () => {
    // Arrange
    const { original, itemId, exchange } = await anExchange();
    await kit.set(exchange.codOrderId, `status = 'Delivered', "dispatchedAt" = now(), "deliveredAt" = now()`);

    // Act
    const answer = await kit.open(original.codOrderId, [{ itemId, quantity: 1 }]);

    // Assert
    expect(codeOf(answer)).toEqual([409, C.IN_PROGRESS]);
    expect(await stateOf(original)).toEqual([['exchange', 'open']]);
  });

  it('opens for an exchange an administrator marked Delivered, without a parcel', async () => {
    // Arrange
    const { original, exchange } = await anExchange();
    await kit.dispatched(exchange);
    await kit.moveFulfilment(exchange, 'Delivered');

    // Act
    const topics = await kit.consume(exchange.codOrderId);

    // Assert
    expect(topics).toEqual(['order.delivered']);
    expect(await kit.returnsOf(original.codOrderId)).toMatchObject([
      { kind: 'exchange', state: 'open', parcelId: null },
    ]);
  });

  it.each([
    ['comes back', (parcelId: string) => kit.hear(parcelId, 'returned')],
    ['is lost', (parcelId: string) => kit.markLost(parcelId)],
  ])('frees the original when an exchange marked Delivered by hand %s after all', async (_case, end) => {
    const { original, itemId, exchange } = await anExchange();
    const parcelId = await kit.dispatched(exchange);
    await kit.moveFulfilment(exchange, 'Delivered');
    await kit.consume(exchange.codOrderId);
    const opened = await stateOf(original);

    await end(parcelId);
    await kit.consume(exchange.codOrderId);
    await kit.consume(exchange.codOrderId);

    expect(opened).toEqual([['exchange', 'open']]);
    expect(await stateOf(original)).toEqual([['exchange', 'void']]);
    await kit.opened(original.codOrderId, { itemId, quantity: 3 });
  });

  it('stays planned when the exchange cannot leave: no carrier delivered the goods it gives back (D5310)', async () => {
    // Arrange
    const { original, exchange } = await anExchange(kit.delivered);
    const before = fakes.finds.creates.length;

    // Act
    const parcelId = await kit.dispatched(exchange);

    // Assert
    expect(await kit.rowOf(parcelId)).toMatchObject({ state: 'failed', reason: 'exchangeUnavailable' });
    expect(fakes.finds.creates).toHaveLength(before);
    expect(await stateOf(original)).toEqual([['exchange', 'planned']]);
  });

  it('is not planned for units already held, nor for an order nobody received', async () => {
    // Arrange
    const { original, itemId } = await anExchange();
    const used = await kit.delivered(1);
    const usedLine = await kit.lineOf(used.codOrderId);
    await kit.process(await kit.opened(used.codOrderId, { itemId: usedLine, quantity: 1 }));
    const waiting = await kit.confirmed();
    const waitingLine = await kit.lineOf(waiting.codOrderId);

    // Act
    const plans = [
      () => kit.exchanged(original, [{ itemId, quantity: 1 }]),
      () => kit.exchanged(used, [{ itemId: usedLine, quantity: 1 }]),
      () => kit.exchanged(waiting, [{ itemId: waitingLine, quantity: 1 }]),
    ];

    // Assert
    const codes = [];
    for (const plan of plans) codes.push(await plan().catch((error: unknown) => (error as { code: unknown }).code));
    expect(codes).toEqual([C.IN_PROGRESS, C.UNITS_EXCEEDED, C.NOT_DELIVERED]);
    expect(await kit.returnsOf(original.codOrderId)).toHaveLength(1);
    expect(await kit.returnsOf(waiting.codOrderId)).toEqual([]);
  });
});

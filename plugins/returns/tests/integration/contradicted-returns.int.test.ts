import { RETURN_ERROR_CODES as C } from '@cod/shared';
import { Logger } from '@vendure/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { RecordingLogger } from '../../../carriers/tests/fixtures/recording-logger';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { type ConfirmedOrder, dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { takeoverKit } from '../../../carriers/tests/integration/parcel-takeover-kit';
import { consumerKit } from './consumer-kit';
import { returnsKit, returnsSuite } from './returns-kit';

const suite = returnsSuite(1004);
const dispatching = dispatchKit(suite);
const kit = { ...dispatching, ...returnsKit(suite, dispatching), ...consumerKit(suite, dispatching) };
const { takenOver } = takeoverKit(suite, dispatching);

const codeOf = ({ status, body }: { status: number; body: Record<string, unknown> }) => [status, body['code']];

/** The carrier contradicts what staff did by hand: what the parcel did wins (P5.S3, R18, R19; case 12). */
describe('an exchange thought void, then delivered', { timeout: TEST_TIMEOUT_MS }, () => {
  const a = () => suite.fixtures.a;
  beforeEach(() => kit.api().asOwner(a()));

  const stateOf = async ({ codOrderId }: ConfirmedOrder) =>
    (await kit.returnsOf(codOrderId)).map(({ kind, state }) => [kind, state]);
  /** The units of the order's one line that its live returns expect; more than it has is a unit counted twice. */
  const heldOf = async ({ codOrderId }: ConfirmedOrder) =>
    (await kit.returnsOf(codOrderId))
      .filter(({ state }) => state !== 'void')
      .flatMap(({ units }) => Object.values(units))
      .reduce((sum, units) => sum + units, 0);
  const conflictRowsOf = ({ codOrderId }: ConfirmedOrder) =>
    kit
      .api()
      .sql(`SELECT "actorKind", payload FROM order_event WHERE "codOrderId" = $1 AND kind = 'exchange'`, [codOrderId]);

  /** An exchange of both units of a delivered order, moved to Returned by hand while its parcel travels. */
  const returnedByHand = async () => {
    const original = await kit.aDelivered(2);
    const itemId = await kit.lineOf(original.codOrderId);
    const exchange = await kit.exchanged(original, [{ itemId, quantity: 2 }]);
    const parcelId = await kit.dispatched(exchange);
    await kit.moveOrder(exchange, 'Returned');
    await kit.consume(exchange.codOrderId);
    await kit.api().asOwner(a());
    return { original, itemId, exchange, parcelId };
  };

  /** The same, cancelled by hand after its dispatch got no answer; `meanwhile` runs before the carrier says it has it. */
  const cancelledInFlight = async (meanwhile: (original: ConfirmedOrder, itemId: string) => Promise<unknown>) => {
    const original = await kit.delivered(2);
    const itemId = await kit.lineOf(original.codOrderId);
    const { order: exchange, parcelId } = await takenOver(async (order) => {
      await kit.planned(original, order, [{ itemId, quantity: 2 }]);
      await kit.cancelOrder(order);
      await kit.api().asOwner(a());
      await meanwhile(original, itemId);
    });
    return { original, itemId, exchange, parcelId };
  };

  it('reopens its return after a move to Returned by hand', async () => {
    // Arrange
    const { original, itemId, exchange, parcelId } = await returnedByHand();
    const before = [await stateOf(original), await stateOf(exchange)];
    const occurredAt = new Date('2026-12-22T09:00:00.000Z');

    // Act
    await kit.hear(parcelId, 'delivered', { occurredAt });
    await kit.consume(exchange.codOrderId);
    await kit.consume(exchange.codOrderId);

    // Assert
    expect(before).toEqual([[['exchange', 'void']], [['undelivered', 'open']]]);
    const { deliveredAt } = await kit.orderRowOf(exchange);
    expect(await kit.returnsOf(original.codOrderId)).toMatchObject([
      { kind: 'exchange', state: 'open', parcelId, openedAt: deliveredAt, conflictAt: null, units: { [itemId]: 2 } },
    ]);
    const history = await kit.historyOf(original.codOrderId);
    expect(history.map(({ payload }) => payload['returnState'])).toEqual(['void', 'open']);
    expect(await conflictRowsOf(original)).toEqual([]);
  });

  it('lets staff cancel the return of goods the buyer has, for good, and open another', async () => {
    // Arrange
    const { exchange, parcelId } = await returnedByHand();
    const { codOrderId } = exchange;
    const [own] = await kit.returnsOf(codOrderId);
    const early = await kit.cancel(own?.id ?? '');
    await kit.hear(parcelId, 'delivered');
    await kit.consume(codOrderId);

    // Act
    const answer = await kit.cancel(own?.id ?? '');
    await kit.consume(codOrderId);

    // Assert
    expect(codeOf(early)).toEqual([409, C.NOT_CANCELLABLE]);
    expect(answer.status).toBe(200);
    expect(await stateOf(exchange)).toEqual([['undelivered', 'void']]);
    await kit.opened(codOrderId, { itemId: await kit.lineOf(codOrderId), quantity: 1 });
    expect(await stateOf(exchange)).toEqual([
      ['undelivered', 'void'],
      ['after-delivery', 'open'],
    ]);
  });

  it('reopens its return after a cancel while nobody knew the carrier had the parcel', async () => {
    // Arrange: a member opened a return meanwhile, which settled the planned one, and took it back
    const { original, exchange, parcelId } = await cancelledInFlight(async ({ codOrderId }, itemId) => {
      await kit.cancel(await kit.opened(codOrderId, { itemId, quantity: 1 }));
    });
    const before = await stateOf(original);

    // Act
    await kit.hear(parcelId, 'delivered');
    await kit.consume(exchange.codOrderId);

    // Assert
    expect(before).toEqual([
      ['exchange', 'void'],
      ['after-delivery', 'void'],
    ]);
    expect(await kit.returnsOf(original.codOrderId)).toMatchObject([
      { kind: 'exchange', state: 'open', parcelId },
      { kind: 'after-delivery', state: 'void' },
    ]);
    expect(await heldOf(original)).toBe(2);
  });

  it('tells staff once, on both orders, when its units are taken', async () => {
    // Arrange
    const { original, exchange, parcelId } = await cancelledInFlight(async ({ codOrderId }, itemId) => {
      await kit.process(await kit.opened(codOrderId, { itemId, quantity: 1 }));
    });
    const logger = new RecordingLogger();
    Logger.useLogger(logger);
    const conflicts = () => logger.lines.filter((line) => line.includes('returns.exchange.conflict'));
    await kit.hear(parcelId, 'delivered');

    // Act
    await kit.consume(exchange.codOrderId);
    await vi.waitFor(() => {
      expect(conflicts()).toHaveLength(1);
    });
    const first = await kit.returnsOf(original.codOrderId);
    await kit.consume(exchange.codOrderId);
    await kit.tell('order.delivered', exchange.codOrderId);

    // Assert
    expect(first).toMatchObject([
      { kind: 'exchange', state: 'void', parcelId, conflictAt: expect.any(Date) as Date },
      { kind: 'after-delivery', state: 'processed', conflictAt: null },
    ]);
    expect(await kit.returnsOf(original.codOrderId)).toEqual(first);
    expect(await heldOf(original)).toBe(1);
    const told = { returnId: first[0]?.id, code: 'return-not-reopened' };
    expect(await conflictRowsOf(original)).toEqual([
      { actorKind: 'system', payload: { ...told, linkedOrderId: exchange.codOrderId } },
    ]);
    expect(await conflictRowsOf(exchange)).toEqual([
      { actorKind: 'system', payload: { ...told, linkedOrderId: original.codOrderId } },
    ]);
    expect(conflicts()).toHaveLength(1);
    expect(conflicts()[0]).toContain(`"codOrderId":"${original.codOrderId}"`);
  });

  it('reopens its return once the one that blocked it is cancelled, and empties the conflict', async () => {
    // Arrange
    let blocker = '';
    const { original, itemId, exchange, parcelId } = await cancelledInFlight(async ({ codOrderId }, line) => {
      blocker = await kit.opened(codOrderId, { itemId: line, quantity: 1 });
    });
    await kit.hear(parcelId, 'delivered');
    await kit.consume(exchange.codOrderId);
    const blocked = await kit.returnsOf(original.codOrderId);

    // Act
    const answer = await kit.cancel(blocker);
    await kit.consume(exchange.codOrderId);

    // Assert
    expect(blocked[0]).toMatchObject({ state: 'void', conflictAt: expect.any(Date) as Date });
    expect(answer.status).toBe(200);
    expect(await kit.returnsOf(original.codOrderId)).toMatchObject([
      { kind: 'exchange', state: 'open', parcelId, conflictAt: null, units: { [itemId]: 2 } },
      { kind: 'after-delivery', state: 'void' },
    ]);
    expect(await heldOf(original)).toBe(2);
    expect(await conflictRowsOf(original)).toHaveLength(1);
  });

  it('goes before the undelivered return of the original, which gets the units it leaves', async () => {
    // Arrange: the original came back too, while a return staff opened blocked both
    let blocker = '';
    const { original, itemId, exchange, parcelId } = await cancelledInFlight(async ({ codOrderId }, line) => {
      await kit.addGift(codOrderId, 1);
      blocker = await kit.opened(codOrderId, { itemId: line, quantity: 1 });
    });
    const { codOrderId } = original;
    await kit.hear(parcelId, 'delivered');
    await kit.consume(exchange.codOrderId);
    await kit.set(codOrderId, '"returnedAt" = now()');
    await kit.tell('order.returned', codOrderId);

    // Act
    await kit.cancel(blocker);
    const [reopened] = await kit.returnsOf(codOrderId);
    await kit.process(reopened?.id ?? '');
    await kit.tell('order.returned', codOrderId);

    // Assert
    expect(reopened).toMatchObject({ kind: 'exchange', state: 'open', units: { [itemId]: 2 } });
    const giftId = (await kit.linesOf(codOrderId)).find((id) => id !== itemId) ?? '';
    expect((await kit.returnsOf(codOrderId))[2]).toMatchObject({
      kind: 'undelivered',
      state: 'open',
      units: { [giftId]: 1 },
    });
    expect(await heldOf(original)).toBe(3);
  });

  it('counts no unit twice when a second exchange took its units, and reopens when that one is refused', async () => {
    // Arrange
    const { original, itemId, exchange, parcelId } = await returnedByHand();
    const second = await kit.exchanged(original, [{ itemId, quantity: 2 }]);
    const secondParcel = await kit.dispatched(second);
    await kit.hear(parcelId, 'delivered');
    await kit.consume(exchange.codOrderId);
    const during = [await stateOf(original), await heldOf(original)];

    // Act
    await kit.hear(secondParcel, 'returned');
    await kit.consume(second.codOrderId);

    // Assert
    expect(during).toEqual([
      [
        ['exchange', 'void'],
        ['exchange', 'planned'],
      ],
      2,
    ]);
    expect(await kit.returnsOf(original.codOrderId)).toMatchObject([
      { state: 'open', exchangeOrderId: exchange.codOrderId, conflictAt: null },
      { state: 'void', exchangeOrderId: second.codOrderId },
    ]);
    expect(await heldOf(original)).toBe(2);
  });
});

describe('a parcel that came back while a return was in progress (R18)', { timeout: TEST_TIMEOUT_MS }, () => {
  beforeEach(() => kit.api().asOwner(suite.fixtures.a));

  it('gets its return of every unit left once that one is cancelled', async () => {
    // Arrange
    const { codOrderId } = await kit.delivered(3);
    const itemId = await kit.lineOf(codOrderId);
    const blocker = await kit.opened(codOrderId, { itemId, quantity: 1 });
    await kit.set(codOrderId, '"returnedAt" = now()');
    await kit.tell('order.returned', codOrderId);

    // Act
    const answer = await kit.cancel(blocker);
    await kit.tell('order.returned', codOrderId);

    // Assert
    expect(answer.status).toBe(200);
    expect(await kit.returnsOf(codOrderId)).toMatchObject([
      { kind: 'after-delivery', state: 'void' },
      { kind: 'undelivered', state: 'open', openedById: null, units: { [itemId]: 3 } },
    ]);
  });
});

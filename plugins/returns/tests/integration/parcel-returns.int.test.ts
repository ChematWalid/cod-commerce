import { OutboxParkError } from '@cod/plugin-platform-outbox';
import { RETURN_ERROR_CODES as C } from '@cod/shared';
import { Logger } from '@vendure/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { RecordingLogger } from '../../../carriers/tests/fixtures/recording-logger';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { consumerKit } from './consumer-kit';
import { returnsKit, returnsSuite } from './returns-kit';

const suite = returnsSuite(1002);
const dispatching = dispatchKit(suite);
const kit = { ...dispatching, ...returnsKit(suite, dispatching), ...consumerKit(suite, dispatching) };

describe('returns opened by parcels (P5.S3, D5311)', { timeout: TEST_TIMEOUT_MS }, () => {
  const a = () => suite.fixtures.a;
  beforeEach(() => kit.api().asOwner(a()));

  it('opens one undelivered return of every unit when a parcel comes back, however often it is told', async () => {
    // Arrange
    const order = await kit.confirmed(a().stores[0], 3);
    const { codOrderId } = order;
    const giftId = await kit.addGift(codOrderId, 1);
    const parcelId = await kit.dispatched(order);
    const returnedAt = new Date('2026-12-22T09:00:00.000Z');
    await kit.hear(parcelId, 'returned', { occurredAt: returnedAt });
    const paidId = (await kit.linesOf(codOrderId)).find((id) => id !== giftId) ?? '';

    // Act
    const topics = await kit.consume(codOrderId);
    await kit.consume(codOrderId);

    // Assert
    expect(topics.sort()).toEqual(['order.returned', 'parcel.status_changed']);
    const [opened, ...others] = await kit.returnsOf(codOrderId);
    expect(others).toEqual([]);
    expect(opened).toMatchObject({
      kind: 'undelivered',
      state: 'open',
      // The order's own event names no parcel; the parcel's adds it, in either order.
      parcelId,
      openedById: null,
      units: { [paidId]: 3, [giftId]: 1 },
    });
    expect(await kit.historyOf(codOrderId)).toEqual([
      {
        actorKind: 'system',
        actorId: null,
        payload: { returnId: opened?.id, returnKind: 'undelivered', returnState: 'open', units: 4 },
      },
    ]);
    expect(await kit.orderRowOf(order)).toMatchObject({ status: 'Returned', trackingStatus: 'returned' });
  });

  it('opens none for a lost parcel, by event or by hand', async () => {
    const order = await kit.confirmed(a().stores[0], 2);
    const { codOrderId } = order;
    await kit.markLost(await kit.dispatched(order));

    const topics = await kit.consume(codOrderId);
    const answer = await kit.open(codOrderId, [{ itemId: await kit.lineOf(codOrderId), quantity: 1 }]);

    expect(topics.sort()).toEqual(['order.returned', 'parcel.status_changed']);
    expect([answer.status, answer.body['code']]).toEqual([409, C.NOT_DELIVERED]);
    expect(await kit.viewOf(codOrderId)).toMatchObject({ status: 'not-delivered' });
    expect(await kit.returnsOf(codOrderId)).toEqual([]);
  });

  it('opens it once for an order left Confirmed until its parcel came back', async () => {
    // Arrange: a fulfilment delivered by hand before the dispatch committed leaves the order Confirmed
    const { order, parcelId } = await kit.acceptedThen((moved) => kit.moveFulfilment(moved, 'Delivered'));
    const { status: whileAway } = await kit.orderRowOf(order);
    await kit.hear(parcelId, 'returned');

    // Act
    await kit.consume(order.codOrderId);

    // Assert
    expect(await kit.returnsOf(order.codOrderId)).toMatchObject([{ kind: 'undelivered', state: 'open', parcelId }]);
    expect(whileAway).toBe('Confirmed');
    expect(await kit.orderRowOf(order)).toMatchObject({ status: 'Returned' });
  });

  it('opens it without a parcel for an order an administrator moved to Returned (R3)', async () => {
    // Arrange
    const order = await kit.confirmed();
    await kit.dispatched(order);
    const answer = await kit.moveOrder(order, 'Returned');

    // Act
    const topics = await kit.consume(order.codOrderId);

    // Assert
    expect(answer).toBe('Returned');
    expect(topics).toEqual(['order.returned']);
    expect(await kit.returnsOf(order.codOrderId)).toMatchObject([
      { kind: 'undelivered', state: 'open', parcelId: null },
    ]);
  });

  it('opens nothing for a delivered order or a parcel on its way', async () => {
    // Arrange
    const order = await kit.confirmed();
    const parcelId = await kit.dispatched(order);
    await kit.hear(parcelId, 'in-transit');
    await kit.hear(parcelId, 'delivered');

    // Act
    const topics = await kit.consume(order.codOrderId);

    // Assert
    expect(topics.sort()).toEqual(['order.delivered', 'parcel.status_changed', 'parcel.status_changed']);
    expect(await kit.returnsOf(order.codOrderId)).toEqual([]);
  });

  it('takes only the units left, and leaves a return staff opened alone, saying why (R7)', async () => {
    // Arrange
    const part = await kit.delivered(3);
    const whole = await kit.delivered(1);
    const busy = await kit.delivered(2);
    const [partLine, wholeLine, busyLine] = [
      await kit.lineOf(part.codOrderId),
      await kit.lineOf(whole.codOrderId),
      await kit.lineOf(busy.codOrderId),
    ];
    await kit.process(await kit.opened(part.codOrderId, { itemId: partLine, quantity: 1 }));
    await kit.process(await kit.opened(whole.codOrderId, { itemId: wholeLine, quantity: 1 }));
    await kit.opened(busy.codOrderId, { itemId: busyLine, quantity: 1 });
    for (const { codOrderId } of [part, whole, busy]) await kit.set(codOrderId, '"returnedAt" = now()');
    const logger = new RecordingLogger();
    Logger.useLogger(logger);

    // Act
    for (const { codOrderId } of [part, whole, busy]) await kit.tell('order.returned', codOrderId);

    // Assert
    expect((await kit.returnsOf(part.codOrderId))[1]).toMatchObject({ kind: 'undelivered', units: { [partLine]: 2 } });
    expect(await kit.returnsOf(whole.codOrderId)).toHaveLength(1);
    expect(await kit.returnsOf(busy.codOrderId)).toMatchObject([{ kind: 'after-delivery', state: 'open' }]);
    const skipped = logger.lines.filter((line) => line.includes('returns.open.skipped'));
    expect(skipped).toHaveLength(2);
    expect(skipped[0]).toContain(`"codOrderId":"${whole.codOrderId}","code":"nothing-left"`);
    expect(skipped[1]).toContain(`"codOrderId":"${busy.codOrderId}","code":"in-progress"`);
  });

  it("acknowledges another business's order without touching it, and parks what it cannot read", async () => {
    // Arrange
    const { codOrderId } = await kit.delivered();

    // Act
    await kit.tell('order.returned', codOrderId, {}, suite.fixtures.b);
    // One at a time: a rejection nobody awaits yet fails the whole run.
    const malformed = [
      () => kit.tell('order.returned', codOrderId, { at: 'yesterday' }),
      () => kit.tell('parcel.status_changed', codOrderId, { to: 'gone' }),
    ];

    // Assert
    for (const deliver of malformed) await expect(deliver()).rejects.toBeInstanceOf(OutboxParkError);
    expect(await kit.returnsOf(codOrderId)).toEqual([]);
  });

  it('opens no return for a lost parcel, and does not park it', async () => {
    const { codOrderId } = await kit.confirmed();

    await kit.tell('parcel.status_changed', codOrderId, { to: 'lost' });

    expect(await kit.returnsOf(codOrderId)).toEqual([]);
  });

  it('opens one return when both events are handled at once', async () => {
    // Arrange
    const order = await kit.confirmed();
    const { codOrderId } = order;
    const parcelId = await kit.dispatched(order);
    await kit.hear(parcelId, 'returned');

    // Act
    await kit.whileHeld(
      codOrderId,
      () => [kit.consumeOne(codOrderId, 'order.returned'), kit.consumeOne(codOrderId, 'parcel.status_changed')],
      () => Promise.resolve(),
    );

    // Assert
    expect(await kit.returnsOf(codOrderId)).toMatchObject([{ kind: 'undelivered', state: 'open', parcelId }]);
  });

  it('opens one return when staff open it while the parcel tells it', async () => {
    // Arrange
    const { codOrderId } = await kit.delivered(2);
    await kit.set(codOrderId, `status = 'Returned', "returnedAt" = now()`);
    const itemId = await kit.lineOf(codOrderId);

    // Act
    const [answer] = await kit.whileHeld<unknown>(
      codOrderId,
      () => [
        kit.open(codOrderId, [{ itemId, quantity: 1 }]),
        kit.tell('parcel.status_changed', codOrderId, { parcelId: '78' }),
      ],
      () => Promise.resolve(),
    );

    // Assert
    expect([201, 409]).toContain((answer as { status: number }).status);
    expect(await kit.returnsOf(codOrderId)).toMatchObject([
      { kind: 'undelivered', state: 'open', parcelId: '78', units: { [itemId]: 2 } },
    ]);
  });

  it('runs from the outbox itself', async () => {
    // Arrange
    const order = await kit.confirmed();
    const parcelId = await kit.dispatched(order);
    kit.outbox.live = true;

    // Act
    await kit.hear(parcelId, 'returned');

    // Assert
    await vi.waitFor(
      async () => {
        expect(await kit.returnsOf(order.codOrderId)).toMatchObject([{ kind: 'undelivered', parcelId }]);
      },
      { timeout: 30_000, interval: 250 },
    );
  });

  it.each([
    {
      name: 'staff set a delivered order to Returned by hand',
      columns: `status = 'Returned'`,
      takesAll: false,
      opened: { kind: 'after-delivery', units: 1 },
    },
    {
      name: 'the parcel came back while the order reads Confirmed',
      columns: `status = 'Confirmed', "deliveredAt" = NULL, "returnedAt" = now()`,
      takesAll: true,
      opened: { kind: 'undelivered', units: 3 },
    },
  ])('tells the page what it will take when $name', async ({ columns, takesAll, opened }) => {
    // Arrange
    const { codOrderId } = await kit.delivered(3);
    const itemId = await kit.lineOf(codOrderId);
    await kit.set(codOrderId, columns);

    // Act
    const view = await kit.viewOf(codOrderId);
    await kit.opened(codOrderId, { itemId, quantity: 1 });

    // Assert
    expect(view).toMatchObject({ status: 'ok', takesAll, items: [{ itemId, left: 3, suggested: takesAll ? 3 : 0 }] });
    expect(await kit.returnsOf(codOrderId)).toMatchObject([{ kind: opened.kind, units: { [itemId]: opened.units } }]);
  });
});

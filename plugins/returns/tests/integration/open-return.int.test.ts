import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { RETURN_ERROR_CODES as C, type PermissionKey, RETURN_ROUTES } from '@cod/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { pathOf, TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import ar from '../../api/i18n/ar.json';
import { returnsKit, returnsSuite } from './returns-kit';

const suite = returnsSuite(999);
const dispatching = dispatchKit(suite);
const kit = { ...dispatching, ...returnsKit(suite, dispatching) };

const RETURNS: PermissionKey = 'orders.returns.create';
const codeOf = ({ status, body }: { status: number; body: Record<string, unknown> }) => [status, body['code']];

describe('"goods are coming back" (P5.S3, D5323)', { timeout: TEST_TIMEOUT_MS }, () => {
  const a = () => suite.fixtures.a;
  beforeEach(() => kit.api().asOwner(a()));

  it('opens a return of part of a line, naming the member, and leaves the order as it was', async () => {
    // Arrange
    const order = await kit.delivered(3);
    const { codOrderId } = order;
    const itemId = await kit.lineOf(codOrderId);
    const member = await kit.api().member(a(), ['orders.view', 'orders.view-all', RETURNS]);
    await kit.api().team.signIn(member, a().stores[0]);
    const before = await kit.orderRowOf(order);

    // Act
    const returnId = await kit.opened(codOrderId, { itemId, quantity: 2 });

    // Assert
    expect(await kit.returnsOf(codOrderId)).toMatchObject([
      { id: returnId, kind: 'after-delivery', state: 'open', parcelId: null, units: { [itemId]: 2 } },
    ]);
    const { lastTouchedAt, lastTouchedById, ...after } = await kit.orderRowOf(order);
    expect(after).toEqual(Object.fromEntries(Object.keys(after).map((column) => [column, before[column]])));
    expect([lastTouchedAt, lastTouchedById]).toEqual([expect.any(Date), member.administratorId]);
    const payload = { returnId, returnKind: 'after-delivery', returnState: 'open', units: 2 };
    expect(await kit.historyOf(codOrderId)).toEqual([{ actorKind: 'staff', actorId: member.administratorId, payload }]);
    const log = await kit
      .api()
      .sql('SELECT "actorAdministratorId"::int AS actor, summary, diff FROM activity_log WHERE "entityId" = $1', [
        codOrderId,
      ]);
    expect(log).toEqual([
      {
        actor: member.administratorId,
        summary: 'Return opened',
        diff: { codOrderId, from: null, to: null, changedFields: ['return'] },
      },
    ]);
    expect(await kit.leftOf(codOrderId)).toEqual({ status: 'in-progress', left: [1] });
  });

  it('gives a second return only what the processed first one did not expect', async () => {
    // Arrange
    const { codOrderId } = await kit.delivered(3);
    const giftId = await kit.addGift(codOrderId, 1);
    const [paid = '', gift = ''] = (await kit.viewOf(codOrderId)).items.map((item) => item.itemId).sort();
    const paidId = paid === giftId ? gift : paid;
    await kit.process(await kit.opened(codOrderId, { itemId: paidId, quantity: 2 }));

    // Act
    const tooMany = await kit.open(codOrderId, [{ itemId: paidId, quantity: 2 }]);
    const between = await kit.viewOf(codOrderId);
    await kit.process(await kit.opened(codOrderId, { itemId: paidId, quantity: 1 }, { itemId: giftId, quantity: 1 }));
    const after = await kit.leftOf(codOrderId);
    const nothing = await kit.open(codOrderId, [{ itemId: paidId, quantity: 1 }]);

    // Assert
    expect(codeOf(tooMany)).toEqual([422, C.UNITS_EXCEEDED]);
    expect(between.status).toBe('ok');
    expect(new Map(between.items.map(({ itemId, ordered, left }) => [itemId, [ordered, left]]))).toEqual(
      new Map([
        [paidId, [3, 1]],
        [giftId, [1, 1]],
      ]),
    );
    expect(after).toEqual({ status: 'nothing-left', left: [0, 0] });
    expect(codeOf(nothing)).toEqual([422, C.UNITS_EXCEEDED]);
    expect(await kit.returnsOf(codOrderId)).toHaveLength(2);
  });

  it('refuses what cannot come back, writing nothing', async () => {
    // Arrange
    const waiting = await kit.confirmed();
    const waitingLine = await kit.lineOf(waiting.codOrderId);
    const { codOrderId } = await kit.delivered(2);
    const itemId = await kit.lineOf(codOrderId);
    const one = { itemId, quantity: 1 };

    // Act
    const answers = [
      await kit.open(waiting.codOrderId, [{ itemId: waitingLine, quantity: 1 }]),
      await kit.open(codOrderId, []),
      await kit.open(codOrderId, [{ itemId, quantity: 0 }]),
      await kit.open(codOrderId, [{ itemId, quantity: -1 }]),
      await kit.open(codOrderId, [{ itemId, quantity: 1e20 }]),
      await kit.open(codOrderId, [{ itemId, quantity: Number.MAX_SAFE_INTEGER }]),
      await kit.open(codOrderId, [one, one]),
      await kit.open(codOrderId, [{ itemId, quantity: 3 }]),
      await kit.open(codOrderId, [one, { itemId: waitingLine, quantity: 1 }]),
      await kit.open('not-an-id', [one]),
    ];

    // Assert
    expect(answers.map(codeOf)).toEqual([
      [409, C.NOT_DELIVERED],
      [422, C.INVALID_INPUT],
      [422, C.INVALID_INPUT],
      [422, C.INVALID_INPUT],
      [422, C.INVALID_INPUT],
      [422, C.UNITS_EXCEEDED],
      [422, C.INVALID_INPUT],
      [422, C.UNITS_EXCEEDED],
      [422, C.UNITS_EXCEEDED],
      [404, C.NOT_FOUND],
    ]);
    expect(answers[0]?.body['message']).toBe('This order was not delivered, so nothing can come back yet.');
    for (const id of [codOrderId, waiting.codOrderId]) {
      expect(await kit.returnsOf(id)).toEqual([]);
      expect(await kit.historyOf(id)).toEqual([]);
    }
    expect(await kit.leftOf(waiting.codOrderId)).toEqual({ status: 'not-delivered', left: [1] });
  });

  it('answers a refusal in Arabic to an Arabic client', async () => {
    // Arrange
    const { codOrderId } = await kit.confirmed();
    const { port } = (suite.app.getHttpServer() as Server).address() as AddressInfo;

    // Act
    const answer = await suite.environment.adminClient.fetch(
      `http://localhost:${String(port)}${pathOf(RETURN_ROUTES.cancel, codOrderId)}`,
      { method: 'POST', headers: { 'accept-language': 'ar' } },
    );

    // Assert
    const message = ar.error['returns-not-found'];
    expect(await answer.json()).toEqual({ statusCode: 404, code: C.NOT_FOUND, message });
  });

  it('refuses a second return while one is open', async () => {
    // Arrange
    const { codOrderId } = await kit.delivered(2);
    const one = { itemId: await kit.lineOf(codOrderId), quantity: 1 };
    await kit.opened(codOrderId, one);

    // Act
    const answer = await kit.open(codOrderId, [one]);

    // Assert
    expect(codeOf(answer)).toEqual([409, C.IN_PROGRESS]);
    expect(await kit.returnsOf(codOrderId)).toHaveLength(1);
  });

  it('opens one undelivered return of everything left for an order returned before anyone heard it (R6)', async () => {
    // Arrange
    const { codOrderId } = await kit.delivered(3);
    const itemId = await kit.lineOf(codOrderId);
    await kit.process(await kit.opened(codOrderId, { itemId, quantity: 1 }));
    await kit.set(codOrderId, `status = 'Returned', "deliveredAt" = NULL`);

    // Act
    const returnId = await kit.opened(codOrderId, { itemId, quantity: 1 });
    const again = await kit.open(codOrderId, [{ itemId, quantity: 1 }]);

    // Assert
    expect((await kit.returnsOf(codOrderId))[1]).toMatchObject({
      id: returnId,
      kind: 'undelivered',
      state: 'open',
      parcelId: null,
      units: { [itemId]: 2 },
    });
    expect(codeOf(again)).toEqual([409, C.IN_PROGRESS]);
  });

  describe('cancelling one opened by mistake (R2)', () => {
    it('frees its units once, and tells consumers that it held them and no longer does, never that it was processed', async () => {
      // Arrange
      const { codOrderId } = await kit.delivered(2);
      const itemId = await kit.lineOf(codOrderId);
      const returnId = await kit.opened(codOrderId, { itemId, quantity: 2 });

      // Act
      const answer = await kit.cancel(returnId);
      const again = await kit.cancel(returnId);

      // Assert
      expect([answer.status, answer.body]).toEqual([200, { id: returnId }]);
      expect(codeOf(again)).toEqual([409, C.NOT_CANCELLABLE]);
      expect(await kit.leftOf(codOrderId)).toEqual({ status: 'ok', left: [2] });
      const history = await kit.historyOf(codOrderId);
      expect(history.map(({ payload }) => payload['returnState'])).toEqual(['open', 'void']);
      const eventsSql = `SELECT topic, payload FROM outbox_event WHERE "aggregateId" = $1 AND topic LIKE 'return%'`;
      const events = await kit.api().sql(eventsSql, [codOrderId]);
      const told = { topic: 'return.standing_changed', payload: { returnId, codOrderId, storeId: a().stores[0].id } };
      expect(events).toEqual([told, told]);
      await kit.opened(codOrderId, { itemId, quantity: 2 });
    });

    it('refuses a processed one, one a parcel opened and one planned for an exchange', async () => {
      // Arrange
      const processed = await kit.delivered();
      const processedId = await kit.opened(processed.codOrderId, {
        itemId: await kit.lineOf(processed.codOrderId),
        quantity: 1,
      });
      await kit.process(processedId);
      const back = await kit.delivered();
      await kit.set(back.codOrderId, `status = 'Returned', "deliveredAt" = NULL`);
      const backId = await kit.opened(back.codOrderId, { itemId: await kit.lineOf(back.codOrderId), quantity: 1 });
      const original = await kit.delivered();
      await kit.exchanged(original, [{ itemId: await kit.lineOf(original.codOrderId), quantity: 1 }]);
      const plannedId = (await kit.returnsOf(original.codOrderId))[0]?.id ?? '';
      await kit.api().asOwner(a());

      // Act
      const answers = [];
      for (const id of [processedId, backId, plannedId]) answers.push(codeOf(await kit.cancel(id)));

      // Assert
      expect(answers).toEqual(Array(3).fill([409, C.NOT_CANCELLABLE]));
      expect((await kit.returnsOf(back.codOrderId))[0]).toMatchObject({ state: 'open' });
      expect((await kit.returnsOf(original.codOrderId))[0]).toMatchObject({ state: 'planned' });
    });
  });

  describe('who may', () => {
    it("finds nothing of business A's for business B, on any route, and changes nothing", async () => {
      // Arrange
      const { codOrderId } = await kit.delivered(2);
      const one = { itemId: await kit.lineOf(codOrderId), quantity: 1 };
      const returnId = await kit.opened(codOrderId, one);
      const before = await kit.returnsOf(codOrderId);
      await kit.api().asOwner(suite.fixtures.b);

      // Act
      const answers = [await kit.returnable(codOrderId), await kit.open(codOrderId, [one]), await kit.cancel(returnId)];

      // Assert
      expect(answers.map(codeOf)).toEqual(Array(3).fill([404, C.NOT_FOUND]));
      expect(await kit.returnsOf(codOrderId)).toEqual(before);
    });

    it('finds nothing in a store the member does not hold', async () => {
      // Arrange
      const { codOrderId } = await kit.delivered(2);
      const one = { itemId: await kit.lineOf(codOrderId), quantity: 1 };
      const returnId = await kit.opened(codOrderId, one);
      await kit.api().asMember(a(), ['orders.view', 'orders.view-all', RETURNS], [a().stores[1]]);

      // Act
      const answers = [await kit.returnable(codOrderId), await kit.open(codOrderId, [one]), await kit.cancel(returnId)];

      // Assert
      expect(answers.map(codeOf)).toEqual(Array(3).fill([404, C.NOT_FOUND]));
    });

    it('lets a member without orders.view-all act on their own orders only', async () => {
      // Arrange
      const { codOrderId } = await kit.delivered(1);
      const one = { itemId: await kit.lineOf(codOrderId), quantity: 1 };
      const member = await kit.api().member(a(), ['orders.view', RETURNS]);
      await kit.api().team.signIn(member, a().stores[0]);

      // Act
      const theirs = [await kit.returnable(codOrderId), await kit.open(codOrderId, [one])];
      await kit.set(codOrderId, `"assigneeId" = ${String(member.administratorId)}`);
      const returnId = await kit.opened(codOrderId, one);
      await kit.set(codOrderId, `"assigneeId" = NULL`);
      const lost = await kit.cancel(returnId);
      await kit.set(codOrderId, `"assigneeId" = ${String(member.administratorId)}`);
      const own = await kit.cancel(returnId);

      // Assert
      expect([...theirs, lost].map(codeOf)).toEqual(Array(3).fill([404, C.NOT_FOUND]));
      expect(own.status).toBe(200);
    });

    it('refuses a member without orders.returns.create', async () => {
      // Arrange
      const { codOrderId } = await kit.delivered(2);
      const one = { itemId: await kit.lineOf(codOrderId), quantity: 1 };
      const returnId = await kit.opened(codOrderId, one);
      await kit
        .api()
        .asMember(a(), ['orders.view', 'orders.view-all', 'orders.returns.view', 'orders.returns.process']);

      // Act
      const answers = [await kit.returnable(codOrderId), await kit.open(codOrderId, [one]), await kit.cancel(returnId)];

      // Assert
      expect(answers.map(({ status }) => status)).toEqual([403, 403, 403]);
    });
  });
});

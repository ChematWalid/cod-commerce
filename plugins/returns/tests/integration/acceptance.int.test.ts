import {
  ACCEPTANCE_ERROR_CODES as A,
  type PermissionKey,
  RETURN_ERROR_CODES as C,
  RETURN_ROUTES as R,
  type ReturnRow,
} from '@cod/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { pathOf, TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { acceptanceKit } from './acceptance-kit';
import { consumerKit } from './consumer-kit';
import { codeOf, processKit } from './process-kit';
import { returnsKit, returnsSuite } from './returns-kit';

const suite = returnsSuite(901);
const dispatching = dispatchKit(suite);
const processing = processKit(dispatching);
const kit = {
  ...dispatching,
  ...returnsKit(suite, dispatching),
  ...consumerKit(suite, dispatching),
  ...acceptanceKit(dispatching),
};
const SEES_ALL: readonly PermissionKey[] = ['orders.view', 'orders.view-all'];
const RECORD: PermissionKey = 'orders.acceptance.record';
const CORRECT: PermissionKey = 'orders.acceptance.correct';

describe('recording what a buyer kept of a parcel', { timeout: TEST_TIMEOUT_MS }, () => {
  const a = () => suite.fixtures.a;
  beforeEach(() => kit.api().asOwner(a()));

  const twoOfThree = async (codOrderId: string) => ({ kept: await kit.keptOf(codOrderId, 2), cash: 4_000 });

  it('stores the kept units and the cash, and brings the refused one back in a return of its own', async () => {
    const { codOrderId, parcelId } = await kit.aDelivered(3);

    const { acceptanceId, refusedReturnId } = await kit.accepted(codOrderId, await twoOfThree(codOrderId));

    expect(await kit.storedOf(codOrderId)).toMatchObject({
      ...{ status: 'Delivered', acceptanceId, acceptedTotal: 4_000, returnedCash: null, cash: 4_000 },
    });
    expect((await kit.unitsOf(codOrderId)).map(({ acceptedQuantity }) => acceptedQuantity)).toEqual([2]);
    const [refused, ...others] = await kit.returnsOf(codOrderId);
    expect(refused).toMatchObject({ id: refusedReturnId, kind: 'refused', state: 'open', parcelId });
    expect(Object.values(refused?.units ?? {})).toEqual([1]);
    expect(others).toEqual([]);
    expect(await kit.eventsOf(codOrderId)).toMatchObject([{ codOrderId, acceptanceId, changeId: acceptanceId }]);
    expect(await kit.saidOf(codOrderId)).toEqual([
      { acceptanceAction: 'record', acceptanceId, refusedUnits: 1, cash: 4_000 },
    ]);
    expect(await processing.summariesOf(codOrderId)).toContain('Partly accepted order recorded');
  });

  it('shows the form before and after, and what the kept units come to', async () => {
    const { codOrderId } = await kit.aDelivered(3);
    const before = await kit.formOf(codOrderId);
    const { total, shipping } = before;
    const body = await twoOfThree(codOrderId);

    const quoted = await kit.quoteOf(codOrderId, body.kept);
    const { acceptanceId } = await kit.accepted(codOrderId, body);

    const expected = shipping + Math.floor(((total - shipping) * 2) / 3);
    expect(before).toMatchObject({ blocked: null, asks: 'kept-units', acceptanceId: null, cash: null });
    expect(before.units).toMatchObject([{ ordered: 3, kept: 3 }]);
    expect(quoted.body).toEqual({ expected, collect: expected, owed: 0 });
    expect(await kit.formOf(codOrderId)).toMatchObject({ acceptanceId, cash: 4_000, units: [{ ordered: 3, kept: 2 }] });
  });

  it('leaves the kept units, and only those, for the buyer to send back later', async () => {
    const { codOrderId } = await kit.aDelivered(3);
    await kit.accepted(codOrderId, await twoOfThree(codOrderId));
    const itemId = await kit.lineOf(codOrderId);

    const tooMany = await kit.open(codOrderId, [{ itemId, quantity: 3 }]);
    const returnId = await kit.opened(codOrderId, { itemId, quantity: 2 });

    expect(codeOf(tooMany)).toEqual([422, C.UNITS_EXCEEDED]);
    expect((await kit.returnsOf(codOrderId)).map(({ kind, state }) => [kind, state])).toEqual([
      ['refused', 'open'],
      ['after-delivery', 'open'],
    ]);
    expect(returnId).not.toBe('');
  });

  it('is processed once like any return, and cannot be cancelled by hand', async () => {
    const { codOrderId } = await kit.aDelivered(3);
    const { refusedReturnId } = await kit.accepted(codOrderId, await twoOfThree(codOrderId));
    const goods = await processing.goodsOf(codOrderId);
    const products = [{ ...goods, totalQuantity: 1, damageQuantity: 0 }];

    const cancelled = await kit.cancel(refusedReturnId ?? '');
    const first = await processing.processReturn(refusedReturnId ?? '', { products });
    const again = await processing.processReturn(refusedReturnId ?? '', { products });

    expect(codeOf(cancelled)).toEqual([409, C.NOT_CANCELLABLE]);
    expect([first.status, codeOf(again)]).toEqual([200, [409, C.ALREADY_PROCESSED]]);
    expect(await processing.processedEventsOf(codOrderId)).toMatchObject([
      { returnId: refusedReturnId, kind: 'refused', lines: [{ restockQty: 1 }] },
    ]);
  });

  it('marks goods that were handed back before the cash was typed, and waits for nothing more', async () => {
    const { codOrderId } = await kit.aDelivered(3);
    const returnId = await kit.opened(codOrderId, { itemId: await kit.lineOf(codOrderId), quantity: 1 });
    const whileOpen = await kit.send(codOrderId, { seen: null, ...(await twoOfThree(codOrderId)) });
    const goods = await processing.goodsOf(codOrderId);
    await processing.processReturn(returnId, { products: [{ ...goods, totalQuantity: 1, damageQuantity: 0 }] });

    const { refusedReturnId } = await kit.accepted(codOrderId, await twoOfThree(codOrderId));

    expect(codeOf(whileOpen)).toEqual([409, 'returns.acceptance-in-progress']);
    expect(refusedReturnId).toBeNull();
    expect(await kit.marksOf(codOrderId)).toEqual([['after-delivery', 1]]);
  });

  it.each([
    ['one arrived: it is the refused one, and a paid one is still awaited', 1, { countedAsRefused: 1, paidAwaited: 1 }],
    ['both arrived: nothing is awaited', 2, undefined],
  ])('says of a refused and a paid unit in one return, when %s (D6622)', async (_case, arrived, short) => {
    const { codOrderId } = await kit.aDelivered(3);
    const returnId = await kit.opened(codOrderId, { itemId: await kit.lineOf(codOrderId), quantity: 2 });
    const goods = await processing.goodsOf(codOrderId);
    await processing.processReturn(returnId, { products: [{ ...goods, totalQuantity: arrived, damageQuantity: 0 }] });

    await kit.accepted(codOrderId, await twoOfThree(codOrderId));

    const { body } = await kit.api().rest('GET', pathOf(R.one, returnId));
    const [line] = (body as unknown as ReturnRow).result ?? [];
    expect(line?.short).toEqual(short);
  });

  it.each([
    ['everything kept', [3], 4_000, A.EVERYTHING],
    ['nothing kept', [0], 0, A.NOTHING],
    ['more than was ordered', [4], 4_000, A.UNITS],
    ['more cash than the total', [2], 9_999_999, A.CASH],
    ['no cash', [2], undefined, A.CASH],
  ])('refuses %s and writes nothing', async (_case, quantities, cash, code) => {
    const { codOrderId } = await kit.aDelivered(3);
    const kept = await kit.keptOf(codOrderId, ...quantities);
    const before = await kit.acceptanceWrites(codOrderId);

    const answer = await kit.send(codOrderId, { seen: null, kept, ...(cash === undefined ? {} : { cash }) });

    expect(codeOf(answer)).toEqual([422, code]);
    expect(await kit.acceptanceWrites(codOrderId)).toEqual(before);
  });

  it('refuses an order that was never delivered, or whose parcel may still arrive', async () => {
    const fresh = await kit.confirmed(undefined, 3);
    const body = { seen: null, ...(await twoOfThree(fresh.codOrderId)) };
    const notDelivered = await kit.send(fresh.codOrderId, body);
    await kit.dispatched(fresh);
    await kit.set(fresh.codOrderId, `status = 'Delivered'`);

    const travelling = await kit.send(fresh.codOrderId, body);

    expect(codeOf(notDelivered)).toEqual([409, 'returns.acceptance-not-delivered']);
    expect(codeOf(travelling)).toEqual([409, 'returns.acceptance-parcel-travelling']);
    expect((await kit.formOf(fresh.codOrderId)).blocked).toBe('parcel-travelling');
  });

  it('answers the same request again without writing, for who may only record, and in a collection too', async () => {
    const order = await kit.aDelivered(3);
    const { codOrderId } = order;
    await kit.api().asMember(a(), [...SEES_ALL, RECORD]);
    const body = { seen: null, ...(await twoOfThree(codOrderId)) };
    const first = await kit.send(codOrderId, body);
    await kit.inCollection(order);
    const written = await kit.acceptanceWrites(codOrderId);

    const again = await kit.send(codOrderId, body);

    expect([first.status, again.status]).toEqual([200, 200]);
    expect(again.body).toEqual(first.body);
    expect(await kit.acceptanceWrites(codOrderId)).toEqual(written);
  });

  it('records two requests at once a single time, and refuses the second when it says otherwise', async () => {
    const same = await kit.aDelivered(3);
    const other = await kit.aDelivered(3);
    const body = { seen: null, ...(await twoOfThree(same.codOrderId)) };
    const otherwise = { seen: null, kept: await kit.keptOf(other.codOrderId, 1), cash: 3_000 };
    const nothing = () => Promise.resolve();

    const twice = await kit.whileHeld(
      same.codOrderId,
      () => [kit.send(same.codOrderId, body), kit.send(same.codOrderId, body)],
      nothing,
    );
    const against = await kit.whileHeld(
      other.codOrderId,
      () => [
        kit.send(other.codOrderId, { ...otherwise, kept: otherwise.kept }),
        kit.send(other.codOrderId, { ...otherwise, cash: 2_000 }),
      ],
      nothing,
    );

    expect(twice.map(({ status }) => status)).toEqual([200, 200]);
    expect(await kit.eventsOf(same.codOrderId)).toHaveLength(1);
    expect(await kit.returnsOf(same.codOrderId)).toHaveLength(1);
    expect(against.map(({ status }) => status).sort()).toEqual([200, 409]);
    expect(against.find(({ status }) => status === 409)?.body['code']).toBe(A.CHANGED);
    expect(await kit.eventsOf(other.codOrderId)).toHaveLength(1);
  });

  it('is refused when a collection took the order while the form was open', async () => {
    const order = await kit.aDelivered(3);
    const { codOrderId } = order;
    const body = { seen: null, ...(await twoOfThree(codOrderId)) };

    const [answer] = await kit.whileHeld(
      codOrderId,
      () => [kit.send(codOrderId, body)],
      (sql) => sql(`UPDATE cod_order SET "payoutState" = 'withdrawn' WHERE id = $1`, [codOrderId]),
    );

    expect(answer === undefined ? undefined : codeOf(answer)).toEqual([409, 'returns.acceptance-collected']);
    expect(await kit.storedOf(codOrderId)).toMatchObject({ acceptanceId: null, acceptedTotal: null });
    expect(await kit.returnsOf(codOrderId)).toEqual([]);
  });

  it('tells only who may see payouts that a collection holds the order (D6606)', async () => {
    const order = await kit.aDelivered(3);
    const { codOrderId } = order;
    const body = { seen: null, ...(await twoOfThree(codOrderId)) };
    await kit.inCollection(order);

    const owner = [await kit.formAnswer(codOrderId), await kit.send(codOrderId, body)];
    await kit.api().asMember(a(), [...SEES_ALL, RECORD]);
    const others = [await kit.formAnswer(codOrderId), await kit.send(codOrderId, body)];

    expect(owner[0]?.body['blocked']).toBe('collected');
    expect(owner[1]?.body['code']).toBe('returns.acceptance-collected');
    expect(others[0]?.body['blocked']).toBe('not-now');
    expect(others[1]?.body['code']).toBe('returns.acceptance-not-now');
    for (const { text } of others) expect(text).not.toMatch(/collect|payout|withdrawn|paid|finance/i);
  });

  it('is for who holds the key on the order’s own store, and hides everybody else’s orders', async () => {
    const { codOrderId } = await kit.aDelivered(3);
    const body = { seen: null, ...(await twoOfThree(codOrderId)) };
    const attempts = async () => [
      (await kit.formAnswer(codOrderId)).status,
      (await kit.quoteOf(codOrderId, body.kept)).status,
      (await kit.send(codOrderId, body)).status,
      (await kit.undo(codOrderId, { seen: codOrderId, reason: 'wrong' })).status,
    ];
    const as = async (keys: readonly PermissionKey[], store = a().stores[0]) => {
      await kit.api().asMember(a(), keys, [store]);
      return attempts();
    };

    expect(await as(SEES_ALL)).toEqual([403, 403, 403, 403]);
    expect(await as([...SEES_ALL, RECORD], a().stores[1])).toEqual([404, 404, 404, 403]);
    expect(await as(['orders.view', RECORD])).toEqual([404, 404, 404, 403]);
    expect(await as([...SEES_ALL, CORRECT])).toEqual([200, 200, 403, 200]);
    await kit.api().asOwner(suite.fixtures.b);
    expect(await attempts()).toEqual([404, 404, 404, 404]);
    expect(await kit.storedOf(codOrderId)).toMatchObject({ acceptanceId: null });
  });

  it('is held to its rules by the database', async () => {
    const { codOrderId } = await kit.aDelivered(3);
    const road = await kit.confirmed(undefined, 1);
    const refusal = (id: string, columns: string) =>
      kit.set(id, columns).then(
        () => null,
        (error: unknown) =>
          (error as { constraint?: string; driverError?: { constraint?: string } }).driverError?.constraint,
      );

    expect(await refusal(codOrderId, '"acceptedTotal" = 1')).toBe('CHK_cod_order_acceptance');
    expect(await refusal(codOrderId, '"acceptanceId" = 1')).toBe('CHK_cod_order_acceptance');
    expect(await refusal(codOrderId, '"acceptanceId" = 1, "returnedCash" = 1')).toBe('CHK_cod_order_cash_came_back');
    expect(await refusal(road.codOrderId, '"acceptanceId" = 1, "acceptedTotal" = 1')).toBe(
      'CHK_cod_order_accepted_delivered',
    );
  });
});

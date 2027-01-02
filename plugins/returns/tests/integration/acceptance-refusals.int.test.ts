import { ACCEPTANCE_ERROR_CODES as A, ORDER_COMMENT_LIMIT_CODE, type PermissionKey } from '@cod/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { acceptanceKit } from './acceptance-kit';
import { consumerKit } from './consumer-kit';
import { codeOf, processKit } from './process-kit';
import { returnsKit, returnsSuite } from './returns-kit';

const suite = returnsSuite(916);
const dispatching = dispatchKit(suite);
const processing = processKit(dispatching);
const kit = {
  ...dispatching,
  ...returnsKit(suite, dispatching),
  ...consumerKit(suite, dispatching),
  ...acceptanceKit(dispatching),
};
const COMMENTS_MAX = 200;
const SEES_ALL: readonly PermissionKey[] = ['orders.view', 'orders.view-all'];
const RECORD: PermissionKey = 'orders.acceptance.record';
const CORRECT: PermissionKey = 'orders.acceptance.correct';

describe('who and what may stop the record of what a buyer kept', { timeout: TEST_TIMEOUT_MS }, () => {
  const a = () => suite.fixtures.a;
  beforeEach(() => kit.api().asOwner(a()));

  const twoOfThree = async (codOrderId: string) => ({ kept: await kit.keptOf(codOrderId, 2), cash: 4_000 });

  const everythingOf = async (codOrderId: string) => ({
    ...{ seen: null, kept: await kit.keptOf(codOrderId), cash: (await kit.formOf(codOrderId)).total },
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

  it('takes a first "everything was kept and paid" on a collected order, and nothing else (issue 878)', async () => {
    const order = await kit.aDelivered(3);
    const { codOrderId } = order;
    const before = await kit.storedOf(codOrderId);
    const everything = await everythingOf(codOrderId);
    await kit.inCollection(order);

    const form = await kit.formOf(codOrderId);
    const part = await kit.send(codOrderId, { seen: null, ...(await twoOfThree(codOrderId)) });
    await kit.api().asMember(a(), [...SEES_ALL, RECORD]);
    const hidden = await kit.formAnswer(codOrderId);
    const { version } = await kit.accepted(codOrderId, everything);
    await kit.api().asOwner(a());
    const again = await kit.send(codOrderId, everything);
    const corrected = await kit.send(codOrderId, {
      ...{ seen: version, ...(await twoOfThree(codOrderId)), reason: 'Counted again' },
    });
    const undone = await kit.undo(codOrderId, { seen: version, reason: 'Wrong order' });

    expect(form).toMatchObject({ blocked: 'collected', onlyEverything: true });
    expect(hidden.body).toMatchObject({ blocked: 'not-now', onlyEverything: true });
    expect(hidden.text).not.toMatch(/collect|payout|withdrawn|paid|finance/i);
    expect([part, corrected, undone].map(codeOf)).toEqual(Array(3).fill([409, 'returns.acceptance-collected']));
    expect([again.status, again.body['version']]).toEqual([200, version]);
    expect(await kit.storedOf(codOrderId)).toMatchObject({
      ...{ cash: before?.cash, acceptedTotal: null, returnedCash: null, acceptanceVersion: version },
    });
    expect(await kit.formOf(codOrderId)).toMatchObject({ blocked: 'collected', onlyEverything: false });
  });

  it('takes "everything" also when the collection came while the form was open, and only from its own business', async () => {
    const order = await kit.aDelivered(3);
    const { codOrderId } = order;
    const everything = await everythingOf(codOrderId);

    const [answer] = await kit.whileHeld(
      codOrderId,
      () => [kit.send(codOrderId, everything)],
      (sql) => sql(`UPDATE cod_order SET "payoutState" = 'withdrawn' WHERE id = $1`, [codOrderId]),
    );
    await kit.api().asOwner(suite.fixtures.b);
    const theirs = await kit.send(codOrderId, everything);

    expect([answer?.status, theirs.status]).toEqual([200, 404]);
  });

  it('stores why it was corrected or undone though the order is at its comment limit (issue 840)', async () => {
    const { codOrderId } = await kit.aDelivered(3);
    const body = await twoOfThree(codOrderId);
    await processing.fillComments(codOrderId, COMMENTS_MAX);
    const optional = await kit.send(codOrderId, { ...body, seen: null, reason: 'Said by phone' });
    const { version: seen } = await kit.accepted(codOrderId, body);

    const { version } = await kit.accepted(codOrderId, { ...body, cash: 3_500, seen, reason: 'Counted again' });
    const undone = await kit.undo(codOrderId, { seen: version, reason: 'Wrong order' });

    expect(codeOf(optional)).toEqual([422, ORDER_COMMENT_LIMIT_CODE]);
    expect(undone.status, undone.text).toBe(200);
    const written = (await processing.commentsOf(codOrderId)).map(({ body: text }) => text);
    expect(written.slice(COMMENTS_MAX)).toEqual(['Counted again', 'Wrong order']);
  });

  it('never records an undone acceptance again when the first request arrives late', async () => {
    const { codOrderId } = await kit.aDelivered(3);
    const first = { seen: null, kept: await kit.keptOf(codOrderId, 2), cash: 3_000 };
    const { version } = await kit.accepted(codOrderId, first);
    await kit.undo(codOrderId, { seen: version, reason: 'Wrong order' });
    const undone = await kit.acceptanceWrites(codOrderId);

    const afterUndo = await kit.send(codOrderId, first);
    const unchanged = await kit.acceptanceWrites(codOrderId);
    const { version: seen } = await kit.formOf(codOrderId);
    await kit.accepted(codOrderId, { seen, kept: await kit.keptOf(codOrderId, 1), cash: 2_000 });
    const recorded = await kit.acceptanceWrites(codOrderId);
    const afterRecord = await kit.send(codOrderId, first);

    expect([codeOf(afterUndo), codeOf(afterRecord)]).toEqual([
      [409, A.CHANGED],
      [409, A.CHANGED],
    ]);
    expect(unchanged).toEqual(undone);
    expect(await kit.acceptanceWrites(codOrderId)).toEqual(recorded);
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

    const versionless = '"acceptanceId" = 1, "acceptedTotal" = 1';
    const STANDS = '"acceptanceId" = 1, "acceptanceVersion" = 1';
    expect(await refusal(codOrderId, versionless)).toBe('CHK_cod_order_acceptance_version');
    expect(await refusal(codOrderId, `${versionless}, "acceptanceVersion" = 2`)).toBe(
      'CHK_cod_order_acceptance_version',
    );
    expect(await refusal(codOrderId, '"acceptedTotal" = 1')).toBe('CHK_cod_order_acceptance');
    expect(await refusal(codOrderId, '"acceptanceId" = 1')).toBe('CHK_cod_order_acceptance');
    expect(await refusal(codOrderId, `${STANDS}, "returnedCash" = 1`)).toBe('CHK_cod_order_cash_came_back');
    expect(await refusal(road.codOrderId, `${STANDS}, "acceptedTotal" = 1`)).toBe('CHK_cod_order_accepted_delivered');
  });
});

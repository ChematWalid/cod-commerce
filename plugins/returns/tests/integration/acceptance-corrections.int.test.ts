import { ACCEPTANCE_ERROR_CODES as A, type PermissionKey, RETURN_ERROR_CODES as C } from '@cod/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { type ConfirmedOrder, dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { acceptanceKit } from './acceptance-kit';
import { consumerKit } from './consumer-kit';
import { codeOf, processKit } from './process-kit';
import { returnsKit, returnsSuite } from './returns-kit';

const suite = returnsSuite(902);
const dispatching = dispatchKit(suite);
const processing = processKit(dispatching);
const kit = {
  ...dispatching,
  ...returnsKit(suite, dispatching),
  ...consumerKit(suite, dispatching),
  ...acceptanceKit(dispatching),
};
const KEYS: readonly PermissionKey[] = ['orders.view', 'orders.view-all', 'orders.acceptance.correct'];

const reversedEventsOf = ({ codOrderId }: ConfirmedOrder) =>
  kit
    .api()
    .sql(`SELECT payload FROM outbox_event WHERE topic = 'return.reversed' AND "aggregateId" = $1`, [codOrderId]);

const accepted = async (kept: number, ordered = 3) => {
  const order = await kit.aDelivered(ordered);
  await kit.api().asOwner(suite.fixtures.a);
  const { codOrderId } = order;
  const standing = await kit.accepted(codOrderId, { kept: await kit.keptOf(codOrderId, kept), cash: 3_000 });
  return { ...order, ...standing };
};

describe('correcting what a buyer kept', { timeout: TEST_TIMEOUT_MS }, () => {
  beforeEach(() => kit.api().asOwner(suite.fixtures.a));

  it('changes the cash alone and leaves the goods as they were', async () => {
    const order = await accepted(2);
    const { codOrderId, acceptanceId: seen } = order;
    const kept = await kit.keptOf(codOrderId, 2);
    const [before] = await kit.returnsOf(codOrderId);

    const answer = await kit.accepted(codOrderId, { kept, cash: 3_500, seen, reason: 'The courier gave more' });

    expect(answer.acceptanceId).not.toBe(seen);
    expect(await kit.returnsOf(codOrderId)).toEqual([before]);
    expect(await kit.storedOf(codOrderId)).toMatchObject({ acceptedTotal: 3_500, cash: 3_500 });
    expect((await processing.commentsOf(codOrderId)).map(({ body }) => body)).toEqual(['The courier gave more']);
    expect(await kit.saidOf(codOrderId)).toMatchObject([
      { acceptanceAction: 'record' },
      { acceptanceAction: 'correct' },
    ]);
  });

  it('waits for one more unit in a new return, so nobody processes what they read before (D6610)', async () => {
    const open = await accepted(2);
    const back = await accepted(2);
    await processing.cameBack(back.refusedReturnId, 1, back.codOrderId);

    for (const { codOrderId, acceptanceId: seen } of [open, back]) {
      await kit.accepted(codOrderId, { kept: await kit.keptOf(codOrderId, 1), cash: 2_000, seen, reason: 'One kept' });
    }

    const goods = await processing.goodsOf(open.codOrderId);
    const stale = await processing.processReturn(open.refusedReturnId ?? '', {
      products: [{ ...goods, totalQuantity: 1, damageQuantity: 0 }],
    });

    expect(codeOf(stale)).toEqual([409, C.NOT_RETURNED]);
    expect(await kit.statesOf(open)).toEqual([
      ['refused', 'void', 1],
      ['refused', 'open', 2],
    ]);
    expect(await kit.statesOf(back)).toEqual([
      ['refused', 'processed', 1],
      ['refused', 'open', 1],
    ]);
  });

  it('names the processed goods a change contradicts, and undoes them only when it is told to', async () => {
    const order = await accepted(1);
    const { codOrderId, acceptanceId: seen, refusedReturnId } = order;
    await processing.cameBack(refusedReturnId, 2, codOrderId);
    const body = { kept: await kit.keptOf(codOrderId, 2), cash: 4_000, seen, reason: 'Two were kept' };
    const before = await kit.acceptanceWrites(codOrderId);

    const asked = await kit.send(codOrderId, body);
    const unchanged = await kit.acceptanceWrites(codOrderId);
    const told = await kit.send(codOrderId, { ...body, reverseReturnIds: [refusedReturnId] });

    expect(codeOf(asked)).toEqual([409, A.CONTRADICTED]);
    expect(asked.body).toMatchObject({ mayReverse: true, returns: [{ id: refusedReturnId, restock: 2 }] });
    expect(unchanged).toEqual(before);
    expect(told.status, told.text).toBe(200);
    expect(await kit.statesOf(order)).toEqual([
      ['refused', 'reversed', 2],
      ['refused', 'open', 1],
    ]);
    expect(await reversedEventsOf(order)).toMatchObject([{ payload: { returnId: refusedReturnId, endId: null } }]);
  });

  it('undoes processed goods only for who may', async () => {
    const { codOrderId, acceptanceId: seen, refusedReturnId } = await accepted(1);
    await processing.cameBack(refusedReturnId, 2, codOrderId);
    const body = { kept: await kit.keptOf(codOrderId, 2), cash: 4_000, seen, reason: 'Two were kept' };
    await kit.api().asMember(suite.fixtures.a, KEYS);
    const before = await kit.acceptanceWrites(codOrderId);

    const asked = await kit.send(codOrderId, body);
    const told = await kit.send(codOrderId, { ...body, reverseReturnIds: [refusedReturnId] });

    expect(asked.body['mayReverse']).toBe(false);
    expect(codeOf(told)).toEqual([403, A.FORBIDDEN]);
    expect(await kit.acceptanceWrites(codOrderId)).toEqual(before);
  });

  it('forgets everything when the buyer took it all, and frees the units', async () => {
    const order = await accepted(2);
    const { codOrderId, acceptanceId: seen } = order;

    const undone = await kit.undo(codOrderId, { seen, reason: 'Wrong order' });
    const again = await kit.undo(codOrderId, { seen, reason: 'Wrong order' });

    const { version } = await kit.formOf(codOrderId);
    expect(version).not.toBe(seen);
    expect([undone.body, again.body]).toEqual([
      { acceptanceId: null, version, refusedReturnId: null },
      { acceptanceId: null, version, refusedReturnId: null },
    ]);
    expect(await kit.storedOf(codOrderId)).toMatchObject({ acceptanceId: null, acceptedTotal: null });
    expect((await kit.unitsOf(codOrderId)).map(({ acceptedQuantity }) => acceptedQuantity)).toEqual([null]);
    expect(await kit.statesOf(order)).toEqual([['refused', 'void', 1]]);
    expect(await kit.leftOf(codOrderId)).toEqual({ status: 'ok', left: [3] });
    expect(await kit.eventsOf(codOrderId)).toMatchObject([{ acceptanceId: seen }, { acceptanceId: null }]);
  });

  it('needs a reason, the key to correct, and what stands now', async () => {
    const { codOrderId, acceptanceId: seen } = await accepted(2);
    const kept = await kit.keptOf(codOrderId, 1);
    const noReason = await kit.send(codOrderId, { kept, cash: 2_000, seen });
    const unseen = await kit.send(codOrderId, { kept, cash: 2_000, seen: null });
    const keys: PermissionKey[] = ['orders.view', 'orders.view-all', 'orders.acceptance.record'];
    await kit.api().asMember(suite.fixtures.a, keys);

    const recorder = await kit.send(codOrderId, { kept, cash: 2_000, seen, reason: 'One kept' });
    const recorderUnseen = await kit.send(codOrderId, { kept, cash: 2_000, seen: null });

    expect(codeOf(noReason)).toEqual([422, A.REASON]);
    expect(codeOf(unseen)).toEqual([409, A.CHANGED]);
    expect(codeOf(recorder)).toEqual([403, A.FORBIDDEN]);
    expect(codeOf(recorderUnseen)).toEqual([409, A.CHANGED]);
    expect(await kit.storedOf(codOrderId)).toMatchObject({ acceptanceId: seen, acceptedTotal: 3_000 });
  });

  it('is refused in a collection and possible again once that is undone', async () => {
    const order = await accepted(2);
    const { codOrderId, acceptanceId: seen } = order;
    const body = { seen, reason: 'Wrong order' };
    await kit.inCollection(order);

    const during = await kit.undo(codOrderId, body);
    await kit.collectionUndone(order);
    const after = await kit.undo(codOrderId, body);

    expect(codeOf(during)).toEqual([409, 'returns.acceptance-collected']);
    expect(after.status).toBe(200);
  });
});

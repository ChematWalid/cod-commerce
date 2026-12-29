import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import {
  type ArrivedFirst,
  type PermissionKey,
  RETURN_ERROR_CODES as C,
  RETURN_ROUTES as R,
  type ReturnRow,
} from '@cod/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { pathOf, TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { acceptanceKit } from './acceptance-kit';
import { codeOf, processKit } from './process-kit';
import { returnsKit, returnsSuite } from './returns-kit';

const suite = returnsSuite(917);
const dispatching = dispatchKit(suite);
const kit = {
  ...dispatching,
  ...returnsKit(suite, dispatching),
  ...processKit(dispatching),
  ...acceptanceKit(dispatching),
};
const SEES: readonly PermissionKey[] = ['orders.view', 'orders.view-all', 'orders.returns.view'];
const PROCESS: PermissionKey = 'orders.returns.process';

describe('saying that the unit that arrived is the paid one (issue 838)', { timeout: TEST_TIMEOUT_MS }, () => {
  const a = () => suite.fixtures.a;
  beforeEach(() => kit.api().asOwner(a()));

  /** One refused and one paid unit awaited in one return, `arrived` of them back. */
  const oneOfEach = async (arrived = 1) => {
    const { codOrderId } = await kit.aDelivered(3);
    await kit.api().asOwner(a());
    const returnId = await kit.opened(codOrderId, { itemId: await kit.lineOf(codOrderId), quantity: 2 });
    const goods = await kit.goodsOf(codOrderId);
    const products = [{ ...goods, totalQuantity: arrived, damageQuantity: 0 }];
    expect((await kit.processReturn(returnId, { products })).status).toBe(200);
    const kept = await kit.keptOf(codOrderId, 2);
    const { version, acceptanceId } = await kit.accepted(codOrderId, { kept, cash: 4_000 });
    return { codOrderId, returnId, variantId: goods.variantId, version, acceptanceId };
  };
  const choose = (returnId: string, variantId: string, first: ArrivedFirst) =>
    kit.api().rest('PUT', pathOf(R.arrivedFirst, returnId), { variantId, first });
  const signedOut = async (returnId: string, variantId: string): Promise<number> => {
    const { port } = (suite.app.getHttpServer() as Server).address() as AddressInfo;
    const answer = await fetch(`http://localhost:${String(port)}${pathOf(R.arrivedFirst, returnId)}`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ variantId, first: 'paid' }),
    });
    return answer.status;
  };
  const lineOf = async (returnId: string) => {
    const { body } = await kit.api().rest('GET', pathOf(R.one, returnId));
    return (body as unknown as ReturnRow).result?.[0];
  };
  const writes = async (codOrderId: string) => ({
    acceptance: await kit.acceptanceWrites(codOrderId),
    processing: await kit.writtenFor(codOrderId),
  });

  it('counts it as the paid one, says who said so, and takes it back', async () => {
    const { codOrderId, returnId, variantId, acceptanceId } = await oneOfEach();
    const before = await lineOf(returnId);

    const paid = await choose(returnId, variantId, 'paid');
    const chosen = await lineOf(returnId);
    const refused = await choose(returnId, variantId, 'refused');

    expect(before).toMatchObject({ short: { countedAsRefused: 1, paidAwaited: 1 } });
    expect(before).not.toHaveProperty('isPaidFirst');
    expect([paid.status, paid.body]).toEqual([200, { id: returnId, variantId, first: 'paid' }]);
    expect(chosen).toMatchObject({ isPaidFirst: true });
    expect(chosen).not.toHaveProperty('short');
    expect(refused.status).toBe(200);
    expect(await lineOf(returnId)).toEqual(before);
    expect((await kit.historyOf(codOrderId)).slice(-2)).toMatchObject([
      {
        actorKind: 'staff',
        actorId: expect.any(Number) as number,
        payload: { returnId, variantId, returnState: 'paid-first' },
      },
      {
        actorKind: 'staff',
        actorId: expect.any(Number) as number,
        payload: { returnId, variantId, returnState: 'refused-first' },
      },
    ]);
    expect((await kit.summariesOf(codOrderId)).slice(-2)).toEqual([
      'Arrived unit counted as the paid one',
      'Arrived unit counted as the refused one',
    ]);
    const events = await kit.eventsOf(codOrderId);
    expect(events).toMatchObject([{ acceptanceId }, { acceptanceId }, { acceptanceId }]);
    expect(new Set(events.map(({ changeId }) => changeId)).size).toBe(3);
  });

  it('writes nothing for the choice that stands, also when two ask at once', async () => {
    const { codOrderId, returnId, variantId } = await oneOfEach();
    const first = await writes(codOrderId);
    const same = await choose(returnId, variantId, 'refused');
    const unchanged = await writes(codOrderId);

    const twice = await kit.whileHeld(
      codOrderId,
      () => [choose(returnId, variantId, 'paid'), choose(returnId, variantId, 'paid')],
      () => Promise.resolve(),
    );

    expect([same.status, ...twice.map(({ status }) => status)]).toEqual([200, 200, 200]);
    expect(unchanged).toEqual(first);
    expect(await kit.eventsOf(codOrderId)).toHaveLength(2);
  });

  it('is refused when every unit arrived, for another product, and before the return is processed', async () => {
    const whole = await oneOfEach(2);
    const short = await oneOfEach();
    const { codOrderId } = await kit.aDelivered(1);
    await kit.api().asOwner(a());
    const open = await kit.opened(codOrderId, { itemId: await kit.lineOf(codOrderId), quantity: 1 });
    const before = await writes(whole.codOrderId);

    const answers = [
      await choose(whole.returnId, whole.variantId, 'paid'),
      await choose(short.returnId, '999999991', 'paid'),
      await choose(open, whole.variantId, 'paid'),
    ];
    const invalid = await kit.api().rest('PUT', pathOf(R.arrivedFirst, short.returnId), { variantId: '1', first: 'x' });

    expect(answers.map(codeOf)).toEqual(Array(3).fill([409, C.NOTHING_TO_CHOOSE]));
    expect(codeOf(invalid)).toEqual([422, C.INVALID_INPUT]);
    expect(await writes(whole.codOrderId)).toEqual(before);
  });

  it('is refused once the acceptance was taken back while the dialog was open', async () => {
    const { codOrderId, returnId, variantId, version } = await oneOfEach();
    await kit.undo(codOrderId, { seen: version, reason: 'Wrong order' });
    const before = await writes(codOrderId);

    const answer = await choose(returnId, variantId, 'paid');

    expect(codeOf(answer)).toEqual([409, C.NOTHING_TO_CHOOSE]);
    expect(await writes(codOrderId)).toEqual(before);
  });

  it('is for who may process returns on the order’s store, and hides everybody else’s', async () => {
    const { codOrderId, returnId, variantId } = await oneOfEach();
    const before = await writes(codOrderId);
    const attempt = async () => (await choose(returnId, variantId, 'paid')).status;
    const as = async (keys: readonly PermissionKey[], store = a().stores[0]) => {
      await kit.api().asMember(a(), keys, [store]);
      return attempt();
    };

    expect(await signedOut(returnId, variantId)).toBe(403);
    expect(await as(SEES)).toBe(403);
    expect(await as([...SEES, PROCESS], a().stores[1])).toBe(404);
    expect(await as(['orders.view', 'orders.returns.view', PROCESS])).toBe(404);
    await kit.api().asOwner(suite.fixtures.b);
    expect(await attempt()).toBe(404);
    expect(await writes(codOrderId)).toEqual(before);
    expect(await as([...SEES, PROCESS])).toBe(200);
  });
});

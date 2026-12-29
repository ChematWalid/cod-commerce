import { TransactionalConnection } from '@vendure/core';
import { afterAll, describe, expect, it } from 'vitest';
import { untilSessionsWaitOnALock } from '../../../order-intake/tests/integration/deadlock-kit';
import { OverdueDispatches } from '../../application/overdue-dispatches.service';
import { ParcelTakeoverService } from '../../application/parcel-takeover.service';
import { TEST_TIMEOUT_MS } from './carriers-kit';
import { dispatchKit, dispatchSuite, fakes } from './dispatch-kit';
import { holding } from './row-holder';

const PARCEL = 'SELECT 1 FROM parcel WHERE id = $1 FOR UPDATE';
const ANY_STATEMENT = '';

const suite = dispatchSuite(890);
const kit = dispatchKit(suite);
const runTask = () => suite.app.get(OverdueDispatches).endAll();

async function inTheCall() {
  const order = await kit.confirmed();
  const parcelId = await kit.parcel(order, await kit.account('finds'));
  await kit.expire(parcelId);
  let answer = (): void => undefined;
  const reached = new Promise<void>((resolve) => {
    fakes.finds.script.push(async (_input, make) => {
      resolve();
      await new Promise<void>((answered) => (answer = answered));
      return make();
    });
  });
  const running = kit.run(parcelId);
  await reached;
  return {
    ...{ order, parcelId, running },
    answer: () => {
      answer();
    },
  };
}

describe('the task that ends overdue parcels', { timeout: TEST_TIMEOUT_MS }, () => {
  afterAll(async () => {
    const [found] = await suite.app
      .get(TransactionalConnection)
      .rawConnection.query<{ deadlocks: string }[]>(
        'SELECT deadlocks::text FROM pg_stat_database WHERE datname = current_database()',
      );
    expect(found?.deadlocks).toBe('0');
  });

  it('leaves a parcel alone while an attempt holds it, however old it is', async () => {
    const { order, parcelId, running, answer } = await inTheCall();
    await kit.waited(parcelId, 180);

    await runTask();
    const { state: during } = await kit.rowOf(parcelId);
    answer();
    await running;

    expect(during).toBe('dispatching');
    expect(await kit.rowOf(parcelId)).toMatchObject({ state: 'dispatched' });
    expect(await kit.eventsOf(order)).toHaveLength(1);
  });

  it.each([
    ['the yes', 'dispatched'],
    ['the task', 'failed'],
  ] as const)(
    "against the carrier's yes after the lease ran out, %s first: one parcel, sent once",
    async (first, state) => {
      const { order, parcelId, running, answer } = await inTheCall();
      await kit.expire(parcelId);

      await holding(suite.app, PARCEL, parcelId, async (letGo) => {
        const ending: Promise<unknown>[] = [];
        const sides = [answer, () => ending.push(runTask())];
        for (const [index, side] of (first === 'the yes' ? sides : sides.reverse()).entries()) {
          side();
          await untilSessionsWaitOnALock(suite.app, ANY_STATEMENT, index + 1);
        }
        await letGo();
        await Promise.all([running, ...ending]);
      });
      const { state: settled } = await kit.rowOf(parcelId);
      await suite.app.get(ParcelTakeoverService).runDue();

      expect(settled).toBe(state);
      expect(await kit.rowOf(parcelId)).toMatchObject({ state: 'dispatched' });
      expect(await kit.orderRowOf(order)).toMatchObject({ status: 'Shipped' });
      expect(await kit.eventsOf(order)).toHaveLength(1);
    },
  );
});

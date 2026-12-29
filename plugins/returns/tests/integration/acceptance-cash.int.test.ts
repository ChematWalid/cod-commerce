import { ACCEPTANCE_ERROR_CODES as A } from '@cod/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { acceptanceKit } from './acceptance-kit';
import { consumerKit } from './consumer-kit';
import { codeOf } from './process-kit';
import { returnsKit, returnsSuite } from './returns-kit';

const suite = returnsSuite(913);
const dispatching = dispatchKit(suite);
const kit = {
  ...dispatching,
  ...returnsKit(suite, dispatching),
  ...consumerKit(suite, dispatching),
  ...acceptanceKit(dispatching),
};

describe('cash paid on a parcel that came back (D6621)', { timeout: TEST_TIMEOUT_MS }, () => {
  beforeEach(() => kit.api().asOwner(suite.fixtures.a));

  const cameBack = async () => {
    const order = await kit.confirmed(undefined, 2);
    await kit.hear(await kit.dispatched(order), 'returned');
    await kit.consume(order.codOrderId);
    await kit.api().asOwner(suite.fixtures.a);
    return order;
  };

  it('stands on the returned order, whose goods all come back as usual', async () => {
    const { codOrderId } = await cameBack();
    const form = await kit.formOf(codOrderId);

    const { acceptanceId, refusedReturnId } = await kit.accepted(codOrderId, { kept: [], cash: 500 });

    expect(form).toMatchObject({ blocked: null, asks: 'cash-only', units: [{ ordered: 2, kept: 0 }] });
    expect(refusedReturnId).toBeNull();
    expect(await kit.storedOf(codOrderId)).toMatchObject({
      ...{ status: 'Returned', acceptanceId, returnedCash: 500, acceptedTotal: null, cash: 500 },
    });
    expect((await kit.returnsOf(codOrderId)).map(({ kind, units }) => [kind, Object.values(units)])).toEqual([
      ['undelivered', [2]],
    ]);
    expect(await kit.eventsOf(codOrderId)).toHaveLength(1);
  });

  it('refuses nothing paid, too much, and units', async () => {
    const { codOrderId } = await cameBack();
    const send = (body: object) => kit.send(codOrderId, { seen: null, ...body });

    expect(codeOf(await send({ kept: [], cash: 0 }))).toEqual([422, A.CASH]);
    expect(codeOf(await send({ kept: [], cash: 9_999_999 }))).toEqual([422, A.CASH]);
    expect(codeOf(await send({ kept: await kit.keptOf(codOrderId, 1), cash: 500 }))).toEqual([422, A.UNITS]);
    expect(await kit.storedOf(codOrderId)).toMatchObject({ acceptanceId: null, returnedCash: null });
  });

  it('is changed and taken back like an acceptance', async () => {
    const { codOrderId } = await cameBack();
    const { acceptanceId } = await kit.accepted(codOrderId, { kept: [], cash: 500 });

    const second = await kit.accepted(codOrderId, { kept: [], cash: 400, seen: acceptanceId, reason: 'Counted again' });
    const undone = await kit.undo(codOrderId, { seen: second.acceptanceId, reason: 'Not paid' });

    const { version } = await kit.formOf(codOrderId);
    expect(undone.body).toEqual({ acceptanceId: null, version, refusedReturnId: null });
    expect(await kit.storedOf(codOrderId)).toMatchObject({ acceptanceId: null, returnedCash: null, cash: 0 });
    expect(await kit.eventsOf(codOrderId)).toHaveLength(3);
  });
});

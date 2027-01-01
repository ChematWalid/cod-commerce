import { ACCEPTANCE_ERROR_CODES as A, TRACKING_ROUTES, type TrackingDetail } from '@cod/shared';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { pathOf, TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit, fakes } from '../../../carriers/tests/integration/dispatch-kit';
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

const partiel = (parcelId: string) =>
  kit.hear(parcelId, 'in-transit', { status: null, rawStatus: 'Partiel', eventKey: 'partial' });
const returned = (parcelId: string) => kit.hear(parcelId, 'returned', { rawStatus: 'Retour remis' });
const heard = async (...words: readonly ((parcelId: string) => Promise<unknown>)[]) => {
  const order = await kit.confirmed(undefined, 2);
  const parcelId = await kit.dispatched(order);
  for (const say of words) await say(parcelId);
  await kit.consume(order.codOrderId);
  await kit.api().asOwner(suite.fixtures.a);
  return order.codOrderId;
};
const noteOf = async (codOrderId: string) => {
  const { status, body } = await kit.api().rest('GET', pathOf(TRACKING_ROUTES.parcel, codOrderId));
  expect(status).toBe(200);
  return (body as unknown as TrackingDetail).saysPartlyAccepted;
};

beforeAll(() => {
  Object.assign(fakes.finds, { readsAsPartlyAccepted: (word: string) => word === 'Partiel' });
});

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

  it('refuses no amount, too much, and units', async () => {
    const { codOrderId } = await cameBack();
    const send = (body: object) => kit.send(codOrderId, { seen: null, ...body });

    expect(codeOf(await send({ kept: [] }))).toEqual([422, A.CASH]);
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

describe(
  'a parcel the carrier called partly accepted, which came back whole (issue 848)',
  { timeout: TEST_TIMEOUT_MS },
  () => {
    beforeEach(() => kit.api().asOwner(suite.fixtures.a));

    const NOTHING_PAID = { kept: [], cash: 0 };

    it.each([
      ['"Partiel", then returned', [partiel, returned]],
      ['returned, then "Partiel"', [returned, partiel]],
    ])('loses the note once staff say that nothing was paid: %s', async (_case, words) => {
      const codOrderId = await heard(...words);
      const before = await noteOf(codOrderId);

      const { acceptanceId } = await kit.accepted(codOrderId, NOTHING_PAID);

      expect([before, await noteOf(codOrderId)]).toEqual([true, false]);
      expect(await kit.storedOf(codOrderId)).toMatchObject({
        ...{ status: 'Returned', acceptanceId, returnedCash: 0, acceptedTotal: null, cash: 0 },
      });
      expect((await kit.returnsOf(codOrderId)).map(({ kind, units }) => [kind, Object.values(units)])).toEqual([
        ['undelivered', [2]],
      ]);
      expect(await kit.saidOf(codOrderId)).toMatchObject([{ acceptanceAction: 'record', acceptanceId, cash: 0 }]);
    });

    it('writes the answer once when it is sent twice', async () => {
      const codOrderId = await heard(partiel, returned);
      const first = await kit.accepted(codOrderId, NOTHING_PAID);
      const written = await kit.acceptanceWrites(codOrderId);

      const second = await kit.accepted(codOrderId, NOTHING_PAID);

      expect(second).toEqual(first);
      expect(await kit.acceptanceWrites(codOrderId)).toEqual(written);
    });

    it('can be corrected to an amount, and back to nothing paid, with a reason', async () => {
      const codOrderId = await heard(partiel, returned);
      const { version } = await kit.accepted(codOrderId, NOTHING_PAID);

      const paid = await kit.accepted(codOrderId, { kept: [], cash: 500, seen: version, reason: 'Paid the delivery' });
      const unpaid = await kit.accepted(codOrderId, { ...NOTHING_PAID, seen: paid.version, reason: 'Not paid' });

      expect(await kit.storedOf(codOrderId)).toMatchObject({ acceptanceId: unpaid.acceptanceId, cash: 0 });
      expect(await noteOf(codOrderId)).toBe(false);
    });

    it('keeps the note when another business, or a member without the permission, answers', async () => {
      const codOrderId = await heard(partiel, returned);
      const answer = async () => (await kit.send(codOrderId, { seen: null, ...NOTHING_PAID })).status;

      await kit.api().asOwner(suite.fixtures.b);
      const other = await answer();
      await kit.api().asMember(suite.fixtures.a, ['orders.view', 'orders.view-all']);
      const without = await answer();
      await kit.api().asOwner(suite.fixtures.a);

      expect([other, without]).toEqual([404, 403]);
      expect(await noteOf(codOrderId)).toBe(true);
      expect(await kit.storedOf(codOrderId)).toMatchObject({ acceptanceId: null, returnedCash: null });
    });
  },
);

describe(
  'a parcel the carrier called partly accepted, whose buyer kept everything (issue 871)',
  { timeout: TEST_TIMEOUT_MS },
  () => {
    beforeEach(() => kit.api().asOwner(suite.fixtures.a));

    const delivered = async () => {
      const codOrderId = await heard(partiel);
      const { status, text } = await kit.api().rest('POST', pathOf(TRACKING_ROUTES.deliver, codOrderId));
      expect(status, text).toBe(201);
      return codOrderId;
    };
    const everythingOf = async (codOrderId: string) => ({
      ...{ kept: await kit.keptOf(codOrderId), cash: (await kit.formOf(codOrderId)).total },
    });

    it('loses the note and stays an ordinary delivered order, its whole cash collected and no return', async () => {
      const codOrderId = await delivered();
      const before = await noteOf(codOrderId);
      const everything = await everythingOf(codOrderId);

      const { acceptanceId, refusedReturnId } = await kit.accepted(codOrderId, everything);

      expect([before, await noteOf(codOrderId)]).toEqual([true, false]);
      expect(refusedReturnId).toBeNull();
      expect(await kit.storedOf(codOrderId)).toMatchObject({
        ...{ status: 'Delivered', acceptanceId, acceptedTotal: null, returnedCash: null, cash: everything.cash },
      });
      expect((await kit.unitsOf(codOrderId)).map(({ acceptedQuantity }) => acceptedQuantity)).toEqual([null]);
      expect(await kit.returnsOf(codOrderId)).toEqual([]);
      expect(await kit.saidOf(codOrderId)).toMatchObject([
        { acceptanceAction: 'record', acceptanceId, refusedUnits: 0 },
      ]);
    });

    it('writes the answer once when it is sent twice', async () => {
      const codOrderId = await delivered();
      const everything = await everythingOf(codOrderId);
      const first = await kit.accepted(codOrderId, everything);
      const written = await kit.acceptanceWrites(codOrderId);

      expect(await kit.accepted(codOrderId, everything)).toEqual(first);
      expect(await kit.acceptanceWrites(codOrderId)).toEqual(written);
    });

    it('can be corrected to a part, and back to everything, with a reason', async () => {
      const codOrderId = await delivered();
      const everything = await everythingOf(codOrderId);
      const { version } = await kit.accepted(codOrderId, everything);
      const part = { kept: await kit.keptOf(codOrderId, 1), cash: 1_000, seen: version };

      const unexplained = await kit.send(codOrderId, part);
      const partly = await kit.accepted(codOrderId, { ...part, reason: 'One was refused' });
      const awaited = await kit.returnsOf(codOrderId);
      await kit.accepted(codOrderId, { ...everything, seen: partly.version, reason: 'Kept after all' });

      expect(codeOf(unexplained)).toEqual([422, A.REASON]);
      expect(awaited).toMatchObject([{ kind: 'refused', state: 'open' }]);
      expect(await kit.returnsOf(codOrderId)).toMatchObject([{ kind: 'refused', state: 'void' }]);
      expect(await kit.storedOf(codOrderId)).toMatchObject({ acceptedTotal: null, cash: everything.cash });
    });

    it('keeps the note when another business, or a member without the permission, answers', async () => {
      const codOrderId = await delivered();
      const body = { seen: null, ...(await everythingOf(codOrderId)) };

      await kit.api().asOwner(suite.fixtures.b);
      const other = (await kit.send(codOrderId, body)).status;
      await kit.api().asMember(suite.fixtures.a, ['orders.view', 'orders.view-all']);
      const without = (await kit.send(codOrderId, body)).status;
      await kit.api().asOwner(suite.fixtures.a);

      expect([other, without]).toEqual([404, 403]);
      expect(await noteOf(codOrderId)).toBe(true);
    });

    it('is refused by the database on an order that was not delivered, or beside another answer', async () => {
      const [cameBack, kept] = [await heard(partiel, returned), await delivered()];
      const answered = '"acceptanceId" = 1, "acceptanceVersion" = 1, "keptEverything" = true';

      await expect(kit.set(cameBack, answered)).rejects.toThrow('CHK_cod_order_accepted_delivered');
      await expect(kit.set(kept, `${answered}, "acceptedTotal" = 0`)).rejects.toThrow(/"CHK_cod_order_acceptance"/);
    });
  },
);

import {
  ACCEPTANCE_ERROR_CODES as A,
  type AcceptanceForm,
  clearAcceptanceBodySchema,
  type PermissionKey,
  recordAcceptanceBodySchema,
} from '@cod/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { AcceptanceService } from '../../application/acceptance.service';
import type { AcceptanceAction, StandingAcceptance } from '../../domain/ports/acceptance.port';
import { anOrder, NOW, TX } from './corrected-returns-world';

const CTX = {};
const BODY = { kept: [{ itemId: '101', componentId: null, quantity: 1 }], cash: 500, seen: null };
const EVERY_KEY: readonly PermissionKey[] = ['orders.acceptance.record', 'orders.acceptance.correct'];

function acceptanceWorld() {
  const limits: Pick<AcceptanceForm, 'blocked' | 'onlyEverything'> = { blocked: null, onlyEverything: false };
  const state = { order: anOrder('5', { status: 'Delivered', deliveredAt: NOW }), keys: EVERY_KEY, limits };
  const written: AcceptanceAction[] = [];
  const noted: [string, string][] = [];
  const counted: [AcceptanceAction, string][] = [];
  let lastId = 70;
  const nextId = () => String((lastId += 1));
  const write = (_tx: unknown, _id: string, { units, ...standing }: StandingAcceptance) => {
    const items = state.order.items.map((item) => ({
      ...item,
      acceptedQuantity: units.find(({ itemId }) => itemId === item.itemId)?.acceptedQuantity ?? null,
    }));
    state.order = { ...state.order, ...standing, items };
    return Promise.resolve();
  };
  const caller = { scope: TX, storeIds: ['2'] };
  const member = { caller, seesPayout: true, may: (key: PermissionKey) => state.keys.includes(key) };
  const ports = {
    members: { run: (_ctx: unknown, work: (who: typeof member) => unknown) => Promise.resolve(work(member)) },
    orders: { actorOf: () => Promise.resolve(11) },
    accepted: { write },
    notes: {
      add: (_who: unknown, _id: string, body: string) => Promise.resolve(void noted.push(['comment', body])),
      addRequiredReason: (_who: unknown, _id: string, body: string) =>
        Promise.resolve(void noted.push(['required', body])),
    },
    journal: { accepted: () => Promise.resolve() },
    events: {
      accepted: (_tx: unknown, { action }: { action: AcceptanceAction }) => Promise.resolve(void written.push(action)),
    },
    signals: {
      accepting: (work: () => unknown) => work(),
      acceptanceEnded: (_ctx: unknown, _id: string, action: AcceptanceAction, { outcome }: { outcome: string }) =>
        void counted.push([action, outcome]),
    },
    nextId,
    now: () => NOW,
  };
  const flows = {
    standing: {
      locked: () => Promise.resolve({ order: state.order, returns: [] }),
      limitsOf: () => Promise.resolve(state.limits),
    },
    goods: { follow: () => Promise.resolve({ refusedReturnId: null, reversed: [] }) },
    reversal: {},
    settlement: { openWaiting: () => Promise.resolve() },
  };
  const service = new AcceptanceService<object>(ports as never, flows as never);
  const endCorrected = () => {
    const nothing = { acceptanceId: null, acceptedTotal: null, returnedCash: null };
    state.order = { ...state.order, ...nothing, acceptanceVersion: nextId() };
  };
  return { service, state, written, noted, counted, endCorrected };
}

describe('an acceptance asked for again (issue 841)', () => {
  let world: ReturnType<typeof acceptanceWorld>;
  beforeEach(() => {
    world = acceptanceWorld();
  });
  const record = (body: object = {}) =>
    world.service.record(CTX, '5', recordAcceptanceBodySchema.parse({ ...BODY, ...body }));
  const undo = (seen: string | null) =>
    world.service.undo(CTX, '5', clearAcceptanceBodySchema.parse({ seen, reason: 'Wrong order' }));
  const CHANGED = { code: A.CHANGED };

  it('answers the first request twice while its result stands, and writes once', async () => {
    const first = await record();
    const again = await record();

    expect(first).toEqual({ acceptanceId: '71', version: '71', refusedReturnId: null });
    expect(again).toEqual(first);
    expect(world.written).toEqual(['record']);
    expect(world.counted).toEqual([
      ['record', 'ok'],
      ['record', 'unchanged'],
    ]);
  });

  it('never records an undone acceptance again', async () => {
    const { version } = await record();
    const undone = await undo(version);

    await expect(record()).rejects.toMatchObject(CHANGED);

    expect(undone).toEqual({ acceptanceId: null, version: '72', refusedReturnId: null });
    expect(world.written).toEqual(['record', 'undo']);
  });

  it('is refused after an undo and a new record by somebody else', async () => {
    const { version } = await undo((await record()).version);
    const theirs = await record({ cash: 400, seen: version });

    await expect(record()).rejects.toMatchObject(CHANGED);
    await expect(undo('71')).rejects.toMatchObject(CHANGED);

    expect(world.state.order).toMatchObject({ acceptanceId: theirs.acceptanceId, acceptedTotal: 400 });
  });

  it('is refused when the end of the parcel was corrected since', async () => {
    const { version } = await record();
    world.endCorrected();

    await expect(record()).rejects.toMatchObject(CHANGED);
    await expect(record({ cash: 400, seen: version, reason: 'Counted again' })).rejects.toMatchObject(CHANGED);
    expect(world.written).toEqual(['record']);
  });

  it('writes the reason of a change as one the system requires, and that of a first record as a comment', async () => {
    const { version } = await record({ reason: 'Said by phone' });
    const corrected = await record({ cash: 400, seen: version, reason: 'Counted again' });
    await undo(corrected.version);

    expect(world.noted).toEqual([
      ['comment', 'Said by phone'],
      ['required', 'Counted again'],
      ['required', 'Wrong order'],
    ]);
  });

  it('answers an undo sent twice and writes once', async () => {
    const { version } = await record();
    const undone = await undo(version);

    expect(await undo(version)).toEqual(undone);
    expect(world.written).toEqual(['record', 'undo']);
  });

  it('is a new record after an undo, for who may only record and without a reason', async () => {
    const { version } = await undo((await record()).version);
    world.state.keys = ['orders.acceptance.record'];

    await record({ cash: 400, seen: version });

    expect(world.written).toEqual(['record', 'undo', 'record']);
    expect(world.counted.at(-1)).toEqual(['record', 'ok']);
  });

  it('is a correction while one stands, with its key and a reason', async () => {
    const { version } = await record();

    await expect(record({ cash: 400, seen: version })).rejects.toMatchObject({ code: A.REASON });
    await record({ cash: 400, seen: version, reason: 'Counted again' });
    world.state.keys = ['orders.acceptance.record'];
    const standing = world.state.order.acceptanceVersion;
    await expect(record({ seen: standing, reason: 'Again' })).rejects.toMatchObject({ code: A.FORBIDDEN });

    expect(world.written).toEqual(['record', 'correct']);
    expect(world.counted.slice(1)).toEqual([
      ['correct', 'refused'],
      ['correct', 'ok'],
      ['correct', 'refused'],
    ]);
  });

  it('takes only "everything was kept and paid" on a collected order, and writes nothing else (issue 878)', async () => {
    world.state.limits = { blocked: 'collected', onlyEverything: true };
    const [{ quantity, itemId } = { quantity: 0, itemId: '' }] = world.state.order.items;
    const everything = { kept: [{ itemId, componentId: null, quantity }], cash: world.state.order.total };

    await expect(record()).rejects.toMatchObject({ code: 'returns.acceptance-collected' });
    const { version } = await record(everything);
    world.state.limits = { blocked: 'collected', onlyEverything: false };
    await expect(undo(version)).rejects.toMatchObject({ code: 'returns.acceptance-collected' });

    expect(await record(everything)).toMatchObject({ version });
    expect(world.written).toEqual(['record']);
    expect(world.state.order).toMatchObject({ acceptedTotal: null, returnedCash: null, keptEverything: true });
  });
});

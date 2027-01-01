import { FINANCE_ERROR_CODES as C } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { desk } from '../fakes/collection-desk';
import { HeldChangedError } from '../../domain/errors';
import { CALLER, newRequest } from '../fakes/wallet-world';

describe('recording what a carrier paid', () => {
  it('covers every order held, into the wallet, with one entry, one event and one activity row', async () => {
    const { deliver, record, state, stateOf, wallets, events, collected, outcomes, carrierAccountId } = desk();
    const ids = [deliver(3_500), deliver(1_500), deliver(2_000)];

    const { id } = await record({ note: 'at the desk' });

    expect(state()).toEqual({ held: 0, open: 0, wallet: 7_000 });
    expect(ids.map(stateOf)).toEqual(['withdrawn', 'withdrawn', 'withdrawn']);
    expect(collected(id)).toMatchObject({ coveredAmount: 7_000, receivedAmount: 7_000, difference: 0, orderCount: 3 });
    expect(wallets.entries).toMatchObject([
      { type: 'carrier-payout', amount: 7_000, groupId: id, carrierAccountId, actorId: 3, note: 'at the desk' },
    ]);
    expect(events.map(([told]) => told)).toEqual([id]);
    expect(wallets.activity).toEqual([['collection-recorded', id]]);
    expect(outcomes).toEqual(['recorded']);
  });

  it('marks the orders paid and writes no ledger entry when it goes into no wallet', async () => {
    const { deliver, record, state, stateOf, wallets } = desk();
    const id = deliver(2_000);

    await record({ walletId: null });

    expect([stateOf(id), state().held, wallets.entries]).toEqual(['paid', 0, []]);
  });

  it('takes the open charges off by default, and leaves them open when asked to', async () => {
    const taking = desk();
    const leaving = desk();
    for (const { deliver, owes } of [taking, leaving]) {
      deliver(7_000);
      owes(200);
    }

    const { id } = await taking.record({ amount: 6_800 });
    await leaving.record({ amount: 7_000, charges: 0 });

    expect(taking.state()).toEqual({ held: 0, open: 0, wallet: 6_800 });
    expect(taking.entries.at(-1)).toMatchObject({ kind: 'settled-by-collection', amount: -200, collectionId: id });
    expect(leaving.state()).toEqual({ held: 0, open: 200, wallet: 7_000 });
  });

  it('takes charges at most up to the cash covered', async () => {
    const { deliver, owes, record, state, wallets } = desk();
    deliver(100);
    owes(300);

    await record();

    expect(state()).toEqual({ held: 0, open: 200, wallet: 0 });
    expect(wallets.entries).toEqual([]);
  });

  it('expects more when the carrier owes you, also with no order held', async () => {
    const { owes, record, state, collected } = desk();
    owes(-350);

    const { id } = await record();

    expect(state()).toEqual({ held: 0, open: 0, wallet: 350 });
    expect(collected(id)).toMatchObject({ expectedAmount: 350, orderCount: 0, startDate: null });
  });

  it('keeps why a payment was short', async () => {
    const { deliver, owes, record, collected, state } = desk();
    deliver(7_000);
    owes(200);
    const differences = [
      { category: 'delivery-fees', amount: -1_150 },
      { category: 'other', amount: -1_000 },
    ] as const;

    const { id } = await record({ amount: 4_650, differences });

    expect(collected(id)).toMatchObject({ expectedAmount: 6_800, difference: -2_150, lines: differences });
    expect(state().wallet).toBe(4_650);
  });

  it('marks the named missing parcels as unpaid, and covers them all the same', async () => {
    const { deliver, record, covered, stateOf } = desk();
    const [missing] = [deliver(2_000), deliver(5_000)];

    const { id } = await record({
      amount: 5_000,
      differences: [{ category: 'missing-parcels', amount: -2_000, orderIds: [missing] }],
    });

    expect(covered.get(id)?.unpaidOrderIds).toEqual(new Set([missing]));
    expect(stateOf(missing)).toBe('withdrawn');
  });

  it('refuses a missing parcel that was left out', async () => {
    const { deliver, record } = desk();
    const [left] = [deliver(2_000), deliver(5_000)];
    const differences = [{ category: 'missing-parcels', amount: -2_000, orderIds: [left] }] as const;

    await expect(record({ amount: 3_000, leaveOutOrderIds: [left], differences })).rejects.toMatchObject({
      code: C.DIFFERENCE_UNEXPLAINED,
    });
  });

  it('leaves the orders asked for held, and ignores an id that is not held', async () => {
    const { deliver, record, stateOf, collected } = desk();
    const [left, taken] = [deliver(2_000), deliver(5_000)];

    const { id } = await record({ leaveOutOrderIds: [left, '1'] });

    expect([stateOf(left), stateOf(taken)]).toEqual([null, 'withdrawn']);
    expect(collected(id)).toMatchObject({ coveredAmount: 5_000, orderCount: 1 });
  });

  it('writes no payout entry for 0 received, and takes money that came with no order held', async () => {
    const { deliver, record, wallets, collected } = desk();
    deliver(2_000);
    await record({ amount: 0, differences: [{ category: 'other', amount: -2_000 }] });
    expect(wallets.entries).toEqual([]);

    const { id } = await record({ amount: 900, differences: [{ category: 'before-tracking', amount: 900 }] });

    expect(wallets.entries).toMatchObject([{ type: 'carrier-payout', amount: 900 }]);
    expect(collected(id)).toMatchObject({ orderCount: 0, coveredAmount: 0, difference: 900 });
  });

  it('is refused when it would record nothing', async () => {
    await expect(desk().record()).rejects.toMatchObject({ code: C.NOTHING_TO_COLLECT });
  });

  it.each<[string, (world: ReturnType<typeof desk>, held: string) => unknown]>([
    ['an order was delivered', ({ deliver }) => deliver(2_000)],
    [
      'the cash of an order was typed',
      ({ change }, held) => {
        change(held, { amount: 1_500 });
      },
    ],
    ['a fee was charged', ({ owes }) => owes(200)],
    [
      'the end of an order was corrected',
      ({ orders }, held) => {
        orders.delete(held);
      },
    ],
    [
      'an order was corrected and delivered again on another day',
      ({ change }, held) => {
        change(held, { endedAt: new Date('2026-11-20T10:00:00Z') });
      },
    ],
    [
      'the carrier contradicted a delivery',
      ({ change }, held) => {
        change(held, { isDisputed: true });
      },
    ],
    [
      'one order was swapped for another of the same cash',
      ({ deliver, change }, held) => {
        change(held, { payoutState: 'paid' });
        deliver(2_000);
      },
    ],
  ])('is refused with the new figures when meanwhile %s', async (_case, meanwhile) => {
    const world = desk();
    const { deliver, record, keyOf, carrierAccountId, saved, wallets, outcomes, heldOf, openOf } = world;
    const held = deliver(2_000);
    const heldKey = keyOf(carrierAccountId);
    meanwhile(world, held);

    const now = heldOf(carrierAccountId);
    await expect(record({ heldKey })).rejects.toMatchObject({
      code: C.HELD_CHANGED,
      details: {
        held: {
          held: String(now.reduce((sum, { amount }) => sum + amount, 0)),
          orderCount: now.length,
          heldKey: keyOf(carrierAccountId),
          openCharges: String(openOf(carrierAccountId)),
        },
      },
    });
    expect([saved.size, wallets.entries, outcomes]).toEqual([0, [], ['held-changed']]);
  });

  it('is refused with the figures from after it waited for the carrier, and taken with the key they come with', async () => {
    const { deliver, change, record, keyOf, carrierAccountId, ports, whileNextLockWaits, state } = desk();
    deliver(2_000);
    const corrected = deliver(3_500, { payoutState: 'withdrawn' });
    const [before, day] = [keyOf(carrierAccountId), new Date('2026-12-10T10:00:00Z')];
    whileNextLockWaits(() => {
      change(corrected, { payoutState: null });
      return ports.charges.append(CALLER.scope, {
        ...{ carrierAccountId, kind: 'payout-owed-back', amount: 3_500, occurredAt: day },
      });
    });

    const refused = await record({ heldKey: before }).catch((error: unknown) => error);
    if (!(refused instanceof HeldChangedError)) throw new Error('the payout was not refused');
    const { heldKey, ...figures } = refused.details.held;
    await record({ heldKey });

    expect(figures).toEqual({ held: '5500', orderCount: 2, openCharges: '3500' });
    expect(state()).toEqual({ held: 0, open: 0, wallet: 2_000 });
  });

  const NOTHING_RECEIVED = { amount: 0, differences: [{ category: 'other', amount: -2_000 }] } as const;
  it.each([
    ['in euros', { currency: 'EUR' }, {}, C.CURRENCY_MISMATCH],
    ['in euros, for nothing', { currency: 'EUR' }, NOTHING_RECEIVED, C.CURRENCY_MISMATCH],
    ['that is archived', { archivedAt: new Date() }, {}, C.WALLET_ARCHIVED],
    ['that is archived, for nothing', { archivedAt: new Date() }, NOTHING_RECEIVED, C.WALLET_ARCHIVED],
  ] as const)('is refused into a wallet %s', async (_case, wallet, payout, code) => {
    const { deliver, record, wallets } = desk();
    deliver(2_000);

    await expect(record({ walletId: wallets.add(wallet), ...payout })).rejects.toMatchObject({ code });
  });

  it('is refused into a wallet the business does not have', async () => {
    const { deliver, record } = desk();
    deliver(2_000);

    await expect(record({ walletId: '1' })).rejects.toMatchObject({ code: C.WALLET_NOT_FOUND });
  });

  it('is refused for a carrier the business does not have', async () => {
    await expect(desk().record({ carrierAccountId: '1' })).rejects.toMatchObject({ code: C.CARRIER_NOT_FOUND });
  });

  it('happens once for the same request sent twice', async () => {
    const { deliver, record, state, keyOf, carrierAccountId } = desk();
    deliver(2_000);
    const [heldKey, request] = [keyOf(carrierAccountId), newRequest()];

    const [first, again] = [await record({ heldKey }, request), await record({ heldKey }, request)];

    expect(again).toEqual({ id: first.id, isNew: false });
    expect(state().wallet).toBe(2_000);
  });

  it('asks for the ends without an id before any lock, in order, then locks orders before the carrier', async () => {
    const { deliver, record, steps, carrierAccountId, covered } = desk();
    const [old, older, left] = [
      deliver(1_000, { endId: null }),
      deliver(900, { endId: null }),
      deliver(1, { endId: null }),
    ];

    const { id } = await record({ leaveOutOrderIds: [left] });

    expect(steps).toEqual([`end ${old}`, `end ${older}`, 'orders', `carrier ${carrierAccountId}`]);
    expect(covered.get(id)?.orders.map(({ endId }) => endId)).toEqual([`8${old}`, `8${older}`]);
  });

  it('is refused, naming every order whose end is not known, until they are left out', async () => {
    const { deliver, record, stateOf, collected, saved } = desk();
    const unknown = [
      deliver(1_000, { endId: null, isEndKnown: false }),
      deliver(900, { endId: null, isEndKnown: false }),
    ];
    deliver(2_000);

    await expect(record()).rejects.toMatchObject({
      code: C.PARCEL_END_UNKNOWN,
      details: { orders: unknown.map((id) => ({ id, orderNumber: `N${id}` })) },
    });
    expect(saved.size).toBe(0);
    const { id } = await record({ leaveOutOrderIds: unknown });

    expect(unknown.map(stateOf)).toEqual([null, null]);
    expect(collected(id)?.coveredAmount).toBe(2_000);
  });

  it('never leaves an order out silently when its end was found but its row has none', async () => {
    const { deliver, record, ports, saved } = desk();
    deliver(1_000, { endId: null });
    ports.ends.giveIds = () => Promise.resolve();

    await expect(record()).rejects.toMatchObject({ code: 'finance.held-order-without-end' });
    expect(saved.size).toBe(0);
  });

  it('still saves when only the id of an end was filled in since', async () => {
    const { deliver, record, change, keyOf, carrierAccountId, collected } = desk();
    const old = deliver(2_000, { endId: null });
    const heldKey = keyOf(carrierAccountId);
    change(old, { endId: '77' });

    const { id } = await record({ heldKey });

    expect(collected(id)?.coveredAmount).toBe(2_000);
  });
});

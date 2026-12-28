import { FINANCE_ERROR_CODES as C } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { DECEMBER, desk } from '../fakes/collection-desk';
import { CALLER, newRequest } from '../fakes/wallet-world';

describe('the opening balance of a carrier', () => {
  const OLD = { endedAt: new Date('2026-11-20T10:00:00Z') };

  it('settles the orders and the charges from before the day, with no money moved', async () => {
    const world = desk();
    const { deliver, open, stateOf, collected, wallets, entries, ports, outcomes, carrierAccountId } = world;
    const [first, returned, recent] = [deliver(2_000, OLD), deliver(500, OLD), deliver(3_000)];
    await ports.charges.append(CALLER.scope, {
      carrierAccountId,
      kind: 'return-fee',
      amount: 200,
      occurredAt: OLD.endedAt,
    });
    world.owes(150);

    const { id } = await open();

    expect([first, returned, recent].map(stateOf)).toEqual(['paid', 'paid', null]);
    expect(collected(id)).toMatchObject({
      ...{ coveredAmount: 2_500, charges: 200, expectedAmount: 2_300, receivedAmount: 2_300, difference: 0 },
      ...{ isOpeningBalance: true, walletId: null, note: 'before we began' },
    });
    expect(world.state().open).toBe(150);
    expect(entries.at(-1)).toMatchObject({ kind: 'settled-by-collection', amount: -200 });
    expect([wallets.entries, wallets.activity, outcomes]).toEqual([
      ...[[], [['opening-balance-recorded', id]], ['opening-balance']],
    ]);
  });

  it('settles charges alone, below 0, and never more than is still open', async () => {
    const { ports, carrierAccountId, open, collected, state } = desk();
    const charge = { carrierAccountId, occurredAt: OLD.endedAt } as const;
    await ports.charges.append(CALLER.scope, { ...charge, kind: 'return-fee', amount: 300 });
    await ports.charges.append(CALLER.scope, { ...charge, kind: 'paid-in-cash', amount: -100, occurredAt: new Date() });

    const { id } = await open();

    expect(collected(id)).toMatchObject({ coveredAmount: 0, charges: 200, receivedAmount: -200, orderCount: 0 });
    expect(state().open).toBe(0);
  });

  it('asks how a parcel ended only for the orders from before the day', async () => {
    const { deliver, open, steps } = desk();
    const [old] = [deliver(2_000, { ...OLD, endId: null }), deliver(1_000, { endId: null })];

    await open();

    expect(steps.filter((step) => step.startsWith('end'))).toEqual([`end ${old}`]);
  });

  it('is taken once, and again after an undo', async () => {
    const { deliver, open, undo } = desk();
    deliver(2_000, OLD);
    const { id } = await open();
    deliver(1_000, OLD);

    await expect(open()).rejects.toMatchObject({ code: C.OPENING_BALANCE_RECORDED });
    await undo(id);
    await expect(open()).resolves.toMatchObject({ isNew: true });
  });

  it('is refused with a stale key, and when there is nothing from before the day', async () => {
    const { deliver, open } = desk();
    deliver(2_000);

    await expect(open(DECEMBER, { heldKey: 'stale' })).rejects.toMatchObject({ code: C.HELD_CHANGED });
    await expect(open()).rejects.toMatchObject({ code: C.NOTHING_TO_COLLECT });
  });
});

describe('undoing a payout', () => {
  it('brings the wallet, the charges and the orders back, and keeps both entries', async () => {
    const { deliver, owes, record, undo, state, stateOf, wallets, entries, collected, outcomes } = desk();
    const order = deliver(7_000);
    owes(200);
    const { id } = await record();
    const settled = entries.at(-1)?.id;

    await undo(id);

    expect(state()).toEqual({ held: 1, open: 200, wallet: 0 });
    expect(stateOf(order)).toBeNull();
    expect(wallets.entries).toMatchObject([
      { type: 'carrier-payout', amount: 6_800, groupId: id },
      { type: 'undo', amount: -6_800, groupId: id, note: 'counted twice' },
    ]);
    expect(entries.at(-1)).toMatchObject({ kind: 'undo', amount: 200, aboutEntryId: settled, note: 'counted twice' });
    expect(collected(id)).toMatchObject({ undoneAt: expect.any(Date) as Date, undoNote: 'counted twice' });
    expect(wallets.activity.at(-1)).toEqual(['collection-undone', id]);
    expect(outcomes).toEqual(['recorded', 'undone']);
    await record();
    expect(state()).toEqual({ held: 0, open: 0, wallet: 6_800 });
  });

  it('happens once: a second one is refused, the same request answers the first', async () => {
    const { deliver, record, undo, state } = desk();
    deliver(2_000);
    const { id } = await record();
    const request = newRequest();
    await undo(id, request);

    expect(await undo(id, request)).toEqual({ id, isNew: false });
    await expect(undo(id)).rejects.toMatchObject({ code: C.COLLECTION_ALREADY_UNDONE });
    expect(state().wallet).toBe(0);
  });

  it('is refused into a wallet archived since, naming it, and for an unknown payout', async () => {
    const { deliver, record, undo, wallets, walletId } = desk();
    deliver(2_000);
    const { id } = await record();
    await wallets.ports.wallets.change(CALLER.scope, walletId, { archivedAt: new Date() });

    await expect(undo(id)).rejects.toMatchObject({
      ...{ code: C.WALLET_ARCHIVED, details: { wallet: { id: walletId, name: `W${walletId}` } } },
    });
    await expect(undo('1')).rejects.toMatchObject({ code: C.COLLECTION_NOT_FOUND });
  });

  it('locks the orders, then the carrier, then the payout', async () => {
    const { deliver, record, undo, steps, carrierAccountId } = desk();
    const order = deliver(2_000);
    const { id } = await record();
    steps.length = 0;

    await undo(id);

    expect(steps.slice(0, 3)).toEqual([`orders ${order}`, `carrier ${carrierAccountId}`, 'collection']);
  });
});

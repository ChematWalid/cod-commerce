import { describe, expect, it } from 'vitest';
import { DueListService } from '../../application/dues/due-list.service';
import { OpenDueService } from '../../application/dues/open-due.service';
import { RecordDueEntryService } from '../../application/dues/record-due-entry.service';
import { dueStateOf, proposedIn } from '../../domain/dues/due';
import { DAY, dueWorld, refundOrder } from '../fakes/due-world';
import { CALLER, newRequest } from '../fakes/wallet-world';

async function workedOutAt(first: number) {
  const world = dueWorld();
  const [opening, desk] = [new OpenDueService(world.ports), new RecordDueEntryService(world.ports)];
  const app = async (amount: number): Promise<void> => {
    const refund = { returnId: '50', amount, processedAt: DAY };
    world.nowThat({ family: [refundOrder('10')], returns: { '10': [refund] } });
    await opening.refresh(CALLER.scope, '10');
  };
  await app(first);
  const id = world.dues[0]?.id ?? '';
  const walletId = world.wallets.add();
  const staff = (amount: number, seen = proposedIn(world.entriesOf(id)) ?? 0) =>
    desk.change(CALLER, id, { amount, seen, note: 'agreed on the phone' }, newRequest());
  const pay = (amount: number) =>
    desk.pay(CALLER, id, { amount, walletId, method: 'cash', occurredAt: DAY }, newRequest());
  const standing = () => dueStateOf(world.entriesOf(id));
  return { ...world, app, staff, pay, standing, entriesOfIt: () => world.entriesOf(id) };
}

describe('the ceiling staff set on a refund (ruling 38)', () => {
  it('is gone once staff choose the full amount: the refund follows the worked-out one again', async () => {
    const { app, staff, standing, entriesOfIt } = await workedOutAt(3_000);
    await app(500);
    await staff(300);
    await staff(500);
    expect(entriesOfIt().at(-1)).toMatchObject({ kind: 'amount', amount: null });

    await app(3_000);

    expect(standing()).toMatchObject({ state: 'owed', left: 3_000, toReview: false });
  });

  it('holds when more is worked out, but is to look at, also once it is paid', async () => {
    const { app, staff, pay, standing } = await workedOutAt(500);
    await staff(300);
    expect(standing()).toMatchObject({ left: 300, toReview: false });

    await app(3_000);
    expect(standing()).toMatchObject({ state: 'owed', left: 300, toReview: true });
    await pay(300);

    expect(standing()).toMatchObject({ state: 'settled', left: 0, toReview: true });
  });

  it.each([
    ['nothing was paid', 0, { state: 'owed', left: 100 }],
    ['300 were paid', 300, { state: 'overpaid', left: -200 }],
  ])('is to look at when less is worked out, until staff choose the full amount: %s', async (_case, paid, expected) => {
    const { app, staff, pay, standing } = await workedOutAt(500);
    await staff(300);
    if (paid > 0) await pay(paid);

    await app(100);
    expect(standing()).toMatchObject({ ...expected, amount: 100, toReview: true });
    await staff(100);

    expect(standing()).toMatchObject({ ...expected, amount: 100, toReview: false });
  });

  it('needs no look when the app comes back to the figure staff saw', async () => {
    const { app, staff, standing } = await workedOutAt(500);
    await staff(300);

    await app(3_000);
    await app(500);

    expect(standing()).toMatchObject({ left: 300, toReview: false });
  });

  it('is refused when the worked-out amount is no longer the one staff saw, and saved once they saw it', async () => {
    const { app, staff, standing, entriesOfIt, wallets } = await workedOutAt(500);
    await app(3_000);
    const before = entriesOfIt();

    await expect(staff(500, 500)).rejects.toMatchObject({
      code: 'finance.refund-changed',
      details: {
        refund: { proposed: 3_000, left: 3_000, ceiling: null, orderNumber: 'N-10', dueAt: DAY.toISOString() },
      },
    });
    expect([entriesOfIt(), wallets.activity]).toEqual([before, []]);
    await staff(500, 3_000);

    expect(standing()).toMatchObject({ amount: 500, toReview: false });
  });

  it('is listed with what was worked out, who set it and when', async () => {
    const { app, staff, ports } = await workedOutAt(500);
    await staff(300);
    await app(3_000);

    const { rows, total } = await new DueListService(ports).refunds(CALLER.scope, 'to-review', { limit: 20 });

    const ceiling = { amount: 300, actorId: '3', occurredAt: expect.any(Date) as Date };
    expect(rows).toMatchObject([{ proposed: 3_000, amount: 300, toReview: true, ceiling }]);
    expect(total).toBeNull();
  });
});

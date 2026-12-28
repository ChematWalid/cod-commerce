import { FINANCE_ERROR_CODES as C } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { HeldCashService } from '../../application/collections/held-cash.service';
import { RecordCollectionService } from '../../application/collections/record-collection.service';
import { collectionWorld } from '../fakes/collection-world';
import { CALLER, newRequest } from '../fakes/wallet-world';

const { scope } = CALLER;

describe('what each carrier holds', () => {
  it('is its cash less its open charges, with what the carrier contradicts apart', async () => {
    const { addCarrier, deliver, owes, ports, keyOf } = collectionWorld();
    const carrier = addCarrier({ isDeleted: true });
    deliver(carrier, 5_000);
    deliver(carrier, 2_000, { isDisputed: true, endedAt: new Date('2026-12-01T10:00:00Z') });
    owes(carrier, 200);

    const { carriers } = await new HeldCashService(ports).summary(scope, new Date());

    expect(carriers).toEqual([
      {
        ...{ carrierAccountId: carrier, name: `C${carrier}`, isDeleted: true },
        ...{ held: '7000', orderCount: 2, heldKey: keyOf(carrier), openCharges: '200', balance: '6800' },
        uncollectable: { amount: '0', orderCount: 0 },
        ...{ disputed: { amount: '2000', orderCount: 1 }, oldestAt: '2026-12-01T10:00:00.000Z' },
        ...{ paidToday: '0', lastCollection: null },
      },
    ]);
  });

  it('tells the cash no payout covers yet apart, and leaves it out of the balance', async () => {
    const { addCarrier, deliver, ports } = collectionWorld();
    const carrier = addCarrier();
    deliver(carrier, 5_000);
    const early = { endId: null, hasEndedParcel: false, endedAt: new Date('2026-11-20T10:00:00Z') };
    const [old, late] = [deliver(carrier, 1_000, early), deliver(carrier, 700, { ...early, endedAt: new Date() })];
    const service = new HeldCashService(ports);

    const { carriers } = await service.summary(scope, new Date());
    const before = await service.orders(scope, carrier, { endedBefore: new Date('2026-12-01'), limit: 20 });
    const all = await service.orders(scope, carrier, { limit: 20 });

    expect(carriers).toMatchObject([
      { held: '6700', orderCount: 3, uncollectable: { amount: '1700', orderCount: 2 }, balance: '5000' },
    ]);
    expect(before).toMatchObject({ amount: '1000', uncollectable: { amount: '1000', orderCount: 1 } });
    expect(all.rows.filter(({ isCollectable }) => !isCollectable).map(({ id }) => id)).toEqual([old, late]);
  });

  it('is below 0 for a carrier you owe, and lists none that has nothing to do with you', async () => {
    const { addCarrier, owes, ports } = collectionWorld();
    const carrier = addCarrier();
    addCarrier();
    owes(carrier, 200);

    const { carriers } = await new HeldCashService(ports).summary(scope, new Date());

    expect(carriers).toMatchObject([{ carrierAccountId: carrier, held: '0', balance: '-200', oldestAt: null }]);
  });

  it('says what was paid today and last, and still names a carrier that holds nothing any more', async () => {
    const { addCarrier, deliver, ports, keyOf } = collectionWorld();
    const carrierAccountId = addCarrier();
    deliver(carrierAccountId, 5_000);
    const payout = { carrierAccountId, walletId: null, heldKey: keyOf(carrierAccountId) };
    const { id } = await new RecordCollectionService(ports).record(CALLER, payout, newRequest());

    const { carriers } = await new HeldCashService(ports).summary(scope, new Date());

    expect(carriers).toMatchObject([
      {
        held: '0',
        paidToday: '5000',
        lastCollection: { id, receivedAmount: 5_000, createdAt: expect.any(String) as string },
      },
    ]);
  });
});

describe('the orders a carrier holds cash for', () => {
  it('come with their sum before a day, what an opening balance settles, and the key of everything held', async () => {
    const { addCarrier, deliver, ports, keyOf } = collectionWorld();
    const carrier = addCarrier();
    const old = deliver(carrier, 2_000, { endedAt: new Date('2026-11-20T10:00:00Z'), isDisputed: true });
    deliver(carrier, 3_000);
    for (const [amount, day] of [
      [200, '2026-11-21'],
      [150, '2026-12-10'],
    ] as const) {
      const charge = { carrierAccountId: carrier, kind: 'return-fee', amount, occurredAt: new Date(day) } as const;
      await ports.charges.append(scope, charge);
    }
    const service = new HeldCashService(ports);

    const before = await service.orders(scope, carrier, { endedBefore: new Date('2026-12-01'), limit: 20 });
    const all = await service.orders(scope, carrier, { limit: 20 });

    expect(before).toMatchObject({
      ...{ amount: '2000', orderCount: 1, charges: '200', heldKey: keyOf(carrier), nextCursor: null },
      rows: [{ id: old, amount: 2_000, suggestLeaveOut: true }],
    });
    expect(all).toMatchObject({ amount: '5000', orderCount: 2, charges: '350', heldKey: keyOf(carrier) });
    expect(all.rows.map(({ suggestLeaveOut }) => suggestLeaveOut)).toEqual([true, false]);
  });

  it('are unknown for a carrier the business does not have', async () => {
    const { ports } = collectionWorld();

    await expect(new HeldCashService(ports).orders(scope, '1', { limit: 5 })).rejects.toMatchObject({
      code: C.CARRIER_NOT_FOUND,
    });
  });
});

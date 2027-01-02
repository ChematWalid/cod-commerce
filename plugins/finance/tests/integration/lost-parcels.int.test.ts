import type { PostedView } from '@cod/shared';
import type { StoreRestAnswer } from '@cod/testing';
import { Logger } from '@vendure/core';
import { describe, expect, it, vi } from 'vitest';
import { compensationStandingOf } from '../../domain/dues/compensation';
import { DueRepository } from '../../infrastructure/dues/due.repository';
import { ARRIVAL_CASES, type CaseMoney, type CompensationWorld, MONEY_CASES } from '../fakes/compensation-cases';
import { COMPENSATION_STANDING_CASES } from '../fakes/compensation-standing-cases';
import { collectionsKit } from './collections-kit';
import { compensationListKit, LOST_DAY, lostParcelsKit, NOT_LOST_DAY, PAID_DAY, STATES } from './compensations-kit';
import { endedParcelsKit } from './ended-parcels-kit';
import { LOST, ON_THE_WAY } from './held-orders-kit';

const kit = collectionsKit(964);
const { a, b, app, cashOf, chargesOf, collected, enterCompensation, listed: walletOf, made, newCarrier, newId } = kit;
const { order, record, scopeOf, sql, undoCollection, writtenIn } = kit;
const { parcelOf, hearLost, hearNotLost, idsOf, compensationWith } = lostParcelsKit(kit);
const { chargesIn } = endedParcelsKit(kit);
const { listed } = compensationListKit(kit);

const saved = ({ status, body, text }: StoreRestAnswer): void => {
  if (status !== 201) throw Object.assign(new Error(text), { code: (body as { code?: string }).code });
};

async function lostParcel(ending = LOST) {
  const [carrier, walletId] = [await newCarrier({ home: 350, desk: 350 }), await made()];
  const parcel = await parcelOf(a(), await order(a(), carrier, 3_500, ending), carrier);
  return { carrier, walletId, parcel };
}

async function compensationWorld(): Promise<CompensationWorld> {
  const { carrier, walletId, parcel } = await lostParcel();
  let collectionId = '';
  const ends = new Map<string, string>();
  const idOf = (end: string): string => {
    const id = ends.get(end) ?? newId();
    ends.set(end, id);
    return id;
  };
  const first = async () => listed((await idsOf(parcel))[0] ?? '');
  const bodyOf = async (money: CaseMoney): Promise<Readonly<Record<string, unknown>>> => {
    const { kind, amount } = money;
    const { amount: seen, entries } = await first();
    const moved = { kind, amount, occurredAt: PAID_DAY };
    if (kind === 'amount') return { kind, amount, seen, note: 'agreed' };
    if (kind === 'payment') return { ...moved, walletId, method: 'cash' };
    if (kind === 'given-back') return { ...moved, walletId: money.isFromWallet ? walletId : null };
    if (kind === 'kept') return { kind, amount, note: 'agreed' };
    return { kind, amount, note: 'typed wrong', correctsId: entries.findLast((one) => one.kind === money.of)?.id };
  };

  return {
    heardLost: (end) => hearLost(a(), parcel, idOf(end)),
    heardNotLost: (end) => hearNotLost(a(), parcel, idOf(end)),
    entered: async (money) => {
      saved(await enterCompensation((await first()).id, await bodyOf(money)));
    },
    otherDelivered: (cash) => order(a(), carrier, cash),
    collected: async () => {
      const collection = await collected(carrier, { walletId });
      collectionId = collection.id;
      return collection;
    },
    lastCollectionUndone: async () => {
      saved(await undoCollection(collectionId));
    },
    standings: async () => {
      const rows = [];
      for (const id of await idsOf(parcel)) rows.push(await listed(id));
      return rows;
    },
    money: async () => ({
      ...{ held: Number((await cashOf(carrier))?.held ?? 0), open: Number((await chargesOf(carrier)).open) },
      wallet: Number((await walletOf(walletId))?.balance),
    }),
    charges: async () =>
      (await chargesIn(carrier)).filter(([kind]) =>
        ['compensation-returned', 'compensation-correction'].includes(kind),
      ),
  };
}

describe('the compensation of a lost parcel, on real rows', () => {
  it.each([...ARRIVAL_CASES, ...MONEY_CASES])('%s', async (_name, steps) => {
    const world = await compensationWorld();

    for (const step of steps) await step(world);
  });

  it('names the parcel, its carrier and the day it was lost, and is reversed on the day it was corrected', async () => {
    const { carrier, parcel } = await lostParcel();
    const endId = newId();

    await hearLost(a(), parcel, endId);
    await hearNotLost(a(), parcel, endId);

    const { parcelId, codOrderId, storeId } = parcel;
    expect(await listed((await idsOf(parcel))[0] ?? '')).toMatchObject({
      ...{ parcelId, codOrderId, storeId, carrierAccountId: carrier, lostAt: LOST_DAY },
      entries: [{ kind: 'reversed', amount: null, occurredAt: NOT_LOST_DAY, actorId: null }],
    });
  });

  it('is logged as opened once, however often the loss is heard', async () => {
    const info = vi.spyOn(Logger, 'info');
    const { parcel } = await lostParcel();
    const endId = newId();

    await hearLost(a(), parcel, endId);
    await hearLost(a(), parcel, endId);
    await hearNotLost(a(), parcel, endId);

    const [dueId = ''] = await idsOf(parcel);
    const told = () => info.mock.calls.map(([line]) => line).filter((line) => line.includes(`"dueId":"${dueId}"`));
    await vi.waitFor(() => {
      expect(told().at(-1)).toContain('"event":"finance.due.entry_recorded"');
    });
    expect(told().filter((line) => line.includes('"event":"finance.due.opened"'))).toHaveLength(1);
    info.mockRestore();
  });

  it('is opened by no other move, and touched by no correction of a delivery or a return', async () => {
    const { parcel } = await lostParcel(ON_THE_WAY);
    const endId = newId();

    for (const to of ['delivered', 'returned']) await hearLost(a(), parcel, endId, to);
    for (const from of ['delivered', 'returned'] as const) await hearNotLost(a(), parcel, endId, from);

    expect(await idsOf(parcel)).toEqual([]);
    await hearLost(a(), parcel, newId());
    expect(await idsOf(parcel)).toHaveLength(1);
  });

  it('fails when it is heard for another business, to be told again, and writes nothing in either', async () => {
    const { parcel } = await lostParcel();
    const before = [await writtenIn(a()), await writtenIn(b())];
    const notFound = { code: 'finance.ended-parcel-not-found' };

    await expect(hearLost(b(), parcel, newId())).rejects.toMatchObject(notFound);
    await expect(hearNotLost(b(), parcel, newId())).rejects.toMatchObject(notFound);

    expect([await writtenIn(a()), await writtenIn(b())]).toEqual(before);
  });
});

describe('a corrected entry of a compensation', () => {
  const correctionOf = async (entries: Parameters<typeof compensationWith>[2], money: object) => {
    const id = await compensationWith(a(), await newCarrier(), entries);
    const entered = await enterCompensation(id, { occurredAt: PAID_DAY, ...money });
    expect(entered.status, entered.text).toBe(201);
    const { id: correctsId } = entered.body as PostedView;
    return { id, body: { kind: 'correction', correctsId, amount: 900, note: 'typed wrong' } };
  };

  it('warns when it takes the wallet below 0, also when the request is repeated', async () => {
    const walletId = await made();
    const money = { kind: 'payment', amount: 1_500, walletId, method: 'cash' };
    const { id, body } = await correctionOf([], money);
    expect((await record({ kind: 'spend', walletId, amount: 1_000 })).status).toBe(201);
    const idempotencyKey = '0d5bb3a4-3a0e-4b0b-8a0e-0f6f3c3c7a11';

    const first = await enterCompensation(id, { ...body, idempotencyKey });
    const again = await enterCompensation(id, { ...body, idempotencyKey });

    expect([first.status, again.status]).toEqual([201, 201]);
    expect(first.body).toEqual({ id: expect.any(String) as string, isOverdrawn: true });
    expect(again.body).toEqual(first.body);
  });

  it('says nothing of a wallet when none moved', async () => {
    const notLost = [
      { kind: 'payment', amount: 1_500 },
      { kind: 'reversed', amount: null },
    ] as const;
    const { id, body } = await correctionOf(notLost, { kind: 'given-back', amount: 1_000, walletId: null });

    const corrected = await enterCompensation(id, body);

    expect(corrected.status, corrected.text).toBe(201);
    expect(corrected.body).toEqual({ id: expect.any(String) as string });
  });
});

describe('where a compensation stands, in the database as in the code', () => {
  it.each(COMPENSATION_STANDING_CASES)('%s', async (_name, entries, expected) => {
    const id = await compensationWith(b(), '8', entries);
    const scope = await scopeOf(b().businessId);
    const dues = app().get(DueRepository);

    const found = await Promise.all(
      STATES.map(async (state) => {
        const { compensations } = await dues.compensationsOldestFirst(scope, { state }, { limit: 10_000 });
        return compensations.some((one) => one.id === id) ? [state] : [];
      }),
    );

    expect(compensationStandingOf(await dues.entriesOf(scope, id))).toEqual(expected);
    expect(found.flat()).toEqual([expected.state]);
  });

  it('adds up what is left, of this business and this state only', async () => {
    const scope = await scopeOf(b().businessId);
    const dues = app().get(DueRepository);
    const totals = async () => Promise.all(STATES.map((state) => dues.leftInCompensations(scope, { state })));
    const before = await totals();
    await compensationWith(a(), '8', [{ kind: 'amount', amount: 7_000 }]);
    for (const [, entries] of COMPENSATION_STANDING_CASES) await compensationWith(b(), '8', entries);

    const after = await totals();

    const leftOf = (wanted: string): bigint =>
      COMPENSATION_STANDING_CASES.reduce(
        (sum, [, , { state, left }]) => (state === wanted ? sum + BigInt(left ?? 0) : sum),
        0n,
      );
    expect(after.map((left, index) => left - (before[index] ?? 0n))).toEqual(STATES.map(leftOf));
  });
});

describe('the table of what is owed', () => {
  it('refuses a second compensation of one end, and one that names no parcel or no carrier', async () => {
    const insert = (endId: string, parcelId: string | null, carrierId: string | null) =>
      sql(
        `INSERT INTO finance_due ("businessId", "storeId", id, kind, "codOrderId", "endId", "parcelId",
           "carrierAccountId", "dueAt", "createdAt") VALUES (6, 5, $1, 'carrier-compensation', 1, $2, $3, $4, now(), now())`,
        [newId(), endId, parcelId, carrierId],
      );
    const endId = newId();
    await insert(endId, '1', '1');

    await expect(insert(endId, '1', '1')).rejects.toMatchObject({ driverError: { code: '23505' } });
    await expect(insert(newId(), null, '1')).rejects.toMatchObject({ driverError: { code: '23514' } });
    await expect(insert(newId(), '1', null)).rejects.toMatchObject({ driverError: { code: '23514' } });
  });
});

import { FINANCE_ERROR_CODES as C, type PostedView, type RefundsView } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { REFUND_CASES } from '../../../returns/tests/fakes/refund-cases';
import { type CoverageShown, ENDED_PARCEL_CASES, type EndedParcelWorld } from '../fakes/ended-parcel-cases';
import { collectionsKit, refusalOf } from './collections-kit';
import { endedParcelsKit } from './ended-parcels-kit';
import { DELIVERED, ON_THE_WAY, RETURNED } from './held-orders-kit';
import { refundSeed } from './refund-seed';
import { refundsKit } from './refunds-kit';

const kit = collectionsKit(962);
const { a, b, cashOf, chargesOf, collected, correctFee, listed, made, newCarrier, newId, order, ordersOf, sql } = kit;
const { parcelOf, hearReturn, hearCorrection, chargesIn } = endedParcelsKit(kit);
const OPENING_DAY = { deliveredBefore: '2026-12-16' };

async function endedParcelWorld() {
  const [carrier, walletId] = [await newCarrier({ home: 350, desk: 350 }), await made()];
  const orderId = await order(a(), carrier, 3_500, ON_THE_WAY);
  const parcel = await parcelOf(a(), orderId, carrier);
  const collections: string[] = [];
  const ends = new Map<string, string>();
  const idOf = (end: string): string => {
    const id = ends.get(end) ?? newId();
    ends.set(end, id);
    return id;
  };
  const now = (facts: string) =>
    sql(`UPDATE cod_order SET ${ON_THE_WAY} WHERE id = $1`, [orderId]).then(() =>
      sql(`UPDATE cod_order SET ${facts} WHERE id = $1`, [orderId]),
    );
  const endedAs = (ending: string, end: string) => ending.replace('"endId" = 1', `"endId" = ${idOf(end)}`);
  const answered = async (asking: ReturnType<typeof correctFee>, status: number): Promise<string> => {
    const answer = await asking;
    expect(answer.status, answer.text).toBe(status);
    return (answer.body as PostedView).id ?? '';
  };

  const cases: EndedParcelWorld = {
    orderId,
    delivered: (end, cash) => now(`${endedAs(DELIVERED, end)}, total = ${String(cash)}`),
    cameBack: (end, cash) =>
      now(`${endedAs(RETURNED, end)}${cash === 0 ? '' : `, "acceptanceId" = 1, "returnedCash" = ${String(cash)}`}`),
    endTakenBack: () => now(ON_THE_WAY),
    otherDelivered: (cash) => order(a(), carrier, cash),
    heardReturn: (end) => hearReturn(a(), parcel, idOf(end)),
    heardCorrection: (end, from) => hearCorrection(a(), parcel, idOf(end), from),
    collected: async (isIntoWallet, payout) => {
      collections.push((await collected(carrier, { walletId: isIntoWallet ? walletId : null, ...payout })).id);
    },
    openingBalance: async () => {
      const { heldKey } = await ordersOf(carrier, OPENING_DAY);
      const body = { deliveryAgentId: carrier, ...OPENING_DAY, heldKey, note: 'before we began' };
      collections.push(await answered(kit.openBalance(body), 201));
    },
    undone: (index) => answered(kit.undoCollection(collections[index] ?? ''), 201),
    chargesPaid: (amount) => answered(kit.payCharges(carrier, { walletId, amount }), 201),
    corrected: async (kind, amount) => {
      const entry = (await chargesOf(carrier)).rows.find((row) => row.kind === kind);
      return answered(correctFee(carrier, entry?.id ?? '', { amount, note: 'agreed' }), 200);
    },
    shown: async () => {
      const cash = await cashOf(carrier);
      const [state] = await sql<Pick<Awaited<ReturnType<EndedParcelWorld['shown']>>, 'payoutState'>>(
        'SELECT "payoutState" FROM cod_order WHERE id = $1',
        [orderId],
      );
      return {
        ...{ held: Number(cash?.held ?? 0), open: Number(cash?.openCharges ?? 0) },
        ...{ wallet: Number((await listed(walletId))?.balance), payoutState: state?.payoutState ?? null },
      };
    },
    charges: () => chargesIn(carrier),
    coverage: () =>
      sql<CoverageShown>(
        `SELECT "isUnpaid", "releasedAt" IS NOT NULL AS "isReleased" FROM carrier_collection_order
           WHERE "codOrderId" = $1 ORDER BY id`,
        [orderId],
      ),
  };
  return { carrier, walletId, orderId, parcel, collections, idOf, cases };
}

describe('the money of a parcel whose end turns out wrong, on real rows', () => {
  it.each(ENDED_PARCEL_CASES)('%s', async (_name, steps) => {
    const { cases } = await endedParcelWorld();

    for (const step of steps) await step(cases);
  });
});

async function owedBack() {
  const world = await endedParcelWorld();
  const { cases, carrier } = world;
  await cases.delivered('d1', 3_500);
  await cases.collected(true, {});
  await cases.endTakenBack();
  await cases.heardCorrection('d1', 'delivered');
  const [owed] = (await chargesOf(carrier)).rows;
  if (owed === undefined) throw new Error('nothing is owed back');
  return { ...world, owed };
}

describe('a payout owed back', () => {
  it('names the order and parcel, on the day of the payout, and so does its correction', async () => {
    const { carrier, parcel, collections, owed } = await owedBack();
    const [payout] = await sql<{ createdAt: Date }>('SELECT "createdAt" FROM carrier_collection WHERE id = $1', [
      collections[0],
    ]);
    const { codOrderId, parcelId, storeId } = parcel;

    const corrected = await correctFee(carrier, owed.id, { amount: 0, note: 'not asked back' });

    const about = { codOrderId, parcelId, storeId, occurredAt: payout?.createdAt.toISOString() };
    expect(corrected.status, corrected.text).toBe(200);
    expect((await chargesOf(carrier)).rows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ kind: 'payout-owed-back', amount: 3_500, ...about }),
        expect.objectContaining({
          kind: 'payout-owed-back-correction',
          amount: -3_500,
          ...about,
          aboutEntryId: owed.id,
        }),
      ]),
    );
    expect((await chargesOf(carrier)).open).toBe('0');
  });

  it('needs a note, and at most what was paid, to be corrected, and not once its payout was undone', async () => {
    const { carrier, cases, owed } = await owedBack();
    const correct = (body: object) => correctFee(carrier, owed.id, { ...body });

    const refused = [await correct({ amount: 0 }), await correct({ amount: 3_501, note: 'more' })];
    await cases.undone(0);
    refused.push(await correct({ amount: 0, note: 'late' }));

    expect(refused.map(refusalOf)).toEqual([
      [422, C.INVALID_INPUT],
      [422, C.CHARGE_ABOVE_PAYOUT],
      [409, C.CHARGE_PAYOUT_UNDONE],
    ]);
  });

  it('tells the activity log who corrected it, without an amount or the note', async () => {
    const { carrier, owed } = await owedBack();

    const corrected = await correctFee(carrier, owed.id, { amount: 0, note: 'Hidden note' });

    const rows = await sql(
      `SELECT summary, diff, "storeId", "actorAdministratorId" IS NOT NULL AS "hasActor" FROM activity_log
         WHERE action = 'finance.carrier-charge.owed-back-corrected' AND "entityId" = $1`,
      [(corrected.body as PostedView).id],
    );
    expect(rows).toEqual([
      { summary: 'Amount owed back to a delivery company corrected', diff: {}, storeId: null, hasActor: true },
    ]);
  });
});

describe('a correction heard for another business', () => {
  it('fails, to be told again, and writes nothing in either', async () => {
    const { cases, parcel, idOf } = await endedParcelWorld();
    await cases.cameBack('r1', 500);
    await cases.heardReturn('r1');
    await cases.collected(true, { charges: 0 });
    const before = [await kit.writtenIn(a()), await kit.writtenIn(b())];

    await expect(hearCorrection(b(), parcel, idOf('r1'), 'returned')).rejects.toMatchObject({
      code: 'finance.ended-parcel-not-found',
    });

    expect([await kit.writtenIn(a()), await kit.writtenIn(b())]).toEqual(before);
  });
});

describe('a dialog opened before a delivery was corrected', () => {
  it('is refused with the new figures', async () => {
    const { carrier, walletId, cases } = await endedParcelWorld();
    await cases.delivered('d1', 3_500);
    const { heldKey } = await ordersOf(carrier);
    await cases.endTakenBack();
    await cases.heardCorrection('d1', 'delivered');

    const refused = await kit.collect({ deliveryAgentId: carrier, walletId, heldKey });

    expect(refusalOf(refused)).toEqual([409, C.HELD_CHANGED]);
    expect(refused.body).toMatchObject({ held: { held: '0', orderCount: 0, openCharges: '0' } });
  });
});

describe('a refund paid before the delivery was corrected', () => {
  it.each([
    ['goods of a delivery that was wrong are owed nothing, the order first', 'a', 2_000],
    ['goods of an order that came back instead', 'a', 2_000],
    ['an exchange of an order that was never delivered', 'exchange', 500],
  ])('stays paid, and shows as too much: %s', async (start, key, paid) => {
    const [before, ...after] = REFUND_CASES.find(([name]) => name.startsWith(start))?.[1] ?? [];
    if (before === undefined) throw new Error(`no case that starts with ${start}`);
    const { stage, idOf } = refundSeed(kit, a());
    const { hear } = refundsKit(kit);
    await stage(before);
    await hear(a(), idOf('order'));
    const [due] = await sql<{ id: string }>(
      `SELECT id::text FROM finance_due WHERE "returnId" = $1 OR ("codOrderId" = $1 AND "returnId" IS NULL)`,
      [idOf(key)],
    );
    const payment = { kind: 'payment', amount: paid, walletId: await made(), method: 'cash' };
    const entered = await kit.enter(due?.id ?? '', { ...payment, occurredAt: '2026-01-15T10:00:00Z' });
    expect(entered.status, entered.text).toBe(201);

    for (const step of after) {
      await stage(step);
      await hear(a(), idOf('order'), 'parcel.end_corrected', { to: 'on_the_way' });
      const listed = (await kit.refunds({ state: 'overpaid', limit: '100' })).body as RefundsView;
      expect(listed.rows.find(({ id }) => id === due?.id)).toMatchObject({ proposed: 0, paid, left: -paid });
    }
  });
});

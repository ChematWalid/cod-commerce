import { beforeEach, describe, expect, it } from 'vitest';
import { costsKit, dayFromToday } from '../../../finance/tests/integration/costs-kit';
import { endedParcelsKit } from '../../../finance/tests/integration/ended-parcels-kit';
import { AROUND_NOW, DECEMBER, DELIVERY, GOODS, groupIn, profitKit } from './profit-kit';

const kit = profitKit(1003);
const { a, b, cameBack, health, inSnapshot, packedIn, placed, report, stolen, store } = kit;
const { hearReturn, parcelOf } = endedParcelsKit(kit);

const BACK_AT = '2026-05-13T10:00:00Z';

const ended = (column: 'deliveredAt' | 'returnedAt' | 'lostAt', instant: string, status: string): string =>
  `status = '${status}', "confirmedAt" = "createdAt", "dispatchedAt" = "createdAt", "${column}" = '${instant}'`;
const deliveredAt = (instant: string): string => ended('deliveredAt', instant, 'Delivered');
const ON_ITS_WAY = `status = 'Shipped', "confirmedAt" = "createdAt", "dispatchedAt" = "createdAt"`;
const onDay = (day: string) => report({ from: day, to: day });

beforeEach(async () => {
  await store().asOwner(a());
});

describe('the amounts of the profit report', () => {
  it('are those of the worked example, with the fee of its return', async () => {
    const at = '2026-05-10T10:00:00Z';
    const paid = `total = 9620, "discountTotal" = 280, ${deliveredAt('2026-05-12T10:00:00Z')}`;
    await placed(a(), { at, unitCost: 2_000, set: paid });
    const back = await placed(a(), { at, unitCost: 2_000, set: ended('returnedAt', BACK_AT, 'Returned') });
    await placed(a(), { at, unitCost: 2_000, set: ON_ITS_WAY });
    await placed(a(), { at });
    const parcel = await parcelOf(a(), back, await kit.makeCarrier(a().businessId));
    await hearReturn(a(), parcel, kit.newId(), { at: BACK_AT });
    await cameBack(back, { at: '2026-05-13T12:00:00Z', kind: 'undelivered', restocked: 2 });
    await kit.tellFixedCosts(false);

    const pnl = await report({ from: '2026-05-10', to: '2026-05-13' });
    await kit.tellFixedCosts(true);

    expect(pnl.groups.map(({ key, amount, percent }) => [key, amount, percent])).toEqual([
      ['collected', 8_820, 100],
      ['goods', -4_000, -45],
      ['delivery', 800, 9],
      ['returns', -200, -2],
      ['ads', 0, 0],
      ['expenses', 0, 0],
    ]);
    expect(pnl).toMatchObject({
      grossProfit: { amount: 5_420, percent: 61 },
      netProfit: { amount: 5_420, percent: 61 },
      perDelivered: { state: 'known', amount: 5_420 },
      deliveryRate: { percent: 50 },
      confirmationRate: { percent: 75 },
      missingCount: 1,
    });
    expect(pnl.series.map(({ net }) => net)).toEqual([0, 0, 5_620, -200]);
  });

  it('hold the box a buyer got, and are incomplete, with a reason to read, when its price is unknown', async () => {
    const [known, unknown] = ['2026-03-10', '2026-03-12'];
    for (const [day, boxPrice] of [
      [known, 50],
      [unknown, null],
    ] as const) {
      const set = deliveredAt(`${day}T10:00:00Z`);
      await packedIn(await placed(a(), { at: '2026-03-01T10:00:00Z', unitCost: 2_000, set }), boxPrice);
    }

    const [priced, unpriced] = [await onDay(known), await onDay(unknown)];

    const boxesIn = (pnl: typeof priced) =>
      groupIn(pnl, 'goods')?.parts.find(({ line }) => line === 'packaging-used')?.amount;
    expect([boxesIn(priced), boxesIn(unpriced)]).toEqual([-50, 0]);
    expect(priced).toMatchObject({
      perDelivered: { state: 'known', amount: GOODS + DELIVERY - 4_000 - 50 },
      missingCount: 0,
    });
    expect(unpriced).toMatchObject({ perDelivered: { state: 'incomplete' }, missingCount: 1 });
    expect((await health({ from: unknown, to: unknown })).items).toEqual([
      { key: 'buy-prices', count: 1, packagings: 1 },
    ]);
  });

  it('are a loss without a percentage when units were stolen and nothing was sold', async () => {
    await stolen('Stolen in two', 2, 900);

    const pnl = await report(AROUND_NOW);

    expect(groupIn(pnl, 'goods')).toMatchObject({ amount: -1_800, percent: null });
    expect([pnl.grossProfit, pnl.netProfit]).toEqual([
      { amount: -1_800, percent: null },
      { amount: -1_800, percent: null },
    ]);
    expect(pnl.perDelivered).toEqual({ state: 'none' });
    expect(pnl.series).toHaveLength(3);
    expect(pnl.series.reduce((sum, { net }) => sum + net, 0)).toBe(pnl.netProfit.amount);
  });

  it('are those of one store or of the other, and add up to the business with what belongs to neither', async () => {
    const [first, second] = a().stores;
    await store().asOwner(a(), second);
    await stolen('Stolen in the second store', 1, 700);

    const [all, one, other] = [
      await report(AROUND_NOW),
      await report({ ...AROUND_NOW, storeId: first.id }),
      await report({ ...AROUND_NOW, storeId: second.id }),
    ];

    expect(other.netProfit.amount).toBe(-700);
    expect([all.sharedElsewhere, one.sharedElsewhere, other.sharedElsewhere]).toEqual([null, 0, 0]);
    expect(one.netProfit.amount + other.netProfit.amount).toBe(all.netProfit.amount);
  });

  it('are only the loss of a rent when nothing was sold, which no store carries alone', async () => {
    const day = dayFromToday(-90);
    await store().asOwner(b());
    await costsKit(kit).add({ schedule: 'once', amount: 20_000, startsOn: day });

    const [all, one] = [await onDay(day), await report({ from: day, to: day, storeId: b().stores[0].id })];

    expect(all).toMatchObject({ netProfit: { amount: -20_000, percent: null }, sharedElsewhere: null });
    expect(all).toMatchObject({ perDelivered: { state: 'none' }, deliveryRate: null, confirmationRate: null });
    expect(groupIn(all, 'expenses')?.parts[0]?.categories).toEqual([{ key: 'rent', amount: -20_000 }]);
    expect([one.netProfit.amount, one.sharedElsewhere]).toEqual([0, -20_000]);
  });

  it('say that one product has no buy price, and give no profit per delivered order then', async () => {
    await store().asOwner(b());
    await placed(b(), { unitCost: 0, set: deliveredAt(new Date().toISOString()) });
    await stolen('Stolen without a price', 1);

    const pnl = await report(AROUND_NOW);

    expect(pnl).toMatchObject({ perDelivered: { state: 'incomplete' }, missingCount: 1 });
    expect(pnl.netProfit.amount).toBe(GOODS + DELIVERY);
    expect((await health(AROUND_NOW)).items).toEqual([{ key: 'buy-prices', count: 1 }]);
  });
});

describe('the rates of the profit report', () => {
  it('are half delivered and three of four confirmed, without exchanges, lost parcels and spam', async () => {
    const day = '2026-12-10T12:00:00Z';
    const original = await placed(a(), { set: deliveredAt(day) });
    await placed(a(), { set: ended('returnedAt', day, 'Returned') });
    await placed(a(), { set: ON_ITS_WAY });
    await placed(a());
    await placed(a(), { set: '"isSpam" = true' });
    await placed(a(), { set: `${deliveredAt(day)}, "exchangeOfOrderId" = ${original}, "exchangeCredit" = total` });
    await placed(a(), { at: '2026-10-01T10:00:00Z', set: ended('lostAt', day, 'Returned') });

    const { deliveryRate, confirmationRate } = await report(DECEMBER);

    expect(deliveryRate).toEqual({ percent: 50, of: 2, count: 1 });
    expect(confirmationRate).toEqual({ percent: 75, of: 4, count: 3 });
  });

  it('are those of the store asked for', async () => {
    const [first, second] = a().stores;
    const [at, day] = ['2026-06-01T10:00:00Z', '2026-06-10T12:00:00Z'];
    await placed(a(), { at, store: first, set: deliveredAt(day) });
    await placed(a(), { at, store: second, set: ended('returnedAt', day, 'Returned') });
    await placed(a(), { at, store: second });
    const ofStore = async (query: { storeId?: string } = {}) => {
      const pnl = await report({ from: '2026-06-01', to: '2026-06-30', ...query });
      return [pnl.deliveryRate?.percent, pnl.confirmationRate?.of];
    };

    expect([await ofStore(), await ofStore({ storeId: first.id }), await ofStore({ storeId: second.id })]).toEqual([
      [50, 3],
      [100, 1],
      [0, 2],
    ]);
  });

  it('count the order made for a parcel a carrier found as delivered and earned, and never as placed', async () => {
    const [at, delivered] = ['2026-04-01T10:00:00Z', deliveredAt('2026-04-10T12:00:00Z')];
    const first = await placed(a(), { at, set: ON_ITS_WAY });
    await placed(a(), { at, set: `${delivered}, "foundParcelOfOrderId" = ${first}` });

    const pnl = await report({ from: '2026-04-01', to: '2026-04-30' });

    expect(pnl).toMatchObject({
      deliveryRate: { count: 1, of: 1 },
      confirmationRate: { count: 1, of: 1 },
      netProfit: { amount: GOODS + DELIVERY },
    });
  });

  it('leave out an order whose confirmation was taken back', async () => {
    await placed(a(), { at: '2026-08-10T10:00:00Z', set: '"confirmedAt" = "createdAt"' });

    expect((await onDay('2026-08-10')).confirmationRate).toEqual({ percent: 0, of: 1, count: 0 });
  });

  it('count half past eleven at night in UTC on the next day of the business, once', async () => {
    await placed(a(), { at: '2026-09-01T10:00:00Z', set: deliveredAt('2026-09-30T23:30:00Z') });

    const [last, first, both] = [
      await onDay('2026-09-30'),
      await onDay('2026-10-01'),
      await report({ from: '2026-09-30', to: '2026-10-01' }),
    ];

    expect([last.deliveryRate, first.deliveryRate?.count, both.deliveryRate?.count]).toEqual([null, 1, 1]);
  });

  it('are nothing, never 0 %, while nothing ended or was placed', async () => {
    expect(await onDay('2026-07-01')).toMatchObject({ deliveryRate: null, confirmationRate: null });
  });
});

describe('the transaction a report reads in', () => {
  it('shows one moment and refuses a write', async () => {
    expect(
      await inSnapshot(
        `SELECT current_setting('transaction_isolation') AS isolation,
        current_setting('transaction_read_only') AS "readOnly", current_setting('app.business_id') AS business,
        current_setting('jit') AS compiles`,
      ),
    ).toEqual([{ isolation: 'repeatable read', readOnly: 'on', business: a().businessId, compiles: 'off' }]);
    await expect(inSnapshot('UPDATE cod_order SET total = 0')).rejects.toThrow('read-only transaction');
  });
});

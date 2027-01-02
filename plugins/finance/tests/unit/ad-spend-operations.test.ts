import { ADS_LISTED_MAX, FINANCE_ERROR_CODES as C } from '@cod/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CostListsService } from '../../application/costs/cost-lists.service';
import { CorrectBookedAmountService } from '../../application/costs/correct-booked-amount.service';
import { RecordAdSpendService } from '../../application/costs/record-ad-spend.service';
import { SetExchangeRateService } from '../../application/costs/set-exchange-rate.service';
import type { NewAdSpend } from '../../domain/costs/ad-spend';
import type { CostRight } from '../../domain/costs/expense';
import { costWorld } from '../fakes/cost-world';
import { CALLER, newRequest } from '../fakes/wallet-world';

const NOW = new Date('2027-01-15T09:00:00Z');

function desk() {
  const world = costWorld();
  const recording = new RecordAdSpendService(world.ports);
  const setting = new SetExchangeRateService(world.ports);
  const correcting = new CorrectBookedAmountService(world.ports, world.bookedAdSpends);
  const walletId = world.wallets.add({ currency: 'USD' });
  const spent: NewAdSpend = {
    ...{ platform: 'meta', currency: 'USD', amount: 10_050, spentOn: '2027-01-10', walletId, note: null },
    ...{ storeId: null, productId: null, adId: null },
  };
  const record = async (change: Partial<NewAdSpend> = {}) =>
    (await recording.record(CALLER, { ...spent, ...change }, newRequest())).id;
  const setRate = (validFrom: string, asked: (readonly CostRight[])[] = []) =>
    setting.set(CALLER, { currency: 'USD', dzdPer100: 24_550, validFrom }, newRequest(), (...anyOf) =>
      asked.push(anyOf),
    );
  const correct = (id: string, amount: number, request = newRequest()) =>
    correcting.correct(CALLER, id, { amount, note: 'typed wrong' }, request);
  return { ...world, walletId, spent, record, setRate, correct };
}

beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
});
afterEach(() => {
  vi.useRealTimers();
});

describe('recording ad spend', () => {
  it('takes the cents from a wallet of its currency on the day they were spent', async () => {
    const { record, setRate, wallets, walletId } = desk();
    await setRate('2027-01-01');

    const id = await record();

    expect(wallets.balanceOf(walletId)).toBe(-10_050n);
    expect(wallets.entries).toMatchObject([
      { type: 'ad-spend', currency: 'USD', groupId: id, occurredAt: new Date('2027-01-09T23:00:00Z') },
    ]);
    expect(wallets.activity.at(-1)).toEqual(['ad-spend-recorded', id]);
  });

  it.each([
    [C.DATE_IN_FUTURE, { spentOn: '2027-01-16' }],
    [C.AD_SPEND_TOO_OLD, { spentOn: '2026-01-13' }],
    [C.AD_SPEND_TOO_OLD, { spentOn: '0026-01-02' }],
    [C.RATE_MISSING, { spentOn: '2026-12-31' }],
    [C.CURRENCY_MISMATCH, { currency: 'DZD' }],
    [C.AD_NOT_OF_PRODUCT, { storeId: '5', productId: '50', adId: 'ad-2' }],
    [C.PRODUCT_NOT_FOUND, { storeId: '5', productId: '51' }],
  ] as const)('is refused with %s for %j', async (code, change) => {
    const { record, setRate, adSpends } = desk();
    await setRate('2027-01-01');

    await expect(record(change)).rejects.toMatchObject({ code });
    expect(adSpends).toEqual([]);
  });

  it('needs no rate in DZD, and may name an ad of its product', async () => {
    const { record, adSpends } = desk();

    await record({ currency: 'DZD', walletId: null, storeId: '5', productId: '50', adId: 'ad-1' });

    expect(adSpends).toMatchObject([{ adId: 'ad-1' }]);
  });
});

describe('the ads of a product', () => {
  it('are those that brought its orders, of a product of the business only', async () => {
    const lists = new CostListsService(desk().ports);

    expect(await lists.adsOf(CALLER.scope, '50')).toEqual({
      rows: [{ adId: 'ad-1', campaign: 'Winter' }],
      hasMore: false,
    });
    await expect(lists.adsOf(CALLER.scope, '51')).rejects.toMatchObject({ code: C.PRODUCT_NOT_FOUND });
  });
});

describe('a product with more ads than are listed', () => {
  const adsNamed = (count: number) =>
    Array.from({ length: count }, (_, at) => ({ adId: `ad-${String(at)}`, campaign: null }));

  it('lists the first of them and says that there are more, and takes spend on any', async () => {
    const { ads, record, adSpends, ports } = desk();
    ads.set('50', adsNamed(ADS_LISTED_MAX + 1));

    const listed = await new CostListsService(ports).adsOf(CALLER.scope, '50');
    await record({
      currency: 'DZD',
      walletId: null,
      storeId: '5',
      productId: '50',
      adId: `ad-${String(ADS_LISTED_MAX)}`,
    });

    expect([listed.rows.length, listed.hasMore]).toEqual([ADS_LISTED_MAX, true]);
    expect(adSpends).toHaveLength(1);
  });
});

describe('correcting a booked amount', () => {
  it('moves the wallet by the difference now, and takes no more off than stands', async () => {
    const { record, setRate, correct, corrections, wallets, walletId } = desk();
    await setRate('2027-01-01');
    const id = await record();

    const first = await correct(id, 10_000);
    await correct(id, 0);

    expect(corrections.map(({ amount }) => amount)).toEqual([-50, -10_000]);
    expect(wallets.balanceOf(walletId)).toBe(0n);
    expect(wallets.entries[1]).toMatchObject({
      ...{ type: 'ad-spend-correction', amount: 50, groupId: first.operation?.id, occurredAt: NOW },
      note: 'typed wrong',
    });
  });

  it('writes nothing when the amount is already right, or for a request sent twice', async () => {
    const { record, correct, corrections, told } = desk();
    const id = await record({ currency: 'DZD', walletId: null });
    const request = newRequest();

    expect((await correct(id, 10_050)).operation).toBeNull();
    const [first, again] = [await correct(id, 5, request), await correct(id, 5, request)];

    expect(again.operation?.id).toBe(first.operation?.id);
    expect(corrections).toHaveLength(1);
    expect(told).toEqual([{ kind: 'ad-spend', aboutId: id, correctionId: first.operation?.id }]);
  });

  it('may cost more than was booked', async () => {
    const { record, setRate, correct, wallets, walletId } = desk();
    await setRate('2027-01-01');

    await correct(await record(), 11_050);

    expect(wallets.balanceOf(walletId)).toBe(-11_050n);
  });

  it('names an archived wallet and leaves the amount as it was', async () => {
    const { record, setRate, correct, wallets, walletId } = desk();
    await setRate('2027-01-01');
    const id = await record();
    await wallets.ports.wallets.change(CALLER.scope, walletId, { archivedAt: NOW });

    await expect(correct(id, 0)).rejects.toMatchObject({
      ...{ code: C.WALLET_ARCHIVED, details: { wallet: { id: walletId, name: `W${walletId}` } } },
    });
  });
});

describe('setting an exchange rate', () => {
  it('needs the right to correct for a past day, unless it is the first of its currency', async () => {
    const { setRate, told } = desk();
    const asked: (readonly CostRight[])[] = [];

    for (const day of ['2026-12-01', '2026-12-01', '2027-01-15', '2027-02-01']) await setRate(day, asked);

    expect(asked).toEqual([['edit', 'correct'], ['correct'], ['edit'], ['edit']]);
    expect(told).toMatchObject([{ currency: 'USD', validFrom: '2026-12-01' }]);
  });

  it('needs the right to correct for a past day as soon as money was spent in the currency (ruling 55)', async () => {
    const { adSpends, spent, setRate } = desk();
    const asked: (readonly CostRight[])[] = [];
    adSpends.push({ ...spent, id: '1' });

    await setRate('2026-12-01', asked);

    expect(asked).toEqual([['correct']]);
  });

  it.each([
    ['the first rate of its currency', [], '2027-01-10', ['edit', 'correct']],
    ['a day before the first rate', ['2027-01-12'], '2027-01-10', ['correct']],
    ['today, with a rate from tomorrow on', ['2027-01-16'], '2027-01-15', ['edit']],
  ])('ad spend without a rate says who may set it: %s', async (_case, known, spentOn, setWithAnyOf) => {
    const { record, setRate } = desk();
    for (const day of known) await setRate(day);

    await expect(record({ spentOn })).rejects.toMatchObject({ code: C.RATE_MISSING, details: { setWithAnyOf } });
  });
});

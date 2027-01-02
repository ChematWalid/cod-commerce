import { describe, expect, it } from 'vitest';
import { OTHER_BUSINESS, together } from '../../../finance/tests/fakes/money-rows';
import { financeKit } from '../../../finance/tests/integration/finance-kit';
import { returnIdOf } from '../../../inventory/tests/fakes/order-goods-rows';
import { A, B, given, line, order, PACK, refund, rent, SOLD_BEFORE } from '../fakes/view-cases';
import type { GivenRows } from '../../../order-intake/tests/integration/given-rows-kit';
import type { ViewOrder, ViewReturn } from '../fakes/view-rows';
import { figuresKit, profitsIn } from './view-figures-kit';

const kit = financeKit(1019);
const { products, wilayas, ads, report } = figuresKit(kit.sql);

interface Exchanged {
  readonly credit?: number;
  readonly came?: Partial<ViewReturn>;
  readonly original?: Partial<ViewOrder>;
}
const exchanged = ({ credit = 3_000, came = {}, original = {} }: Exchanged = {}): readonly ViewOrder[] => {
  const replaced: ViewReturn = {
    ...{ kind: 'exchange', exchangedFor: '2', units: [{ line: 1, quantity: 1 }], went: { [A]: { restocked: 1 } } },
    ...came,
  };
  const first = order([line(A, credit)], { costs: { [A]: 1_200 }, returns: [replaced], adId: 'ad-1', ...original });
  const cash = { exchangeCredit: credit };
  return [first, order([line(B, 2_000)], { delivery: 500, costs: { [B]: 800 }, exchangeOf: '1', cash })];
};
describe('an exchange of A for B', () => {
  const owed = { dues: [refund(500, '2')] };

  it.each([
    ['pays B with what was paid for A', exchanged(), owed, { outside: 0 }],
    ['does so with a credit below the price of B', exchanged({ credit: 1_000 }), {}, {}],
    [
      'does so when A was refunded before the exchange was found',
      exchanged(),
      { dues: [refund(500, '1', returnIdOf('1'))] },
      { outside: 0 },
    ],
  ])('%s', async (_case, orders, money, rest) => {
    expect(profitsIn(await products(given(orders, money)))).toEqual({ 11: 0, 12: 1_700, ...rest });
  });

  it.each([false, true])(
    'keeps what the credit paid for delivery as collected for no product, shared costs spread: %s',
    async (isSpread) => {
      const rows = given(exchanged(), owed, rent(300));
      const { collected } = await report(rows);
      const told = (await products(rows, isSpread)).map((row) => [row.key, row.collected]);

      expect(told.sort()).toEqual([
        [null, 500],
        ['11', 500],
        ['12', 2_000],
      ]);
      expect(collected).toBe(3_000);
    },
  );

  it.each(['open', 'void'] as const)('collects the same while the return of A is %s', async (state) => {
    const rows = await products(given(exchanged({ came: { state, went: {} } }), owed));

    expect(rows.map(({ key, collected, profit }) => [key, collected, profit]).sort()).toEqual([
      [null, 500, 0],
      ['11', 500, -1_200],
      ['12', 2_000, 1_700],
    ]);
  });

  it('moves nothing when A was never paid', async () => {
    const orders = exchanged({ original: { end: 'away', returns: [] } });

    expect(profitsIn(await products(given(orders)))).toEqual({ 11: 0, 12: -800 });
  });

  it('counts under the ad that brought A, and as no other order', async () => {
    expect(await ads(given(exchanged(), owed), String(B))).toMatchObject([
      { key: 'ad-1', profit: 1_700, placed: 0, delivered: 0 },
    ]);
  });

  it('bears shared costs by the cash it brought, and A by none', async () => {
    const orders = exchanged({ credit: 1_000, original: { endedAt: SOLD_BEFORE } });
    const before = profitsIn(await products(given(orders, {}, rent(3_000))));

    expect(before).toEqual({ 11: 200, 12: 1_700, outside: -3_000 });
    expect(profitsIn(await products(given(orders, {}, rent(3_000)), true))).toEqual({
      11: 200,
      12: -1_300,
      outside: 0,
    });
  });

  it('leaves shared costs where they are when only credit was used', async () => {
    const orders = exchanged({ original: { endedAt: SOLD_BEFORE } });

    expect(profitsIn(await products(given(orders, owed, rent(3_000)), true))).toMatchObject({ outside: -3_000 });
  });
});

describe('the credit of an exchange', () => {
  const C = PACK;
  const collectedIn = async (orders: readonly ViewOrder[]) =>
    Object.fromEntries((await products(given(orders))).map(({ key, collected }) => [key ?? 'none', collected]));
  const swapped = (exchangedFor: string, units: ViewReturn['units'], more: Partial<ViewReturn> = {}): ViewReturn => ({
    ...{ kind: 'exchange', exchangedFor, units, went: {}, state: 'open', ...more },
  });
  const forC = (worth: number): ViewOrder =>
    order([line(C, worth)], { exchangeOf: '1', costs: { [C]: 0 }, cash: { exchangeCredit: worth } });
  const [ONE_A, ONE_B] = [
    { line: 1, quantity: 1 },
    { line: 2, quantity: 1 },
  ];
  const twoAAndB = (...returns: readonly ViewReturn[]): ViewOrder =>
    order([line(A, 2_000, { quantity: 2 }), line(B, 1_000)], { returns });

  it('is taken from the one unit of A it replaced, and not from B', async () => {
    expect(await collectedIn([twoAAndB(swapped('2', [ONE_A])), forC(1_000)])).toEqual({
      11: 1_000,
      12: 1_000,
      13: 1_000,
    });
  });

  it('is taken from A and B by the units it replaced of each, not by those that were bought', async () => {
    expect(await collectedIn([twoAAndB(swapped('2', [ONE_A, ONE_B])), forC(2_000)])).toEqual({
      ...{ 11: 1_000, 12: 0, 13: 2_000 },
    });
  });

  it('is taken from what its latest return names, not from that of a return undone before', async () => {
    const returns = [swapped('2', [ONE_A], { state: 'reversed' }), swapped('2', [ONE_B])];

    expect(await collectedIn([twoAAndB(...returns), forC(1_000)])).toEqual({ 11: 2_000, 12: 0, 13: 1_000 });
  });

  it('goes from A to B to C along a chain, all of it under the ad and campaign that brought A', async () => {
    const chain = [
      order([line(A, 1_000)], { returns: [swapped('2', [ONE_A])], adId: 'ad-1', campaign: 'Winter' }),
      order([line(B, 1_000)], {
        ...{ exchangeOf: '1', cash: { exchangeCredit: 1_000 }, returns: [swapped('3', [ONE_A])] },
      }),
      { ...forC(1_000), exchangeOf: '2' },
    ];

    expect(await collectedIn(chain)).toEqual({ 11: 0, 12: 0, 13: 1_000 });
    expect(await ads(given(chain), String(C))).toMatchObject([
      { key: 'ad-1', campaign: 'Winter', collected: 1_000, placed: 0, delivered: 0 },
    ]);
  });

  it('is moved by no exchange, return or ad of another business, also with the same ids', async () => {
    const ours = given([{ ...twoAAndB(swapped('2', [ONE_A])), adId: 'ad-1' }, forC(1_000)]);
    const theirs = [{ ...twoAAndB(swapped('2', [ONE_B])), adId: 'ad-theirs', wilaya: '31' }, forC(700)];
    const both = together(ours, given(theirs, {}, {}, OTHER_BUSINESS));
    const reads = [products, (rows: GivenRows) => wilayas(rows, String(C)), (rows: GivenRows) => ads(rows, String(C))];

    for (const read of reads) expect(await read(both)).toEqual(await read(ours));
  });
});

describe('the campaign of an ad', () => {
  it('is the latest one its own orders came with, not that of an older order exchanged since', async () => {
    const [first, exchange] = exchanged({ original: { campaign: 'Winter' } });
    const newer = order([line(A, 1_000)], { adId: 'ad-1', campaign: 'Spring' });
    const orders = [first, newer, exchange].filter((one) => one !== undefined);
    const rows = { ...given(orders), return_record: [], return_record_item: [], goods_back: [] };

    expect(await ads(rows, String(B))).toMatchObject([{ key: 'ad-1', campaign: 'Spring' }]);
  });
});

describe('a found parcel of a cancelled exchange', () => {
  const [first, exchange] = exchanged({ original: { campaign: 'Winter' } });
  const back: ViewReturn = { kind: 'exchange', units: [{ line: 1, quantity: 1 }], went: {} };
  const found = [
    {
      ...{ ...first, lines: [line(A, 3_000)], end: 'delivered', costs: { [A]: 1_200 } },
      returns: [
        { ...back, exchangedFor: '2', state: 'void' },
        { ...back, exchangedFor: '3', went: { [A]: { restocked: 1 } } },
      ],
    },
    { ...order([line(B, 2_000)]), ...exchange, end: 'away', isCancelled: true },
    { ...order([line(B, 2_000)]), ...exchange, foundFor: '2', wilaya: '31' },
  ] as const satisfies readonly ViewOrder[];
  const rows = given(found, { dues: [refund(500, '3')] });

  it('is paid once with what was paid for A', async () => {
    expect(profitsIn(await products(rows))).toEqual({ 11: 0, 12: 1_700, outside: 0 });
  });

  it('counts once, under the ad of the first order and its own wilaya, as no order placed or delivered', async () => {
    const counted = { collected: 2_000, profit: 1_700, placed: 0, delivered: 0 };

    expect(await ads(rows, String(B))).toMatchObject([{ key: 'ad-1', campaign: 'Winter', ...counted }]);
    expect(await wilayas(rows, String(B))).toMatchObject([{ key: '31', ...counted }]);
  });
});

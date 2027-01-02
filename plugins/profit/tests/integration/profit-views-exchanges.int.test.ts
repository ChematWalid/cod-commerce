import { describe, expect, it } from 'vitest';
import { financeKit } from '../../../finance/tests/integration/finance-kit';
import { returnIdOf } from '../../../inventory/tests/fakes/order-goods-rows';
import { A, B, given, line, order, refund, rent, SOLD_BEFORE } from '../fakes/view-cases';
import type { ViewOrder, ViewReturn } from '../fakes/view-rows';
import { figuresKit, profitsIn } from './view-figures-kit';

const kit = financeKit(1019);
const { products, ads, report } = figuresKit(kit.sql);

describe('an exchange of A for B', () => {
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

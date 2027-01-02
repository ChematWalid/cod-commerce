import { describe, expect, it } from 'vitest';
import { OTHER_BUSINESS, together } from '../../../finance/tests/fakes/money-rows';
import { financeKit } from '../../../finance/tests/integration/finance-kit';
import type { GivenRows } from '../../../order-intake/tests/integration/given-rows-kit';
import { A, B, given, line, order, PACK as C, refund, SOLD_BEFORE } from '../fakes/view-cases';
import type { ViewOrder, ViewReturn } from '../fakes/view-rows';
import { figuresKit } from './view-figures-kit';

const kit = financeKit(1020);
const { products, wilayas, ads, report } = figuresKit(kit.sql);

const [EARLIER, LATER] = ['2026-12-08T10:00:00.000Z', '2026-12-15T10:00:00.000Z'];

interface SentAgain {
  readonly credit?: number;
  readonly again?: Partial<ViewOrder>;
  readonly found?: Partial<ViewOrder>;
}

const swappedFor = (exchangedFor: string, more: Partial<ViewReturn> = {}): ViewReturn => ({
  ...{ kind: 'exchange', exchangedFor, units: [{ line: 1, quantity: 1 }], went: {}, state: 'void', ...more },
});

const sentAgain = ({ credit = 3_000, again, found }: SentAgain = {}): readonly ViewOrder[] => {
  const parcel = { delivery: 500, exchangeOf: '1', cash: { exchangeCredit: credit }, costs: { [B]: 800, [C]: 800 } };
  const returns = [swappedFor('2', { state: 'processed', went: { [A]: { restocked: 1 } } }), swappedFor('3')];
  return [
    order([line(A, credit)], { costs: { [A]: 1_200 }, adId: 'ad-1', returns }),
    order([line(B, 2_000)], { ...parcel, endedAt: EARLIER, ...again }),
    order([line(C, 2_000)], { ...parcel, endedAt: LATER, foundFor: '2', wilaya: '31', ...found }),
  ];
};

const figuresIn = async (rows: GivenRows) =>
  Object.fromEntries(
    (await products(rows)).map(({ key, isOutside, collected, profit }) => [
      isOutside ? 'none' : (key ?? 'unknown'),
      [collected, profit],
    ]),
  );

describe('an exchange of A, sent again as B, whose first parcel turns up as C', () => {
  const owed = { dues: [refund(500, '2')] };

  it('takes the credit from A once, for B that was delivered first, and C only costs', async () => {
    const rows = given(sentAgain(), owed);

    expect(await figuresIn(rows)).toEqual({ 11: [500, 0], 12: [2_000, 1_700], 13: [0, -800], none: [500, 0] });
    expect(await report(rows)).toEqual({ collected: 3_000, profit: 900 });
  });

  it('leaves C the cash that was collected for it', async () => {
    const rows = given(sentAgain({ credit: 1_000 }));

    expect(await figuresIn(rows)).toEqual({ 11: [0, 0], 12: [2_000, 1_700], 13: [1_000, 700] });
    expect(await report(rows)).toEqual({ collected: 3_000, profit: 2_400 });
  });

  it.each<[string, SentAgain, object]>([
    [
      'was delivered before B, which only costs',
      { again: { endedAt: LATER }, found: { endedAt: EARLIER } },
      { 12: [0, -800] },
    ],
    ['is the only one delivered, once the delivery of B is taken back', { again: { end: 'away' } }, {}],
  ])('gives the credit to C when it %s', async (_case, parcels, ofB) => {
    const figures = await figuresIn(given(sentAgain(parcels)));

    expect(figures).toEqual({ 11: [500, 500], ...ofB, 13: [2_000, 1_700], none: [500, 0] });
  });

  it('gives the credit to the order that was sent first when both were delivered at the same moment', async () => {
    const figures = await figuresIn(given(sentAgain({ found: { endedAt: EARLIER } })));

    expect(figures).toMatchObject({ 11: [500, 500], 12: [2_000, 1_700], 13: [0, -800] });
  });

  it('takes nothing more from A in a later range than the one B was delivered in', async () => {
    const figures = await figuresIn(given(sentAgain({ again: { endedAt: SOLD_BEFORE } })));

    expect(figures).toMatchObject({ 11: [3_000, 3_000], 13: [0, -800] });
    expect(figures).not.toHaveProperty('none');
  });

  it('counts the credit once however often a parcel was found', async () => {
    const [original, again, found] = sentAgain({ again: { end: 'away' } });
    const orders = [original, again, found, { ...order([line(B, 2_000)]), ...found, endedAt: LATER, foundFor: '3' }];
    const figures = await figuresIn(given(orders.filter((one) => one !== undefined)));

    expect(figures).toMatchObject({ 11: [500, 500], none: [500, 0] });
  });

  it('is told apart by no order of another business, also with the same ids', async () => {
    const ours = given(sentAgain());
    const theirs = sentAgain({ credit: 2_500, again: { endedAt: LATER }, found: { endedAt: EARLIER } });
    const both = together(ours, given(theirs, {}, {}, OTHER_BUSINESS));

    expect(await products(both)).toEqual(await products(ours));
    for (const read of [wilayas, ads]) expect(await read(both, String(C))).toEqual(await read(ours, String(C)));
  });
});

describe('exchanges that each have a credit of their own', () => {
  const swap = (product: number, exchangeOf: string, more: Partial<ViewOrder> = {}): ViewOrder =>
    order([line(product, 1_000)], { exchangeOf, cash: { exchangeCredit: 1_000 }, ...more });
  const collectedIn = async (rows: GivenRows) =>
    Object.fromEntries((await products(rows)).map(({ key, collected }) => [key ?? 'none', collected]));

  it('all move it along a chain from A to B to C', async () => {
    const chain = [
      order([line(A, 1_000)], { returns: [swappedFor('2')] }),
      swap(B, '1', { returns: [swappedFor('3')] }),
      swap(C, '2'),
    ];

    expect(await collectedIn(given(chain))).toEqual({ 11: 0, 12: 0, 13: 1_000 });
  });

  it('all take it from the one order they were made for, also when another business sent the same ids again', async () => {
    const original = order([line(A, 2_000, { quantity: 2 })], { returns: [swappedFor('2'), swappedFor('3')] });
    const ours = given([original, swap(B, '1'), swap(C, '1')]);

    expect(await collectedIn(together(ours, given(sentAgain(), {}, {}, OTHER_BUSINESS)))).toEqual({
      11: 0,
      12: 1_000,
      13: 1_000,
    });
  });
});

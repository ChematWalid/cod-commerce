import {
  COD_ORDER_STATES,
  type CodOrderState,
  SPAM_RULE_LIMITS,
  SPAM_RULE_HINTS,
  type SpamRuleDraft,
} from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { type BacktestSample, backtest } from '../../domain/rules/backtest';
import { backtestViewOf, hintsOf } from '../../domain/rules/hints';
import { countedList } from '../fakes/counted-list';

const { thinOrders, minDecided, broadShare, minMatchedForShare } = SPAM_RULE_LIMITS.quality;

const sample = (status: string, itemCount = 1, lostAt: Date | null = null): BacktestSample => ({
  customerName: 'Amine',
  address: null,
  phoneE164: '+213555000111',
  wilayaCode: '16',
  itemCount,
  deliveryType: 'home',
  attribution: null,
  formMs: 20_000,
  status,
  lostAt,
});

const big: SpamRuleDraft = {
  name: 'Big',
  enabled: true,
  action: 'spam',
  conditions: [{ field: 'quantity', op: 'gte', value: 5 }],
};

/** `count` samples of `status`, big ones when `matching`; fills the rest of a window with small, kept orders. */
const window = (spec: readonly [string, number][], total = thinOrders): BacktestSample[] => {
  const matching = spec.flatMap(([status, count]) => Array.from({ length: count }, () => sample(status, 9)));
  return [...matching, ...Array.from({ length: total - matching.length }, () => sample('Confirmed'))];
};

describe('backtest', () => {
  it('counts matched, decided and kept; pending orders are not decided', () => {
    const counts = backtest(
      big,
      window([
        ['Confirmed', 2],
        ['Scheduled', 1],
        ['Cancelled', 1],
        ['Returned', 1],
        ['Pending', 4],
      ]),
    );
    expect(counts).toMatchObject({ sampleSize: thinOrders, matched: 9, decided: 5, kept: 3, skippedConditions: [] });
  });

  it('keeps an order whose parcel the carrier lost: the buyer did nothing wrong', () => {
    const lost = new Date('2026-12-27T10:00:00Z');

    const counts = backtest(big, [sample('Returned', 9, lost), sample('Returned', 9), sample('Cancelled', 9, lost)]);

    expect(counts).toMatchObject({ matched: 3, decided: 3, kept: 1 });
  });

  const OUTCOME_OF: Readonly<Record<CodOrderState, 'kept' | 'lost' | 'undecided'>> = {
    Pending: 'undecided',
    Confirmed: 'kept',
    Scheduled: 'kept',
    PartiallyShipped: 'kept',
    Shipped: 'kept',
    PartiallyDelivered: 'kept',
    Delivered: 'kept',
    Cancelled: 'lost',
    Returned: 'lost',
  };

  it.each(COD_ORDER_STATES.map((state) => [state, OUTCOME_OF[state]] as const))(
    'reads a matched %s order as %s: moving forward never stops an order counting as kept',
    (state, outcome) => {
      // Act
      const counts = backtest(big, window([[state, 1]]));

      // Assert
      expect(counts.decided).toBe(outcome === 'undecided' ? 0 : 1);
      expect(counts.kept).toBe(outcome === 'kept' ? 1 : 0);
    },
  );

  it('drops conditions that cannot be replayed, lists them by index and judges by the others', () => {
    const draft: SpamRuleDraft = {
      ...big,
      conditions: [
        { field: 'device_orders', op: 'gte', value: { count: 3, window: '1h' } },
        { field: 'quantity', op: 'gte', value: 5 },
        { field: 'app', op: 'in_list', value: ['tiktok'] },
      ],
    };
    const counts = backtest(draft, window([['Confirmed', 2]]));
    expect(counts.skippedConditions).toEqual([0, 2]);
    expect(counts.matched).toBe(2);
  });

  it('matches nothing when no condition can be replayed', () => {
    const draft: SpamRuleDraft = { ...big, conditions: [{ field: 'app', op: 'in_list', value: ['tiktok'] }] };
    expect(backtest(draft, window([['Confirmed', 3]]))).toMatchObject({ matched: 0, skippedConditions: [0] });
  });

  it('reads a form that saw no input (formMs 0) as filled in 0 seconds, and one without timing as unknown (D4611)', () => {
    // Arrange
    const fast: SpamRuleDraft = { ...big, conditions: [{ field: 'fill_time', op: 'lte', value: 3 }] };
    const orders = [
      { ...sample('Confirmed'), formMs: 0 },
      { ...sample('Confirmed'), formMs: null },
    ];

    // Act
    const counts = backtest(fast, orders);

    // Assert
    expect(counts.matched).toBe(1);
  });

  it("prepares the draft's lists once, however many orders it replays", () => {
    // Arrange
    const readsOver = (orders: number): number => {
      const { list, reads } = countedList(['karim', 'zzz', 'yyy']);
      backtest({ ...big, conditions: [{ field: 'name', op: 'contains', value: list }] }, window([], orders));
      return reads();
    };

    // Act
    const one = readsOver(1);
    const many = readsOver(400);

    // Assert
    expect(many).toBe(one);
  });
});

describe('hintsOf', () => {
  const counts = (over: Partial<Parameters<typeof hintsOf>[0]>): Parameters<typeof hintsOf>[0] => ({
    sampleSize: 100,
    matched: 10,
    decided: 10,
    kept: 0,
    skippedConditions: [],
    ...over,
  });
  const codes = (over: Partial<Parameters<typeof hintsOf>[0]>): string[] =>
    hintsOf(counts(over)).map(({ code }) => code);

  it('says only "thin" under the minimum number of orders, and not at it', () => {
    expect(codes({ sampleSize: thinOrders - 1, matched: 0 })).toEqual([SPAM_RULE_HINTS.THIN]);
    expect(codes({ sampleSize: thinOrders, matched: 0 })).toEqual([SPAM_RULE_HINTS.NONE_MATCHED]);
  });

  it('says "none-matched" when nothing matched', () => {
    expect(codes({ matched: 0, decided: 0 })).toEqual([SPAM_RULE_HINTS.NONE_MATCHED]);
  });

  it('says "too-broad" at the broad share and not under it', () => {
    expect(codes({ matched: broadShare * 100, decided: 0 })).toEqual([SPAM_RULE_HINTS.TOO_BROAD]);
    expect(codes({ matched: broadShare * 100 - 1, decided: 0 })).toEqual([]);
  });

  it('says "mostly-kept" only above four in five kept, with enough decided and matched orders', () => {
    expect(codes({ decided: 10, kept: 9 })).toEqual([SPAM_RULE_HINTS.MOSTLY_KEPT]);
    expect(codes({ decided: 10, kept: 8 })).toEqual([]);
    expect(codes({ decided: minDecided - 1, matched: 10, kept: minDecided - 1 })).toEqual([]);
    expect(codes({ decided: minDecided, matched: minDecided, kept: minDecided })).toEqual([
      SPAM_RULE_HINTS.MOSTLY_KEPT,
    ]);
  });

  it('adds "partial" first when conditions were skipped, even on thin data', () => {
    expect(codes({ skippedConditions: [1], sampleSize: 3 })).toEqual([SPAM_RULE_HINTS.PARTIAL, SPAM_RULE_HINTS.THIN]);
  });

  it('says "few-matched" with the threshold, and nothing that would give the count away, under the share minimum', () => {
    expect(hintsOf(counts({ matched: minMatchedForShare - 1, decided: 2, kept: 2 }))).toEqual([
      { code: SPAM_RULE_HINTS.FEW_MATCHED, params: { min: minMatchedForShare } },
    ]);
    expect(codes({ matched: 1, sampleSize: 3, skippedConditions: [0] })).toEqual([
      SPAM_RULE_HINTS.PARTIAL,
      SPAM_RULE_HINTS.FEW_MATCHED,
      SPAM_RULE_HINTS.THIN,
    ]);
    expect(codes({ matched: minMatchedForShare, decided: 0 })).toEqual([]);
  });

  it('carries the numbers a message names', () => {
    expect(hintsOf(counts({ matched: 50, decided: 10, kept: 9 }))).toEqual([
      { code: SPAM_RULE_HINTS.TOO_BROAD, params: { percent: 50 } },
      { code: SPAM_RULE_HINTS.MOSTLY_KEPT, params: { percent: 90, decided: 10 } },
    ]);
  });
});

describe('backtestViewOf', () => {
  it('hides the counts of 1 to minMatchedForShare - 1 matched orders, never 0 and never at the minimum (D4614)', () => {
    const view = (matched: number) =>
      backtestViewOf({ sampleSize: 40, matched, decided: matched, kept: matched, skippedConditions: [] });
    expect(view(1)).toMatchObject({ matched: null, decided: null, keptShare: null });
    expect(view(minMatchedForShare - 1)).toMatchObject({ matched: null, decided: null, keptShare: null });
    expect(view(0)).toMatchObject({ matched: 0, decided: 0, keptShare: null });
    expect(view(minMatchedForShare)).toMatchObject({ matched: minMatchedForShare, keptShare: 1 });
  });

  it('has no kept share when nothing is decided', () => {
    expect(
      backtestViewOf({ sampleSize: 40, matched: 2, decided: 0, kept: 0, skippedConditions: [] }).keptShare,
    ).toBeNull();
    expect(backtestViewOf({ sampleSize: 40, matched: 4, decided: 4, kept: 1, skippedConditions: [] }).keptShare).toBe(
      0.25,
    );
  });
});

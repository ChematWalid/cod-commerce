import { describe, expect, it } from 'vitest';
import { type CodOrderCounterRow, excludedStatesOf, tabCountsOf, tabStatesOf } from '../../domain/cod-order-counts';
import { COD_ORDER_STATUSES } from '../../domain/constants';

const CAP = 1000;
const ROWS: CodOrderCounterRow[] = [
  { status: 'Pending', count: 4 },
  { status: 'Pending', count: 3 },
  { status: 'Scheduled', count: 2 },
  { status: 'Confirmed', count: 5 },
  { status: 'Cancelled', count: 6 },
  { status: 'Delivered', count: 1 },
];

describe('the order tab counts', () => {
  it('sums the counter rows per tab, all over every status', () => {
    // Act
    const counts = tabCountsOf(ROWS, [], {}, CAP);

    // Assert
    expect(counts).toEqual({
      all: { count: 21, capped: false },
      'to-confirm': { count: 7, capped: false },
      callbacks: { count: 2, capped: false },
      ready: { count: 5, capped: false },
    });
  });

  it('leaves the excluded statuses out of every tab, all included', () => {
    // Act
    const counts = tabCountsOf(ROWS, ['Cancelled', 'Pending'], {}, CAP);

    // Assert
    expect(counts.all).toEqual({ count: 8, capped: false });
    expect(counts['to-confirm']).toEqual({ count: 0, capped: false });
    expect(counts.ready).toEqual({ count: 5, capped: false });
  });

  it('adds the bounded count and marks a tab capped only above the cap', () => {
    // Act
    const counts = tabCountsOf(ROWS, [], { all: CAP + 1, 'to-confirm': CAP, ready: 3 }, CAP);

    // Assert
    expect(counts.all).toEqual({ count: 21 + CAP, capped: true });
    expect(counts['to-confirm']).toEqual({ count: 7 + CAP, capped: false });
    expect(counts.callbacks).toEqual({ count: 2, capped: false });
    expect(counts.ready).toEqual({ count: 8, capped: false });
  });

  it('counts every status for all and the tab states for the others, less the excluded ones', () => {
    // Act / Assert
    expect(tabStatesOf('all', [])).toEqual([...COD_ORDER_STATUSES]);
    expect(tabStatesOf('all', ['Cancelled'])).not.toContain('Cancelled');
    expect(tabStatesOf('callbacks', [])).toEqual(['Scheduled']);
    expect(tabStatesOf('ready', ['Confirmed'])).toEqual([]);
  });

  it('reads excluded API statuses as every state they cover', () => {
    // Act / Assert
    expect(excludedStatesOf()).toEqual([]);
    expect(excludedStatesOf(['canceled', 'delivered'])).toEqual(
      expect.arrayContaining(['Cancelled', 'Delivered', 'PartiallyDelivered']),
    );
    expect(excludedStatesOf(['pending'])).toEqual(['Pending']);
  });
});

import { isolateLtr, MOVE_CONFLICT_CODE, ORDER_BULK_MAX, RETURN_ERROR_CODES as C, type ReturnRow } from '@cod/shared';
import { describe, expect, it, vi } from 'vitest';
import { createBeeper } from '../../dashboard/model/beep';
import { ReturnsApiError } from '../../dashboard/model/errors';
import { type Burst, keyed, NO_BURST } from '../../dashboard/model/scan-burst';
import {
  missOf,
  pendingIds,
  reportOf,
  type ScanList,
  scannedInto,
  settled,
  without,
  withoutDone,
} from '../../dashboard/model/scan-list';

const rowOf = (id: number): ReturnRow => ({ id: String(id), orderNumber: `#${String(id)}` }) as ReturnRow;
const listOf = (count: number): ScanList =>
  scannedInto(
    [],
    Array.from({ length: count }, (_, id) => rowOf(id)),
  ).list;
const idsOf = (list: ScanList) => list.map(({ row }) => row.id);

describe('the scanned returns', () => {
  it('keeps one row per return however often its code is scanned', () => {
    // Arrange
    const once = scannedInto([], [rowOf(1)]).list;

    // Act
    const again = scannedInto(once, [rowOf(1)]);

    // Assert
    expect([idsOf(again.list), again.added, again.isFull]).toEqual([['1'], [], false]);
  });

  it('puts the latest first', () => {
    expect(idsOf(scannedInto(listOf(1), [rowOf(7)]).list)).toEqual(['7', '0']);
  });

  it('refuses the row one past what a bulk takes', () => {
    // Arrange
    const full = listOf(ORDER_BULK_MAX);

    // Act
    const next = scannedInto(full, [rowOf(ORDER_BULK_MAX)]);

    // Assert
    expect([next.list.length, next.added, next.isFull]).toEqual([ORDER_BULK_MAX, [], true]);
  });

  it('merges a bulk answer by id and offers again only what another try can get past', () => {
    // Arrange
    const list = listOf(5);

    // Act
    const next = settled(list, [
      { id: '0', status: 'done' },
      { id: '1', status: 'failed', code: C.ALREADY_PROCESSED },
      { id: '2', status: 'failed', code: C.INTERNAL },
      { id: '3', status: 'failed', code: MOVE_CONFLICT_CODE },
    ]);

    // Assert
    expect(idsOf(next)).toEqual(idsOf(list));
    expect(pendingIds(next)).toEqual(['2', '3', '4']);
    expect(idsOf(withoutDone(next))).not.toContain('0');
    expect(idsOf(without(next, '4'))).not.toContain('4');
  });
});

describe('what a scan says', () => {
  const values = { number: isolateLtr('#1') };

  it('names the order it added, or that it was there already', () => {
    const first = scannedInto([], [rowOf(1)]);

    expect(reportOf([rowOf(1)], first)).toEqual({ tone: 'hit', id: 'returns.scan-added', values });
    expect(reportOf([rowOf(1)], scannedInto(first.list, [rowOf(1)]))).toEqual({
      tone: 'miss',
      id: 'returns.scan-duplicate',
      values,
    });
  });

  it('says the list is full', () => {
    const scanned = scannedInto(listOf(ORDER_BULK_MAX), [rowOf(ORDER_BULK_MAX)]);

    expect(reportOf([rowOf(ORDER_BULK_MAX)], scanned).id).toBe('returns.scan-full');
  });

  it.each([
    [new ReturnsApiError(404, C.NOT_FOUND), 'returns.scan-not-found'],
    [new ReturnsApiError(409, C.ALREADY_PROCESSED), 'returns.code-already-processed'],
    [new ReturnsApiError(409, C.NOTHING_WAITING), 'returns.code-nothing-waiting'],
    [new TypeError('offline'), 'returns.error-offline'],
  ])('gives the reason of a miss: %s', (error, id) => {
    expect(missOf(error)).toEqual({ tone: 'miss', id });
  });
});

describe('the beep', () => {
  const audio = () => {
    const notes: number[] = [];
    const oscillator = () => {
      const node = { frequency: { value: 0 }, connect: vi.fn(), stop: vi.fn(), start: () => {} };
      node.start = () => void notes.push(node.frequency.value);
      return node;
    };
    const context = {
      currentTime: 0,
      destination: {},
      resume: () => Promise.resolve(),
      createOscillator: oscillator,
      createGain: () => ({ gain: { value: 0 }, connect: vi.fn() }),
    };
    return { notes, context };
  };

  it('sounds one high note for a hit and two low ones for a miss, from one context', () => {
    // Arrange
    const { notes, context } = audio();
    const make = vi.fn(() => context);
    const beep = createBeeper(make);

    // Act
    beep('hit');
    beep('miss');

    // Assert
    expect([notes, make.mock.calls.length]).toEqual([[880, 220, 220], 1]);
  });

  it('stays silent where there is no audio', () => {
    const beep = createBeeper(() => {
      throw new Error('no audio');
    });

    expect(() => {
      beep('miss');
    }).not.toThrow();
  });
});

describe('a scan typed elsewhere than the scan field', () => {
  const codesOf = (keys: string[], everyMs: number, isInField: boolean): string[] => {
    let burst: Burst = NO_BURST;
    return keys.flatMap((key, index) => {
      const step = keyed(burst, { key, at: 1000 + index * everyMs, isInField });
      burst = step.burst;
      return step.code ?? [];
    });
  };
  const scan = ['#', 'Shift', '1', '2', 'Enter'];

  it('is heard at a scanner’s pace, in a field or not', () => {
    expect([codesOf(scan, 10, true), codesOf(scan, 10, false)]).toEqual([['#12'], ['#12']]);
  });

  it('is not taken from a person typing in a field', () => {
    expect(codesOf(scan, 120, true)).toEqual([]);
  });

  it('leaves Enter alone when too little came before it to be a code', () => {
    expect(codesOf(['1', '2', 'Enter'], 10, false)).toEqual([]);
  });
});

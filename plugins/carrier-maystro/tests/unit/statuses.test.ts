import { describe, expect, it } from 'vitest';
import { eventsOf, STATUS_TABLE } from '../../domain/statuses';

const at = (hour: number, status: number) => ({
  status,
  created_at: `2026-12-01T${String(hour).padStart(2, '0')}:00:00+01:00`,
});
const statusesOf = (...codes: number[]) =>
  eventsOf(
    'T1',
    codes.map((code, index) => at(index + 1, code)),
  ).map(({ status }) => status);

describe('the status table', () => {
  it('lists the 18 documented codes once each', () => {
    // Act
    const codes = STATUS_TABLE.map(({ code }) => code);

    // Assert
    expect(codes).toEqual([4, 5, 6, 8, 9, 10, 11, 12, 15, 22, 31, 32, 41, 42, 50, 51, 52, 53]);
  });

  it('says delivered and returned, which move money and stock, for one code each', () => {
    // Act
    const codesOf = (wanted: string) => STATUS_TABLE.filter(({ status }) => status === wanted).map(({ code }) => code);

    // Assert
    expect([codesOf('delivered'), codesOf('returned')]).toEqual([[41], [52]]);
  });

  it.each([11, 12, 22, 53, 55])('maps %i, whose meaning is not documented, to nothing', (code) => {
    expect(statusesOf(code)).toEqual([null]);
  });
});

describe('eventsOf', () => {
  it('dates each change, and names it as the documentation does', () => {
    // Act
    const events = eventsOf('T1', [at(9, 41), at(10, 99)]);

    // Assert
    expect(events).toEqual([
      {
        trackingNumber: 'T1',
        status: 'delivered',
        rawStatus: 'DELIVERED',
        occurredAt: '2026-12-01T08:00:00.000Z',
        eventKey: '2026-12-01T09:00:00+01:00|41',
      },
      {
        trackingNumber: 'T1',
        status: null,
        rawStatus: '99',
        occurredAt: '2026-12-01T09:00:00.000Z',
        eventKey: '2026-12-01T10:00:00+01:00|99',
      },
    ]);
  });

  it('takes an abort before the parcel went out for a cancel, which brings no goods back', () => {
    expect(statusesOf(4, 50)).toEqual(['to-desk', null]);
  });

  it.each<[string, number[], boolean[]]>([
    ['a cancel that ends the history', [4, 50], [false, true]],
    ['a cancel the order went on after', [4, 50, 5], [false, false, false]],
    ['an abort on the road, whose goods still come back', [31, 50], [false, false]],
    ['an abort of an order collected but never out', [4, 9, 15, 50], [false, false, false, false]],
    ['an abort after a status nobody documents', [4, 99, 50], [false, false, false]],
  ])('says whether the parcel is over for %s', (_name, codes, expected) => {
    // Act
    const events = eventsOf(
      'T1',
      codes.map((code, index) => at(index + 1, code)),
    );

    // Assert
    expect(events.map(({ isGone }) => isGone === true)).toEqual(expected);
  });

  it('takes an abort after the parcel went out for goods on their way back', () => {
    expect(statusesOf(31, 32, 50, 51, 52)).toEqual([
      'out-for-delivery',
      'suspended',
      'returning',
      'returning',
      'returned',
    ]);
  });

  it('reads an abort by the time of the changes, not by their place in the answer', () => {
    // Act
    const events = eventsOf('T1', [at(5, 50), at(3, 31), at(1, 4)]);

    // Assert
    expect(events.map(({ rawStatus, status }) => [rawStatus, status])).toEqual([
      ['CREATED', 'to-desk'],
      ['SHIPPED', 'out-for-delivery'],
      ['ABORTED', 'returning'],
    ]);
  });
});

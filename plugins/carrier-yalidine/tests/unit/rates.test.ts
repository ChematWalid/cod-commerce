import { describe, expect, it } from 'vitest';
import type { FeesAnswer } from '../../domain/answers';
import { ratesOf } from '../../domain/rates';
import { PROVINCES } from '../fixtures/places';

type Row = [name: string, home: unknown, desk: unknown];

const fees = (tables: Record<number, Row[]>): Map<number, FeesAnswer> =>
  new Map(
    Object.entries(tables).map(([id, rows]) => [
      Number(id),
      {
        per_commune: Object.fromEntries(
          rows.map(([commune_name, express_home, express_desk], index) => [
            String(index),
            { commune_name, express_home, express_desk },
          ]),
        ),
      },
    ]),
  );

describe('ratesOf', () => {
  it("prices a wilaya at its communes' highest, and each commune by itself", () => {
    // Act
    const read = ratesOf(
      fees({
        16: [
          ['Alger-Centre', 400, 250],
          ['Bab Ezzouar', 450, 200],
        ],
      }),
      PROVINCES,
    );

    // Assert
    expect(read).toEqual({
      rates: [
        { provinceCode: '16', codeOns: null, home: 450, desk: 250 },
        { provinceCode: '16', codeOns: 1601, home: 400, desk: 250 },
        { provinceCode: '16', codeOns: 1630, home: 450, desk: 200 },
      ],
      unmatched: 0,
      unreadable: 0,
    });
  });

  it("gives a mode a commune lacks the wilaya's price, and leaves out a commune with neither", () => {
    // Act
    const { rates, unreadable } = ratesOf(
      fees({
        6: [
          ['Bejaia', 700, 400],
          ['Ait-Rzine', 800, null],
        ],
        16: [
          ['Alger-Centre', 400, null],
          ['Bab Ezzouar', null, null],
        ],
      }),
      PROVINCES,
    );

    // Assert
    expect(rates).toEqual([
      { provinceCode: '06', codeOns: null, home: 800, desk: 400 },
      { provinceCode: '06', codeOns: 601, home: 700, desk: 400 },
      { provinceCode: '06', codeOns: 640, home: 800, desk: 400 },
      { provinceCode: '16', codeOns: null, home: 400, desk: 400 },
      { provinceCode: '16', codeOns: 1601, home: 400, desk: 400 },
    ]);
    expect(unreadable).toBe(0);
  });

  it('prices nothing of a wilaya without a home price', () => {
    expect(ratesOf(fees({ 28: [["M'Sila", null, 300]] }), PROVINCES).rates).toEqual([]);
  });

  it.each([0, -5, 4.5, '450', undefined, 10_000_000_000])('counts %j as unreadable, never as a price', (bad) => {
    // Act
    const { rates, unreadable } = ratesOf(
      fees({
        6: [
          ['Bejaia', 700, 400],
          ['Ait-Rzine', bad, 300],
        ],
      }),
      PROVINCES,
    );

    // Assert
    expect(unreadable).toBe(1);
    expect(rates.find(({ codeOns }) => codeOns === 640)).toMatchObject({ home: 700, desk: 300 });
  });

  it('counts a commune it does not find, or finds twice, and skips it', () => {
    // Act
    const { rates, unmatched } = ratesOf(
      fees({
        16: [
          ['Bab Ezzouar', 450, 200],
          ['Bab-Ezzouar', 500, 200],
        ],
        6: [['Bejaia', 700, 400]],
      }),
      PROVINCES,
    );

    // Assert
    expect(unmatched).toBe(3);
    expect(rates.map(({ codeOns }) => codeOns)).toEqual([null, 601]);
  });

  it('prices a moved commune under its present wilaya of ours, each place once', () => {
    // Act
    const { rates } = ratesOf(
      fees({
        28: [
          ['Msila', 600, 300],
          ['Bou Saada', 900, 500],
        ],
      }),
      PROVINCES,
    );

    // Assert
    expect(rates).toEqual([
      { provinceCode: '28', codeOns: null, home: 600, desk: 300 },
      { provinceCode: '28', codeOns: 2801, home: 600, desk: 300 },
      { provinceCode: '68', codeOns: null, home: 900, desk: 500 },
      { provinceCode: '68', codeOns: 2820, home: 900, desk: 500 },
    ]);
  });
});

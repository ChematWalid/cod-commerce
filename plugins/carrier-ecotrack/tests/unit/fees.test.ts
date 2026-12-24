import { describe, expect, it } from 'vitest';
import { feesAnswer } from '../../domain/answers';
import { ratesOf } from '../../domain/fees';
import { PROVINCES, provinceOf, townOf } from '../../../carriers/tests/fixtures/adapter-kit/places';

type Row = [wilaya_id: number, tarif: unknown, tarif_stopdesk: unknown];

const fees = (...rows: Row[]) =>
  feesAnswer.parse({
    livraison: rows.map(([wilaya_id, tarif, tarif_stopdesk]) => ({ wilaya_id, tarif, tarif_stopdesk })),
  });

describe('ratesOf', () => {
  it('prices each wilaya once, and a new one as the wilaya its communes came from', () => {
    // Act
    const read = ratesOf(fees([16, '400', '250'], [28, '600.00', 300]), PROVINCES);

    // Assert
    expect(read).toEqual({
      rates: [
        { provinceCode: '16', codeOns: null, home: 400, desk: 250 },
        { provinceCode: '28', codeOns: null, home: 600, desk: 300 },
        { provinceCode: '68', codeOns: null, home: 600, desk: 300 },
      ],
      unreadable: 0,
    });
  });

  it('prices a new wilaya at its highest, with a row for each commune billed otherwise', () => {
    // Arrange
    const mixed = provinceOf('68', 'Bou Saâda', [
      townOf('68', 2820, 'Bou Saâda'),
      townOf('68', 1701, 'Synthetic one'),
      townOf('68', 1702, 'Synthetic two'),
    ]);

    // Act
    const { rates } = ratesOf(fees([28, '600', '500'], [17, '900', '400']), [mixed]);

    // Assert
    expect(rates).toEqual([
      { provinceCode: '68', codeOns: null, home: 900, desk: 500 },
      { provinceCode: '68', codeOns: 2820, home: 600, desk: 500 },
      { provinceCode: '68', codeOns: 1701, home: 900, desk: 400 },
      { provinceCode: '68', codeOns: 1702, home: 900, desk: 400 },
    ]);
  });

  it('prefers the present wilaya of a commune when the carrier lists it', () => {
    // Act
    const { rates } = ratesOf(fees([28, '600', '300'], [68, '700', '350']), PROVINCES);

    // Assert
    expect(rates.at(-1)).toEqual({ provinceCode: '68', codeOns: null, home: 700, desk: 350 });
  });

  it.each(['0', '0.00', 0, null, ''])(
    'takes a desk price of %j for not offered, and gives the price of a home',
    (none) => {
      // Act
      const read = ratesOf(fees([16, '400', none]), PROVINCES);

      // Assert
      expect(read).toEqual({ rates: [{ provinceCode: '16', codeOns: null, home: 400, desk: 400 }], unreadable: 0 });
    },
  );

  it.each(['0', null])('prices nothing of a wilaya whose home price is %j', (none) => {
    expect(ratesOf(fees([16, none, '250']), PROVINCES)).toEqual({ rates: [], unreadable: 0 });
  });

  it.each(['-5', '450.50', '1e3', 'gratuit', '100001', 4.5, {}, undefined])(
    'counts %j as unreadable, never as a price',
    (bad) => {
      expect(ratesOf(fees([16, bad, '250']), PROVINCES)).toEqual({ rates: [], unreadable: 1 });
    },
  );

  it('prices nothing of a wilaya the carrier does not serve', () => {
    expect(ratesOf(fees(), PROVINCES)).toEqual({ rates: [], unreadable: 0 });
  });
});

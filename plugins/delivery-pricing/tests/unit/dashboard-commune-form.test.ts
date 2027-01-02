import { describe, expect, it } from 'vitest';
import {
  communeEditorKeyOf,
  communeInputOf,
  communeOverridden,
  communePanelOf,
  communeRowsOf,
  communesSwitchedOn,
  effectiveSwitchOf,
  fallbackPriceOf,
  withCommune,
  withCommuneReset,
} from '../../dashboard/model/commune-form';
import { townNameOf, wilayaNameOf } from '../../dashboard/model/place-names';
import { findPlatformDefaultId } from '../../dashboard/model/template';
import { mergeCommuneRow } from '../../domain/override-rules';
import { communeRateView } from '../../domain/rate-view';
import { communeRateOf, townOf } from '../support/dashboard-fixtures';

describe('commune rows of a wilaya (D3125)', () => {
  it('lists every commune of the wilaya, with the override typed only where one is stored', () => {
    // Arrange
    const towns = [townOf(1601, '16'), townOf(1602, '16'), townOf(1603, '16', false)];
    const stored = [
      communeRateOf(1601, '16', {
        homePrice: 550,
        homeSet: true,
        baseHomePrice: 500,
        deskPrice: 300,
        baseDeskPrice: 300,
      }),
      communeRateOf(1602, '16', { homePrice: 620, homeSet: true, deliveryEnabled: false }),
    ];

    // Act
    const rows = communeRowsOf(towns, stored);

    // Assert
    expect(rows.map((row) => row.codeOns)).toEqual([1601, 1602, 1603]);
    expect(rows[0]).toMatchObject({ homePrice: '550', deskPrice: '', baseHomePrice: 500, baseDeskPrice: 300 });
    expect(rows[1]).toMatchObject({ homePrice: '620', deliveryEnabled: false });
    expect(rows[2]).toMatchObject({ homePrice: '', deliveryEnabled: null, isStopdesk: false });
    expect(rows.map(communeOverridden)).toEqual([true, true, false]);
  });

  it('falls back to the commune base, then the wilaya, and inherits a switch the commune leaves unset', () => {
    // Act
    const fallbacks = [
      fallbackPriceOf(500, { price: '700', isSet: false }),
      fallbackPriceOf(null, { price: '700', isSet: false }),
      fallbackPriceOf(500, { price: '700', isSet: true }),
    ];
    const switches = [effectiveSwitchOf(null, true), effectiveSwitchOf(false, true), effectiveSwitchOf(true, false)];

    // Assert
    expect(fallbacks).toEqual(['500', '700', '700']);
    expect(switches).toEqual([true, false, true]);
  });

  it('saves an unedited panel as stored, whether a price is an override at its base or only the carrier base', () => {
    // Arrange
    const none = { overrideHome: null, overrideDesk: null, deliveryEnabled: null, deskEnabled: null };
    const wilaya = { provinceCode: '16' as const, baseHome: 500, baseDesk: 400, ...none, overrideHome: 500 };
    const stored = [
      { ...none, codeOns: 1601, provinceCode: '16' as const, baseHome: 450, baseDesk: 300, overrideHome: 450 },
      { ...none, codeOns: 1602, provinceCode: '16' as const, baseHome: 700, baseDesk: 350 },
    ];
    const views = stored.map((row) => communeRateView(row, { ...wilaya, deliveryEnabled: true, deskEnabled: true }));

    // Act
    const rows = communeRowsOf([townOf(1601, '16'), townOf(1602, '16')], views);
    const submit = communeInputOf('16', rows);

    // Assert
    const saved = submit.ok ? submit.input.rows.map((edit, index) => mergeCommuneRow(stored[index], '16', edit)) : [];
    expect(rows.map((row) => row.homePrice)).toEqual(['450', '']);
    expect(fallbackPriceOf(rows[1]?.baseHomePrice ?? null, { price: '500', isSet: true })).toBe('500');
    expect(saved).toEqual(stored);
  });

  it('edits one commune and resets it to inherit everything', () => {
    // Arrange
    const rows = communeRowsOf([townOf(1601, '16'), townOf(1602, '16')], []);

    // Act
    const edited = withCommune(rows, 1602, { homePrice: '900', deskEnabled: false });
    const reset = withCommuneReset(edited, 1602);

    // Assert
    expect(edited[1]).toMatchObject({ homePrice: '900', deskEnabled: false });
    expect(edited[0]).toEqual(rows[0]);
    expect(reset.map(communeOverridden)).toEqual([false, false]);
  });

  it('sends every commune, a blank price as null (cleared), and names a broken price', () => {
    // Arrange
    const rows = withCommune(communeRowsOf([townOf(1601, '16'), townOf(1602, '16')], []), 1601, {
      homePrice: ' 650 ',
      deliveryEnabled: true,
    });

    // Act
    const submit = communeInputOf('16', rows);
    const broken = communeInputOf('16', withCommune(rows, 1602, { deskPrice: '-3' }));

    // Assert
    expect(submit).toEqual({
      ok: true,
      input: {
        provinceCode: '16',
        rows: [
          { codeOns: 1601, homePrice: 650, deskPrice: null, deliveryEnabled: true, deskEnabled: null },
          { codeOns: 1602, homePrice: null, deskPrice: null, deliveryEnabled: null, deskEnabled: null },
        ],
      },
    });
    expect(broken).toEqual({ ok: false, errors: new Set([1602]) });
  });

  it('counts the communes of a wilaya explicitly switched on, for the warning when the wilaya goes off', () => {
    // Arrange
    const stored = [
      communeRateOf(1601, '16', { deliveryEnabled: true }),
      communeRateOf(1602, '16', { deliveryEnabled: false }),
      communeRateOf(1603, '16'),
      communeRateOf(3101, '31', { deliveryEnabled: true }),
    ];

    // Act
    const count = communesSwitchedOn(stored, '16');

    // Assert
    expect(count).toBe(1);
  });

  it('asks a new pricing option to be saved first, since commune prices need its id', () => {
    // Act
    const states = [communePanelOf(null), communePanelOf('1001')];

    // Assert
    expect(states).toEqual(['save-first', 'editable']);
  });
});

describe('the template of a new pricing option', () => {
  it('pages through the list until it finds the platform default table', async () => {
    // Arrange
    const pages = [
      { items: [{ id: '3', isPlatformDefault: false }], totalItems: 2 },
      { items: [{ id: '1', isPlatformDefault: true }], totalItems: 2 },
    ];
    const asked: number[] = [];

    // Act
    const id = await findPlatformDefaultId((skip) => {
      asked.push(skip);
      return Promise.resolve(pages[skip] ?? { items: [], totalItems: 2 });
    }, 1);

    // Assert
    expect(id).toBe('1');
    expect(asked).toEqual([0, 1]);
  });

  it('answers null when no page holds it, stopping on an empty page', async () => {
    // Act
    const id = await findPlatformDefaultId(() => Promise.resolve({ items: [], totalItems: 5 }), 1);

    // Assert
    expect(id).toBeNull();
  });
});

describe('place names in the UI language', () => {
  it('shows the Arabic name in Arabic and the Latin name otherwise', () => {
    // Arrange
    const town = { name: 'Bab El Oued', arabicName: 'باب الوادي' };

    // Act
    const names = [
      wilayaNameOf('16', 'ar'),
      wilayaNameOf('16', 'en-US'),
      townNameOf(town, 'ar'),
      townNameOf(town, 'en'),
    ];

    // Assert
    expect(names).toEqual(['الجزائر', 'Alger', 'باب الوادي', 'Bab El Oued']);
  });
});

describe('commune editor reload key', () => {
  it('changes when a bulk write changes the stored commune prices, even with the same updatedAt', () => {
    // Arrange
    const updatedAt = '2026-11-20T10:00:00.000Z';
    const before = [communeRateOf(1601, '16', { homePrice: 450, homeSet: true })];
    const after = [
      communeRateOf(1601, '16', { homePrice: 800, homeSet: true }),
      communeRateOf(1652, '16', { homePrice: 800, homeSet: true }),
    ];

    // Act
    const keys = [communeEditorKeyOf(updatedAt, before), communeEditorKeyOf(updatedAt, after)];

    // Assert
    expect(keys[0]).not.toEqual(keys[1]);
  });

  it('stays the same when nothing stored changed', () => {
    // Arrange
    const updatedAt = '2026-11-20T10:00:00.000Z';
    const rows = [communeRateOf(1601, '16', { homePrice: 450, homeSet: true })];

    // Act
    const keys = [communeEditorKeyOf(updatedAt, rows), communeEditorKeyOf(updatedAt, [...rows])];

    // Assert
    expect(keys[0]).toEqual(keys[1]);
  });
});

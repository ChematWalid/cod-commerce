import { WILAYA_CODES, type DeliveryFeeRateInput, type WilayaCode } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import type { CommuneRateRow, WilayaRateRow } from '../../domain/fee-group';
import { mergeCommuneRow, wilayaRowsOf } from '../../domain/override-rules';

const stored = (fields: Partial<CommuneRateRow> = {}): CommuneRateRow => ({
  codeOns: 1601,
  provinceCode: '16',
  baseHome: null,
  baseDesk: null,
  overrideHome: null,
  overrideDesk: null,
  deliveryEnabled: null,
  deskEnabled: null,
  ...fields,
});

const wilaya = (provinceCode: WilayaCode, fields: Partial<WilayaRateRow> = {}): WilayaRateRow => ({
  provinceCode,
  baseHome: 500,
  baseDesk: 400,
  overrideHome: null,
  overrideDesk: null,
  deliveryEnabled: true,
  deskEnabled: true,
  ...fields,
});

const typed = (fields: Partial<{ homePrice: number | null; deskPrice: number | null }> = {}) => ({
  codeOns: 1601,
  homePrice: null,
  deskPrice: null,
  deliveryEnabled: null,
  deskEnabled: null,
  ...fields,
});

describe('wilayaRowsOf', () => {
  it("builds the merchant's wilaya rows over each wilaya's base, keeping the switches", () => {
    // Arrange
    const rates: DeliveryFeeRateInput[] = WILAYA_CODES.map((provinceCode) => ({
      provinceCode,
      homePrice: provinceCode === '16' ? 700 : null,
      deskPrice: null,
      deliveryEnabled: provinceCode !== '01',
      deskEnabled: false,
    }));

    const storedRows = WILAYA_CODES.map((provinceCode) => wilaya(provinceCode));

    // Act
    const rows = wilayaRowsOf(rates, storedRows);

    // Assert
    expect(rows).toHaveLength(WILAYA_CODES.length);
    expect(rows.find((row) => row.provinceCode === '16')).toEqual<WilayaRateRow>({
      provinceCode: '16',
      baseHome: 500,
      baseDesk: 400,
      overrideHome: 700,
      overrideDesk: null,
      deliveryEnabled: true,
      deskEnabled: false,
    });
    expect(rows.find((row) => row.provinceCode === '01')?.deliveryEnabled).toBe(false);
  });

  it("keeps a price the merchant sets equal to the carrier's as theirs, and inherits one left empty", () => {
    // Arrange
    const rate = {
      provinceCode: '16' as const,
      homePrice: 500,
      deskPrice: null,
      deliveryEnabled: true,
      deskEnabled: true,
    };

    // Act
    const rows = wilayaRowsOf([rate], [wilaya('16', { overrideDesk: 450 })]);

    // Assert
    expect(rows).toEqual([wilaya('16', { overrideHome: 500, overrideDesk: null })]);
  });
});

describe('mergeCommuneRow', () => {
  it('writes the overrides and switches of a new commune', () => {
    // Act
    const row = mergeCommuneRow(undefined, '16', { ...typed({ homePrice: 450 }), deskEnabled: false });

    // Assert
    expect(row).toEqual(stored({ overrideHome: 450, deskEnabled: false }));
  });

  it("keeps the carrier's prices, and a price typed equal to one as the merchant's", () => {
    // Act
    const row = mergeCommuneRow(stored({ baseHome: 450, baseDesk: 300 }), '16', typed({ homePrice: 450 }));

    // Assert
    expect(row).toEqual(stored({ baseHome: 450, baseDesk: 300, overrideHome: 450 }));
  });

  it('answers null when overrides, switches and bases are all empty (the row is deleted)', () => {
    expect(mergeCommuneRow(stored({ overrideHome: 500 }), '16', typed())).toBeNull();
  });

  it('keeps a row that still holds a base after a reset', () => {
    expect(mergeCommuneRow(stored({ baseDesk: 300, overrideDesk: 350 }), '16', typed())).toEqual(
      stored({ baseDesk: 300 }),
    );
  });
});

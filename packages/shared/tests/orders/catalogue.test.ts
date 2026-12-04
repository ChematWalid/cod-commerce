import { describe, expect, it } from 'vitest';
import { STATUS_COLORS, SUGGESTED_CANCEL_REASONS } from '../../src/index';

describe('status colours', () => {
  it('lists nine unique colour names, never a hex value', () => {
    expect(STATUS_COLORS).toHaveLength(9);
    expect(new Set(STATUS_COLORS).size).toBe(9);
    for (const color of STATUS_COLORS) expect(color).toMatch(/^[a-z]+$/);
  });
});

describe('suggested cancel reasons', () => {
  it('lists the seven Arabic reasons of the reference, in order', () => {
    expect(SUGGESTED_CANCEL_REASONS.map((reason) => reason.name)).toEqual([
      'لم يرد على الهاتف',
      'غيّر رأيه',
      'سعر التوصيل مرتفع',
      'طلب وهمي / غير جاد',
      'طلب مكرر',
      'المنتج غير متوفر',
      'أخرى',
    ]);
  });

  it('asks for a note on "other" only', () => {
    expect(SUGGESTED_CANCEL_REASONS.filter((reason) => reason.askForNote).map((reason) => reason.name)).toEqual([
      'أخرى',
    ]);
  });

  it('colours every reason with a known colour name', () => {
    for (const reason of SUGGESTED_CANCEL_REASONS) expect(STATUS_COLORS).toContain(reason.color);
  });
});

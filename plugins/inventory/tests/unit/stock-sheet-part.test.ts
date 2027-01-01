import { STOCK_SHEET_PART_MAX } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { partOf } from '../../application/sheet/sheet-part';
import type { SheetReview } from '../../application/sheet/review-sheet.service';

const VARIANTS = STOCK_SHEET_PART_MAX + 50;

function twoLocationSheet(): SheetReview {
  const rows = Array.from({ length: VARIANTS * 2 }, (_, index) => ({
    row: index + 1,
    variantId: String(index % VARIANTS),
  }));
  return {
    changes: rows.map(({ row, variantId }) => ({ row: { row }, variant: { variantId } })),
    problems: [],
    unchangedRows: [],
    firstRows: new Map(rows.map(({ row, variantId }) => [row, Number(variantId) + 1])),
    keptLowQuantityCount: 0,
  } as unknown as SheetReview;
}

const variantsOf = ({ changes }: ReturnType<typeof partOf>) => new Set(changes.map(({ variant }) => variant.variantId));

describe('a part of a large stock sheet', () => {
  it('takes every row of a variant together, however far apart they are in the file', () => {
    const review = twoLocationSheet();
    const parts = [partOf(review, 0)];

    for (let next = parts[0]?.nextAfter ?? null; next !== null; next = parts.at(-1)?.nextAfter ?? null) {
      parts.push(partOf(review, next));
    }

    expect(parts.map((part) => part.changes.length === 2 * variantsOf(part).size)).not.toContain(false);
    expect(parts.reduce((sum, part) => sum + variantsOf(part).size, 0)).toBe(VARIANTS);
  });
});

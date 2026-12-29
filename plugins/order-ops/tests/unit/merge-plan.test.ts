import { MAX_LINE_QUANTITY, MAX_QUOTE_LINES } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { ORDER_OPS_ERROR_CODES as C } from '../../domain/constants';
import { lockOrderOf, type MergeSide, mergePlanOf } from '../../domain/merge/merge-plan';
import { anItem } from '../fakes/edit-fakes';

const MORNING = new Date('2026-12-01T10:00:00Z');
const EVENING = new Date('2026-12-01T20:00:00Z');

const aSide = (id: string, over: Partial<MergeSide> = {}): MergeSide => ({
  id,
  orderNumber: `#${id}`,
  storeId: '1',
  status: 'Pending',
  createdAt: MORNING,
  phoneE164: '+213555000111',
  items: [anItem('7', 1, 2_500)],
  ...over,
});

describe('merge plan (D4801, D4802)', () => {
  it("keeps the older order, whichever was clicked, and sums the newer one's cart into its own by variant", () => {
    // Arrange
    const older = aSide('20', { items: [anItem('7', 1, 2_500), anItem('8', 2, 1_000)] });
    const newer = aSide('10', { createdAt: EVENING, items: [anItem('7', 3, 2_500)] });

    // Act
    const fromNewer = mergePlanOf(newer, older);
    const fromOlder = mergePlanOf(older, newer);

    // Assert
    for (const plan of [fromNewer, fromOlder]) {
      expect([plan.kept.id, plan.merged.id]).toEqual(['20', '10']);
      expect(plan.lines).toEqual([
        { variantId: '7', quantity: 4, contents: null },
        { variantId: '8', quantity: 2, contents: null },
      ]);
      expect(plan.cancelNote).toBe('#20');
    }
  });

  it('breaks a tie of placement times by the numerically lower id, never the text order', () => {
    // Act
    const plan = mergePlanOf(aSide('10'), aSide('9'));

    // Assert
    expect(plan.kept.id).toBe('9');
  });

  it("carries the merged order's gift units as cart units and leaves its add-ons to the engine", () => {
    // Arrange
    const merged = aSide('30', {
      createdAt: EVENING,
      items: [
        anItem('7', 1, 2_500),
        anItem('7', 1, 0, { kind: 'gift', giftOfferId: '501' }),
        anItem('9', 1, 500, { kind: 'addon', addonOfferId: '502', parentVariantId: '7' }),
      ],
    });

    // Act
    const plan = mergePlanOf(aSide('29'), merged);

    // Assert
    expect(plan.lines).toEqual([{ variantId: '7', quantity: 3, contents: null }]);
  });

  it('names the kept order by id when it has no number yet', () => {
    // Act
    const plan = mergePlanOf(aSide('41', { orderNumber: null }), aSide('42', { createdAt: EVENING }));

    // Assert
    expect(plan.cancelNote).toBe('41');
  });

  it('refuses one order twice, a non-pending side, and sides that are not twins', () => {
    // Arrange
    const order = aSide('50');
    const cases: [MergeSide, MergeSide, string][] = [
      [order, order, C.ORDER_MERGE_NO_TWIN],
      [order, aSide('51', { status: 'Cancelled' }), C.ORDER_MERGE_NOT_PENDING],
      [aSide('52', { status: 'Confirmed' }), order, C.ORDER_MERGE_NOT_PENDING],
      [order, aSide('53', { storeId: '2' }), C.ORDER_MERGE_NO_TWIN],
      [order, aSide('54', { phoneE164: '+213555000222' }), C.ORDER_MERGE_NO_TWIN],
      [order, aSide('55', { items: [anItem('8', 1, 1_000)] }), C.ORDER_MERGE_NO_TWIN],
    ];

    // Act / Assert
    for (const [clicked, twin, code] of cases) {
      expect(() => mergePlanOf(clicked, twin)).toThrow(expect.objectContaining({ code }) as Error);
    }
  });

  it('refuses a summed cart over the quote bounds: one variant over the line quantity, or too many variants', () => {
    // Arrange
    const variants = (from: number, count: number) =>
      Array.from({ length: count }, (_, index) => anItem(String(from + index), 1, 100));
    const atBounds = mergePlanOf(
      aSide('60', { items: [anItem('7', 500, 100), ...variants(100, MAX_QUOTE_LINES - 2)] }),
      aSide('61', { createdAt: EVENING, items: [anItem('7', MAX_LINE_QUANTITY - 500, 100), anItem('8', 1, 100)] }),
    );
    const cases: [MergeSide, MergeSide][] = [
      [aSide('62', { items: [anItem('7', 500, 100)] }), aSide('63', { items: [anItem('7', 500, 100)] })],
      [
        aSide('64', { items: [anItem('7', 1, 100), ...variants(100, MAX_QUOTE_LINES)] }),
        aSide('65', { items: [anItem('7', 1, 100), anItem('8', 1, 100)] }),
      ],
    ];

    // Act / Assert
    expect(atBounds.lines).toHaveLength(MAX_QUOTE_LINES);
    for (const [clicked, twin] of cases) {
      expect(() => mergePlanOf(clicked, twin)).toThrow(
        expect.objectContaining({ code: C.ORDER_MERGE_TOO_LARGE }) as Error,
      );
    }
  });

  it('locks Vendure orders in ascending numeric id order', () => {
    // Arrange
    const [nine, ten] = [{ orderId: '9' }, { orderId: '10' }];

    // Act / Assert
    expect(lockOrderOf([ten, nine])).toEqual([nine, ten]);
    expect(lockOrderOf([nine, ten])).toEqual([nine, ten]);
  });
});

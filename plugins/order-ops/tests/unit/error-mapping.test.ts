import { describe, expect, it } from 'vitest';
import { withOrderOpsErrors } from '../../api/error-mapping';
import { ORDER_OPS_ERROR_CODES as C } from '../../domain/constants';
import { OrderTotalChangedError } from '../../domain/edit/errors';
import { PackRefusedError } from '../../domain/errors';

describe('the GraphQL error mapping', () => {
  it('carries a changed total’s fresh preview in the extensions, as the REST body does', async () => {
    // Arrange
    const preview = {
      before: { goods: 2_500, shipping: 600, discounts: 0, total: 3_100 },
      after: { goods: 4_500, shipping: 600, discounts: 0, total: 5_100 },
      delta: 2_000,
      drift: 0,
      lines: [],
      fields: ['items', 'total'],
    };

    // Act
    const refused = await withOrderOpsErrors(() => Promise.reject(new OrderTotalChangedError(preview))).catch(
      (error: unknown) => error as { extensions: Record<string, unknown> },
    );

    // Assert
    expect(refused.extensions).toEqual({ code: C.ORDER_TOTAL_CHANGED, preview });
  });

  it('names the refused packs and why', async () => {
    // Arrange
    const packProblems = [{ variantId: '90', reason: 'choice-needed' as const }];

    // Act
    const refused = await withOrderOpsErrors(() => Promise.reject(new PackRefusedError(packProblems))).catch(
      (error: unknown) => error as { extensions: Record<string, unknown> },
    );

    // Assert
    expect(refused.extensions).toEqual({ code: C.PACK_REFUSED, packProblems });
  });
});

import { describe, expect, it } from 'vitest';
import { withOrderOpsErrors } from '../../api/error-mapping';
import { ORDER_OPS_ERROR_CODES as C } from '../../domain/constants';
import { OrderTotalChangedError } from '../../domain/edit/errors';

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
});

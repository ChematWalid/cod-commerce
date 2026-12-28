import { describe, expect, it } from 'vitest';
import { duplicateAdminApiSchema } from '../../api/schema/duplicate';

describe('the description of a duplicate total', () => {
  it('says a refused pack keeps it from being final, as an unavailable variant does', () => {
    expect(duplicateAdminApiSchema.loc?.source.body).toContain(
      'final only when unavailableVariantIds is empty, no pack is refused and deliveryPriced is true',
    );
  });
});

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { MAX_ORDER_PACKED_PRODUCTS, MAX_ORDER_UNITS } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { withOrderOpsErrors } from '../../api/error-mapping';
import { errorMessageIdOf } from '../../dashboard/model/api-error';
import { ORDER_OPS_ERROR_CODES as C } from '../../domain/constants';
import { EditedCartRefusedError } from '../../domain/edit/errors';

const catalogueOf = (language: string): string =>
  readFileSync(join(__dirname, `../../dashboard/i18n/${language}.po`), 'utf8');

describe.each([
  ['too-many-units', C.TOO_MANY_UNITS, String(MAX_ORDER_UNITS)],
  ['too-many-products', C.TOO_MANY_PRODUCTS, String(MAX_ORDER_PACKED_PRODUCTS)],
] as const)('an order refused for %s', (reason, code, limit) => {
  it('has a refusal of its own, which carries the limit to the message', async () => {
    // Arrange
    const refusal = new EditedCartRefusedError([{ variantId: '7', reason }]);

    // Act
    const refused = await withOrderOpsErrors(() => Promise.reject(refusal)).catch((error: unknown) => error);

    // Assert
    expect(refused).toMatchObject({ extensions: { code }, variables: { max: limit } });
  });

  it.each(['en', 'ar'])('names the limit in %s in the dashboard', (language) => {
    // Act
    const entry = catalogueOf(language).split(`msgid "${code}"`)[1]?.split('msgid')[0];

    // Assert
    expect(entry).toContain(limit);
    expect(errorMessageIdOf({ code })).toBe(code);
  });
});

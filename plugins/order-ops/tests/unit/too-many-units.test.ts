import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { MAX_ORDER_UNITS } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { withOrderOpsErrors } from '../../api/error-mapping';
import ar from '../../api/i18n/ar.json';
import en from '../../api/i18n/en.json';
import { errorMessageIdOf } from '../../dashboard/model/api-error';
import { ORDER_OPS_ERROR_CODES as C } from '../../domain/constants';
import { packRefusalOf } from '../../domain/errors';

const LIMIT = String(MAX_ORDER_UNITS);
const catalogueOf = (language: string): string =>
  readFileSync(join(__dirname, `../../dashboard/i18n/${language}.po`), 'utf8');

describe('an order over the unit limit', () => {
  it('has a refusal of its own, which carries the limit to the message', async () => {
    // Arrange
    const refusal = packRefusalOf([{ variantId: '7', reason: 'too-many-units' }]);

    // Act
    const refused = await withOrderOpsErrors(() => Promise.reject(refusal)).catch((error: unknown) => error);

    // Assert
    expect(refused).toMatchObject({ extensions: { code: C.TOO_MANY_UNITS }, variables: { max: LIMIT } });
  });

  it.each([
    ['en', en],
    ['ar', ar],
  ])('names the limit in %s, on the API and in the dashboard', (language, api) => {
    // Act
    const entry = catalogueOf(language).split(`msgid "${C.TOO_MANY_UNITS}"`)[1]?.split('msgid')[0];

    // Assert
    expect(api.error['order-ops-too-many-units']).toContain('{{ max }}');
    expect(entry).toContain(LIMIT);
    expect(errorMessageIdOf({ code: C.TOO_MANY_UNITS })).toBe(C.TOO_MANY_UNITS);
  });
});

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PRICING_ERROR_CODES } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { messageKeyOf } from '../../api/error-mapping';
import { listErrorMessageId } from '../../dashboard/model/list-view';

const CODE = PRICING_ERROR_CODES.ADDON_PACK_UNSUPPORTED;
const read = (file: string): string => readFileSync(join(__dirname, '../..', file), 'utf8');

describe('the refusal of a pack as an add-on, as the merchant reads it (D6718)', () => {
  it.each([
    ['en', "A pack can't be an add-on yet. Choose a product instead."],
    ['ar', 'لا يمكن استعمال حزمة كعرض إضافي حاليًا. اختر منتجًا بدلًا منها.'],
  ])('says what to do in %s, on the API and in the dashboard', (language, message) => {
    // Act
    const { error } = JSON.parse(read(`api/i18n/${language}.json`)) as { error: Record<string, string> };

    // Assert
    expect(listErrorMessageId({ extensions: { code: CODE } })).toBe(CODE);
    expect(error[messageKeyOf(CODE).replace('error.', '')]).toBe(message);
    expect(read(`dashboard/i18n/${language}.po`)).toContain(`msgid "${CODE}"\nmsgstr "${message}"`);
  });
});

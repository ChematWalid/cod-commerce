import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CATALOG_IMPORT_JOB_ERROR_CODES } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { codeMessageId, GENERIC_ERROR_MESSAGE_ID } from '../../dashboard/model/import-errors';

const catalogue = (language: string): string =>
  readFileSync(join(__dirname, `../../dashboard/i18n/${language}.po`), 'utf8');

describe('failed job messages (#482)', () => {
  it('names the reason a job failed instead of the generic message', () => {
    // Arrange
    const codes = Object.values(CATALOG_IMPORT_JOB_ERROR_CODES);

    // Act
    const ids = codes.map(codeMessageId);

    // Assert
    expect(ids).toEqual(codes);
    expect(ids).not.toContain(GENERIC_ERROR_MESSAGE_ID);
  });

  it('has a message for every job code in Arabic and English', () => {
    for (const language of ['ar', 'en']) {
      // Arrange
      const po = catalogue(language);

      // Assert
      for (const code of Object.values(CATALOG_IMPORT_JOB_ERROR_CODES)) {
        expect(po, `${language}: ${code}`).toMatch(new RegExp(`msgid "${code}"\\nmsgstr "[^"]+"`));
      }
    }
  });
});

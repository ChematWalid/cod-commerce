import { CATALOG_IMPORT_JOB_ERROR_CODES } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { codeMessageId, GENERIC_ERROR_MESSAGE_ID } from '../../dashboard/model/import-errors';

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
});

import { CATALOG_ERROR_CODES, DomainError } from '@cod/shared';
import { HttpStatus } from '@nestjs/common';
import { Logger } from '@vendure/core';
import { describe, expect, it, vi } from 'vitest';
import { importErrorOf, restStatusOf } from '../../api/error-mapping';
import ar from '../../api/i18n/ar.json';
import en from '../../api/i18n/en.json';
import { FileTypeError } from '../../domain/errors';

/** A refusal catalog's facade throws, as the link import's create or polish receive it. */
class CatalogRefusal extends DomainError {
  constructor(readonly code: string) {
    super(code);
  }
}

describe('catalog-import error mapping (D2136, D2272)', () => {
  it("maps catalog's refusals a request-level create or polish can receive, never 500", () => {
    // Act and Assert
    expect(restStatusOf(new CatalogRefusal(CATALOG_ERROR_CODES.INVALID_INPUT))).toBe(HttpStatus.BAD_REQUEST);
    expect(restStatusOf(new CatalogRefusal(CATALOG_ERROR_CODES.PRODUCT_NOT_FOUND))).toBe(HttpStatus.NOT_FOUND);
  });

  it('logs the type and frames of what is behind a refusal, never its message', () => {
    // Arrange
    const warn = vi.spyOn(Logger, 'warn').mockImplementation(() => undefined);
    const refusal = new FileTypeError(new TypeError('cell text of a buyer'));

    // Act
    const answered = importErrorOf(refusal);

    // Assert
    expect(answered).toBe(refusal);
    expect(warn).toHaveBeenCalledOnce();
    expect(warn.mock.calls[0]?.[0]).toMatch(/^catalog-import\.file-type caused by TypeError\n\s+at /);
    expect(warn.mock.calls[0]?.[0]).not.toContain('buyer');
    warn.mockRestore();
  });

  it("leaves catalog's messages to catalog: no catalog-import catalogue redefines a catalog key", () => {
    // Arrange
    const keysOf = (catalogue: { error: Record<string, string> }): string[] => Object.keys(catalogue.error);

    // Act
    const borrowed = [...keysOf(en), ...keysOf(ar)].filter((key) => !key.startsWith('catalog-import-'));

    // Assert
    expect(borrowed).toEqual([]);
  });
});

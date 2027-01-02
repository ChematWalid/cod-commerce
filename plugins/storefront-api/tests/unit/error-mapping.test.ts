import { JsonRequiredError, StorefrontStoreRefusedError } from '@cod/plugin-tenancy';
import { REQUEST_ERROR_CODES } from '@cod/shared';
import { type ArgumentsHost, ForbiddenException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { found, StorefrontErrorFilter, StorefrontNotFoundError } from '../../api/error-mapping';

interface Written {
  status?: number;
  body?: unknown;
  ended: boolean;
}

function hostRecording(): { host: ArgumentsHost; written: Written } {
  const written: Written = { ended: false };
  const request = { url: '/store/client-events', method: 'POST', headers: { 'content-type': 'text/plain' } };
  const response = {
    status: (code: number) => {
      written.status = code;
      return {
        end: () => {
          written.ended = true;
        },
        json: (body: unknown) => {
          written.body = body;
          written.ended = true;
        },
      };
    },
  };
  const host = {
    getType: () => 'http',
    switchToHttp: () => ({ getRequest: () => request, getResponse: () => response }),
  } as unknown as ArgumentsHost;
  return { host, written };
}

describe('StorefrontErrorFilter', () => {
  it.each([
    ['not found', new StorefrontNotFoundError(), 404],
    ['a refused store', new StorefrontStoreRefusedError(), 404],
    ['an HTTP refusal', new ForbiddenException('secret detail'), 403],
    ['a server fault holding SQL', new Error('relation "storefront_product" does not exist'), 500],
  ])('answers %s with its status and an empty body', (_label, error, status) => {
    // Arrange
    const { host, written } = hostRecording();

    // Act
    new StorefrontErrorFilter().catch(error, host);

    // Assert
    expect(written).toEqual({ status, ended: true });
  });

  it('answers a write that does not say JSON with 415 and its code (D6363)', () => {
    // Arrange
    const { host, written } = hostRecording();

    // Act
    new StorefrontErrorFilter().catch(new JsonRequiredError(), host);

    // Assert
    expect(written).toMatchObject({ status: 415, body: { code: REQUEST_ERROR_CODES.JSON_REQUIRED } });
  });
});

describe('found', () => {
  it('passes a value through and turns undefined into not found', () => {
    // Act / Assert
    expect(found(0)).toBe(0);
    expect(() => {
      found(undefined);
    }).toThrow(StorefrontNotFoundError);
  });
});

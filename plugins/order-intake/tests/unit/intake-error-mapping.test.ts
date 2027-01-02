import { JsonRequiredError } from '@cod/plugin-tenancy';
import { REQUEST_ERROR_CODES } from '@cod/shared';
import { type ArgumentsHost, HttpStatus } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { IntakeErrorFilter, intakeRefusalOf } from '../../api/intake-error-mapping';
import { IntakeUnavailableError } from '../../domain/errors';
import { postgresDown } from '../support/spool-ports';

describe('the intake error mapping (D3424)', () => {
  it('answers an intake that can neither be placed nor spooled with an empty 503', () => {
    // Act
    const refusal = intakeRefusalOf(new IntakeUnavailableError('spool_unavailable'));

    // Assert
    expect(refusal).toEqual({ status: HttpStatus.SERVICE_UNAVAILABLE });
  });

  it('answers a Postgres connection fault, such as the store guard reading the store, with an empty 503', () => {
    // Act
    const refusal = intakeRefusalOf(postgresDown());

    // Assert
    expect(refusal).toEqual({ status: HttpStatus.SERVICE_UNAVAILABLE });
  });

  it('still answers any other failure with an empty 500', () => {
    // Act
    const refusal = intakeRefusalOf(new Error('boom'));

    // Assert
    expect(refusal).toEqual({ status: HttpStatus.INTERNAL_SERVER_ERROR });
  });

  it('answers a write that does not say JSON with 415 and its code (D6363)', () => {
    // Arrange
    const written: { status?: number; body?: unknown } = {};
    const request = { url: '/store/orders', method: 'POST', headers: { 'content-type': 'text/plain' } };
    const response = {
      status(status: number) {
        written.status = status;
        return this;
      },
      json(body: unknown) {
        written.body = body;
      },
    };
    const host = {
      getType: () => 'http',
      switchToHttp: () => ({ getRequest: () => request, getResponse: () => response }),
    } as unknown as ArgumentsHost;

    // Act
    new IntakeErrorFilter().catch(new JsonRequiredError(), host);

    // Assert
    expect(written).toMatchObject({
      status: HttpStatus.UNSUPPORTED_MEDIA_TYPE,
      body: { code: REQUEST_ERROR_CODES.JSON_REQUIRED },
    });
  });
});

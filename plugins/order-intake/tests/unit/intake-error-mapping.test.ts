import { HttpStatus } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { intakeRefusalOf } from '../../api/intake-error-mapping';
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
});

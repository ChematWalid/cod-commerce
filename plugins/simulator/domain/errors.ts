import { DomainError, SIMULATION_ERROR_CODES as C } from '@cod/shared';
import { MAX_STUDIES } from './constants';

export class StudyInputError extends DomainError {
  readonly code = C.INVALID_INPUT;

  constructor(readonly fields: readonly string[]) {
    super('The study input is invalid');
  }
}

export class StudyNotFoundError extends DomainError {
  readonly code = C.NOT_FOUND;

  constructor() {
    super('The business holds no such study');
  }
}

export class StudiesFullError extends DomainError {
  readonly code = C.FULL;

  constructor() {
    super(`A business keeps at most ${String(MAX_STUDIES)} studies`);
  }
}

export class StudyKeyRequiredError extends DomainError {
  readonly code = C.KEY_REQUIRED;

  constructor() {
    super('A new study needs an idempotency key');
  }
}

export class StudyKeyReusedError extends DomainError {
  readonly code = C.KEY_REUSED;

  constructor() {
    super('This idempotency key was used for another study');
  }
}

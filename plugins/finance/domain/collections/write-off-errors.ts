import { DomainError, FINANCE_ERROR_CODES as C } from '@cod/shared';

export class WriteOffNoteRequiredError extends DomainError {
  readonly code = C.WRITE_OFF_NOTE_REQUIRED;

  constructor() {
    super('A payout that writes money off or goes into no wallet needs a note');
  }
}

export class WriteOffNotAllowedError extends DomainError {
  readonly code = C.WRITE_OFF_NOT_ALLOWED;

  constructor() {
    super('This payout writes off what a carrier owes, which takes the permission to correct it');
  }
}

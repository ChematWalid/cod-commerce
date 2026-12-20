import { DomainError } from '@cod/shared';
import { DISTRIBUTION_ERROR_CODES, type DistributionErrorCode } from './constants';

/**
 * The business's stored assignment settings no longer parse (a limit tightened since they were saved). Automatic
 * assignment skips the order and the reads answer this code rather than guess the settings; a save replaces them.
 */
export class AssignmentSettingsInvalidError extends DomainError {
  readonly code = DISTRIBUTION_ERROR_CODES.SETTINGS_INVALID;

  constructor() {
    super('The stored assignment settings no longer parse');
  }
}

/** A settings or rules request distribution refuses; the code says why and maps to one HTTP status (D4417). */
export class DistributionRefusalError extends DomainError {
  constructor(readonly code: DistributionErrorCode) {
    super(`Distribution refused the request: ${code}`);
  }
}

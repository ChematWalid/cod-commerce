import { DomainError } from '@cod/shared';
import type { DistributionErrorCode } from './constants';

/**
 * The business's stored assignment settings no longer parse (a limit tightened since they were saved). Automatic
 * assignment skips the order rather than guess the settings; the merchant fixes them on the settings page.
 */
export class AssignmentSettingsInvalidError extends Error {
  constructor() {
    super('The stored assignment settings no longer parse');
    this.name = 'AssignmentSettingsInvalidError';
  }
}

/** A settings or rules request distribution refuses; the code says why and maps to one HTTP status (D4417). */
export class DistributionRefusalError extends DomainError {
  constructor(readonly code: DistributionErrorCode) {
    super(`Distribution refused the request: ${code}`);
  }
}

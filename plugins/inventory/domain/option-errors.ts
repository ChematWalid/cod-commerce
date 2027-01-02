import { DomainError, INVENTORY_ERROR_CODES as C } from '@cod/shared';

export class OptionRemovedError extends DomainError {
  readonly code = C.OPTION_REMOVED;

  constructor() {
    super('Units are only taken off an option that was removed from its product');
  }
}

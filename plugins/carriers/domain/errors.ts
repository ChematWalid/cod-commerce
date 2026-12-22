import {
  CARRIER_ACCOUNT_ERROR_CODES,
  type CarrierAccountErrorCode,
  type CarrierFieldProblemsBody,
  DomainError,
} from '@cod/shared';
import type { OrderCarrierErrorCode } from './constants';

/** A carrier account request that is refused; the code says why and maps to one HTTP status. */
export class CarrierAccountRefusalError extends DomainError {
  constructor(readonly code: CarrierAccountErrorCode) {
    super(`Carriers refused the request: ${code}`);
  }
}

/** A change of an order's carrier that is refused. */
export class OrderCarrierRefusalError extends DomainError {
  constructor(readonly code: OrderCarrierErrorCode) {
    super(`Carriers refused to change the order's carrier: ${code}`);
  }
}

/** Connect form values that are refused, by field key; no value is kept or repeated. */
export class CarrierFieldsError extends DomainError {
  readonly code = CARRIER_ACCOUNT_ERROR_CODES.FIELDS_INVALID;

  constructor(readonly problems: CarrierFieldProblemsBody['fields']) {
    super('Connect form fields were refused');
  }
}

/** An adapter that cannot be registered: a programming fault, which stops the boot. */
export class CarrierAdapterRegistrationError extends DomainError {
  readonly code = 'carriers.adapter-invalid';

  constructor(reason: string) {
    super(`Carrier adapter cannot be registered: ${reason}`);
  }
}

import {
  CARRIER_ACCOUNT_ERROR_CODES,
  type CarrierAccountErrorCode,
  type CarrierFieldProblemsBody,
  DomainError,
  type DoubtAnswer,
  ORDER_CARRIER_ERROR_CODES,
  type OrderCarrierErrorCode,
} from '@cod/shared';

/** A carrier account request that is refused; the code says why and maps to one HTTP status. */
export class CarrierAccountRefusalError extends DomainError {
  constructor(readonly code: CarrierAccountErrorCode) {
    super(`Carriers refused the request: ${code}`);
  }
}

/** A deletion that would cut off parcels still on the road: nobody would hear of their delivery or return. */
export class CarrierAccountParcelsError extends CarrierAccountRefusalError {
  constructor(
    code: CarrierAccountErrorCode,
    readonly parcels: number,
  ) {
    super(code);
  }
}

/** A change of an order's carrier that is refused. */
export class OrderCarrierRefusalError extends DomainError {
  constructor(readonly code: OrderCarrierErrorCode) {
    super(`Carriers refused to change the order's carrier: ${code}`);
  }
}

export class DoubtAnsweredError extends OrderCarrierRefusalError {
  constructor(readonly answer: DoubtAnswer | null) {
    super(ORDER_CARRIER_ERROR_CODES.PARCEL_ANSWERED);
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

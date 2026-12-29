import { type CarrierAccountStatus, type CodOrderState, type DispatchReason, normalizeBuyerPhone } from '@cod/shared';

/** What our side knows of one order that has a carrier, before the carrier is asked; the carrier's own checks come with the job. */
export interface PreflightFacts {
  readonly status: CodOrderState;
  readonly phoneE164: string;
  readonly accountStatus: CarrierAccountStatus;
  /** False when the account's system is not part of the platform any more. */
  readonly hasAdapter: boolean;
  /** Parcels cannot be sent with the account's carrier yet. */
  readonly connectOnly: boolean;
  /** The order is an exchange this account cannot carry (`exchangedParcelOf`). */
  readonly exchangeBlocked: boolean;
  readonly wilayaKnown: boolean;
  /** The commune is one of the wilaya's. */
  readonly communeKnown: boolean;
  readonly stockShort: boolean;
  /** The stock location it leaves from lacks units the store has elsewhere. */
  readonly locationShort: boolean;
  readonly locationInDoubt: boolean;
  readonly resendNotAllowed: boolean;
  /** The carrier may already have the order, no reference can tell, and the member did not accept that. */
  readonly unanswered: boolean;
}

/** Each refusal and when it applies, the first that does being the one shown. */
const RULES: readonly (readonly [DispatchReason, (facts: PreflightFacts) => boolean])[] = [
  ['notConfirmed', ({ status }) => status !== 'Confirmed'],
  ['carrierUnavailable', ({ hasAdapter }) => !hasAdapter],
  ['carrierNotReady', ({ connectOnly }) => connectOnly],
  ['carrierAuthFailed', ({ accountStatus }) => accountStatus === 'auth_failed'],
  ['exchangeUnavailable', ({ exchangeBlocked }) => exchangeBlocked],
  ['wrongPhone', ({ phoneE164 }) => !normalizeBuyerPhone(phoneE164).ok],
  ['provinceUnavailable', ({ wilayaKnown }) => !wilayaKnown],
  ['townUnavailable', ({ communeKnown }) => !communeKnown],
  ['stockShort', ({ stockShort }) => stockShort],
  ['locationShort', ({ locationShort }) => locationShort],
  ['locationInDoubt', ({ locationInDoubt }) => locationInDoubt],
  ['resendNotAllowed', ({ resendNotAllowed }) => resendNotAllowed],
  ['carrierNoAnswer', ({ unanswered }) => unanswered],
];

/** Why an order cannot be dispatched now, or null. */
export const refusalOf = (facts: PreflightFacts): DispatchReason | null =>
  RULES.find(([, applies]) => applies(facts))?.[0] ?? null;

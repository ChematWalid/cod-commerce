/** Why the fee table did not price a destination (#552). */
export const UNRESOLVED_REASONS = [
  'invalid_request',
  'no_default_group',
  'unknown_town',
  'no_group',
  'unreadable_weight',
  'not_offered',
] as const;

export type UnresolvedReason = (typeof UNRESOLVED_REASONS)[number];

/** What the delivery quote reports. Never throws. */
export interface DeliveryQuoteSignalsPort {
  unresolved(reason: UnresolvedReason): void;
}

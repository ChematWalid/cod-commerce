import type { CarrierCapabilities } from '@cod/shared';

/** Nothing is claimed until NOEST's own API document says so (API-SOURCE.md). */
export const NOEST_CAPABILITIES: CarrierCapabilities = {
  usesNetwork: true,
  idempotentReference: false,
  validation: false,
  ownLabel: false,
  manualStatus: false,
  undispatch: false,
  webhook: false,
  polling: false,
  prices: false,
  supportsExchange: false,
};

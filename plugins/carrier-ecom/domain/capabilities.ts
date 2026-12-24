import type { CarrierCapabilities } from '@cod/shared';

/** What Ecom Delivery can do for us today: nothing, until its official API document is there (issue 670). */
export const ECOM_CAPABILITIES: CarrierCapabilities = {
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

import type { CarrierCapabilities } from '@cod/shared';

/** What Osen Express can do for us today: nothing, until its official API document is there (issue 672). */
export const OSEN_CAPABILITIES: CarrierCapabilities = {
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

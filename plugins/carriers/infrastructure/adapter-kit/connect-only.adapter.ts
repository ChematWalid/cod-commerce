import {
  type CarrierAdapter,
  type CarrierField,
  CarrierUnavailableError,
  type ParcelInput,
  type ParcelOutcome,
} from '@cod/shared';

/** Why a parcel is refused, should one ever get past the preflight. */
const NOT_READY = 'carrier-not-ready';

/**
 * A carrier without an official API document (user, 2026-12-24): its accounts can be saved, behind the experimental
 * flag, and nothing is ever sent to it. The preflight already refuses its dispatches as `carrierNotReady`.
 */
export const connectOnlyAdapter = (system: string, form: readonly CarrierField[]): CarrierAdapter => ({
  system,
  form,
  experimental: true,
  capabilities: {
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
    connectOnly: true,
  },
  validateCredentials: () => Promise.reject(new CarrierUnavailableError()),
  createParcels: (_account, parcels: readonly ParcelInput[]): Promise<readonly ParcelOutcome[]> =>
    Promise.resolve(
      parcels.map(({ reference }) => ({ kind: 'rejected', reference, reason: 'carrierRejected', detail: NOT_READY })),
    ),
});

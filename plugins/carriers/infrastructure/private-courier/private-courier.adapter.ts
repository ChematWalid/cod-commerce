import type { CarrierAdapter } from '@cod/shared';

/** The longest administrator id the `member` field takes: a bigint's digits. */
const ID_MAX_LENGTH = 19;

/**
 * The private courier: a team member delivers, so there is no API behind it. Statuses are set by hand, and the order
 * number is the tracking number, which makes a second create the same parcel.
 */
export const PRIVATE_COURIER: CarrierAdapter = {
  system: 'private-courier',
  capabilities: {
    usesNetwork: false,
    idempotentReference: true,
    validation: false,
    ownLabel: false,
    manualStatus: true,
    undispatch: true,
    webhook: false,
    polling: false,
    prices: false,
    supportsExchange: false,
    volumetric: false,
  },
  form: [
    {
      key: 'member',
      label: { ar: 'الموظف المكلف بالتوصيل', en: 'Assigned employee' },
      group: 'config',
      kind: 'member',
      required: true,
      maxLength: ID_MAX_LENGTH,
    },
  ],
  validateCredentials: () => Promise.resolve(),
  createParcels: (_account, parcels) =>
    Promise.resolve(
      parcels.map(({ reference, orderNumber }) => ({
        kind: 'accepted' as const,
        reference,
        trackingNumber: orderNumber,
        carrierParcelId: null,
        awaitingValidation: false,
      })),
    ),
};

import {
  type CarrierAdapter,
  carrierIdSchema,
  type ParcelInput,
  type ParcelOutcome,
  type TenantScope,
} from '@cod/shared';
import { parcelInputOf } from '../domain/parcel-input';
import type { CarrierAccountRecord } from '../domain/ports/account-store.port';
import type { DispatchOrderFacts, ParcelProducts } from '../domain/ports/dispatch-orders.port';
import type { AcceptedParcel } from '../domain/ports/dispatch-job.port';

type Accepted = Extract<ParcelOutcome, { kind: 'accepted' }>;

/** What we keep of a yes, or null when it names no parcel we could follow. */
export function acceptedOf({ trackingNumber, carrierParcelId, awaitingValidation }: Accepted): AcceptedParcel | null {
  const number = carrierIdSchema.safeParse(trackingNumber);
  if (!number.success) return null;
  return {
    trackingNumber: number.data,
    carrierParcelId: carrierIdSchema.safeParse(carrierParcelId).data ?? null,
    trackingStatus: awaitingValidation ? 'awaiting-validation' : 'to-desk',
  };
}

/** The order as its parcel is asked of the carrier, with the products read now. */
export async function inputOf(
  products: ParcelProducts,
  scope: TenantScope,
  parcel: {
    readonly reference: string;
    readonly order: DispatchOrderFacts;
    readonly account: CarrierAccountRecord;
  },
): Promise<ParcelInput> {
  const { storeId, items } = parcel.order;
  const ids = items.flatMap(({ productId }) => (productId === null ? [] : [productId]));
  return parcelInputOf({ ...parcel, products: await products.of(scope, storeId, ids) });
}

/**
 * The version the row keeps once a create starts. A later create of another version leaves none: either create may have
 * made the parcel, so no version may pass for it, not even the first one once the order is edited back (issue 691).
 */
export function createHashOf(
  { callStartedAt, inputHash }: { readonly callStartedAt: Date | null; readonly inputHash: string | null },
  hash: string,
): { readonly inputHash?: string | null } {
  if (callStartedAt === null) return { inputHash: hash };
  return inputHash === hash ? {} : { inputHash: null };
}

/**
 * Which version of the order a create's yes is of. The one before it, when the parcel may be an earlier call's: the
 * adapter says it was there already, or the carrier dedupes and there was such a call (issue 691).
 */
export function versionOf(
  outcome: ParcelOutcome | undefined,
  { capabilities }: CarrierAdapter,
  sent: { readonly callStartedAt: Date | null; readonly inputHash: string | null; readonly hash: string },
): string | null {
  if (outcome?.kind !== 'accepted') return sent.hash;
  const isEarlier =
    outcome.alreadyExisted === true || (capabilities.idempotentReference && sent.callStartedAt !== null);
  return isEarlier ? sent.inputHash : sent.hash;
}

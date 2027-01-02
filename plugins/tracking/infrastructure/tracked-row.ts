import type { CarrierShipment } from '@cod/plugin-carriers';
import type { CodOrderForDispatch, CodOrderListItem } from '@cod/plugin-order-intake';
import type { LabelStatuses } from '@cod/plugin-order-ops';
import type { TrackingRow, TrackingStatus } from '@cod/shared';
import { saysPartlyAccepted } from '../domain/partly-accepted';

const isoOf = (at: Date | null | undefined): string | null => at?.toISOString() ?? null;

/** The parcel copies the tracking page shows; all absent on a row read without them. */
function parcelFactsOf({ tracking }: CodOrderListItem) {
  const facts = tracking ?? {
    trackingNumber: null,
    trackingStatus: null,
    rawTrackingStatus: null,
    trackingStatusSince: null,
    dispatchedAt: null,
    lateSince: null,
    hasCourierNotes: false,
  };
  return {
    trackingNumber: facts.trackingNumber ?? null,
    trackingStatus: facts.trackingStatus as TrackingStatus | null,
    rawTrackingStatus: facts.rawTrackingStatus ?? null,
    trackingStatusSince: isoOf(facts.trackingStatusSince),
    dispatchedAt: isoOf(facts.dispatchedAt),
    late: Boolean(facts.lateSince),
    hasCourierNotes: facts.hasCourierNotes === true,
  };
}

export const acceptanceOf = ({ tracking, collect }: CodOrderListItem): { readonly cash: number } | null =>
  (tracking?.acceptanceId ?? null) === null ? null : { cash: collect };

const moneyOf = ({ collect, total, isPartlyAccepted }: CodOrderListItem) => ({
  ...{ total: collect, orderTotal: total },
  ...(isPartlyAccepted ? { isPartlyAccepted } : {}),
});

const asksWhatWasKept = (item: CodOrderListItem, { carrier, cameBackAfterPartial }: ReadBeside): boolean =>
  acceptanceOf(item) === null &&
  (cameBackAfterPartial || saysPartlyAccepted(carrier, item.tracking?.rawTrackingStatus ?? null));

/** What is read beside the order of a row. */
export interface ReadBeside {
  readonly carrier: CarrierShipment | null;
  readonly labels: Awaited<ReturnType<LabelStatuses['shown']>>;
  /** When the carrier of the order's live parcel no longer had it. */
  readonly carrierDeletedAt: Date | null;
  readonly showsPayout: boolean;
  /** The carrier said that a part was kept, and then that the parcel came back. */
  readonly cameBackAfterPartial: boolean;
}

/** One list item of intake's, its parcel copies and the reads beside it, as the tracking page shows it. */
export function trackedRowOf(
  item: CodOrderListItem,
  order: CodOrderForDispatch | undefined,
  beside: ReadBeside,
): TrackingRow {
  const { carrier, labels, carrierDeletedAt, showsPayout } = beside;
  const label = labels.get(item.tracking?.labelStatusId ?? '');
  return {
    id: item.id,
    storeId: item.storeId,
    orderNumber: item.orderNumber,
    status: item.status,
    customerName: item.customerName,
    phoneE164: item.phoneE164,
    wilayaCode: item.wilayaCode,
    communeOns: item.communeOns,
    deliveryType: item.deliveryType,
    ...moneyOf(item),
    products: (order?.items ?? []).map(({ label, quantity }) => ({ label, quantity })),
    carrier: carrier === null ? null : { name: carrier.name, system: carrier.system },
    ...parcelFactsOf(item),
    saysPartlyAccepted: asksWhatWasKept(item, beside),
    ...(showsPayout ? { payoutState: item.tracking?.payoutState ?? null } : {}),
    carrierDeletedAt: isoOf(carrierDeletedAt),
    labelStatus: label === undefined ? null : { id: label.id, name: label.name, color: label.color },
  };
}

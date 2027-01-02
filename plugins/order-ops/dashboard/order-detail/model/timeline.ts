import { isolateName, type Words } from '@cod/shared';
import type { GoodsAtCountDto, OrderTimelineDto, TimelineEventDto } from '../dto';

/** The catalogue id of each field name an edit row lists (the server sends names, never values). */
export const CHANGED_FIELD_IDS: Readonly<Record<string, string>> = {
  items: 'order-ops.changed-items',
  customerName: 'order-ops.changed-name',
  phone: 'order-ops.changed-phone',
  wilayaCode: 'order-ops.changed-wilaya',
  communeOns: 'order-ops.changed-commune',
  address: 'order-ops.changed-address',
  deliveryType: 'order-ops.changed-delivery-type',
  note: 'order-ops.changed-note',
  shippingPriceSource: 'order-ops.changed-shipping-source',
  shipping: 'order-ops.changed-shipping',
  total: 'order-ops.changed-total',
  manualDiscount: 'order-ops.changed-discount',
  customStatusId: 'order-ops.changed-custom-status',
  scheduledAt: 'order-ops.changed-callback',
  customFields: 'order-ops.changed-custom-fields',
  status: 'order-ops.changed-status',
  parcelNeverSent: 'order-ops.changed-parcel-never-sent',
  parcelAtCarrier: 'order-ops.changed-parcel-at-carrier',
  parcelHandledGoodsBack: 'order-ops.changed-parcel-by-hand-back',
  parcelHandledGoodsGone: 'order-ops.changed-parcel-by-hand-gone',
  parcelFollowedAfterHand: 'order-ops.changed-parcel-followed-after-hand',
  foundParcelOrder: 'order-ops.changed-found-parcel-order',
  madeForFoundParcel: 'order-ops.changed-made-for-found-parcel',
  streetOmitted: 'order-ops.changed-street-left-out',
};

/** The sentence id of each row kind. */
export const EVENT_KIND_IDS: Readonly<Record<string, string>> = {
  status: 'order-ops.event-status',
  edit: 'order-ops.event-edit',
  merge: 'order-ops.event-merged',
  comment: 'order-ops.event-comment',
  assignment: 'order-ops.event-assignment',
  return: 'order-ops.event-return',
  exchange: 'order-ops.event-exchange',
  acceptance: 'order-ops.event-acceptance',
};

/** The rows that say more than their kind: an exchange's warning (`exchangeCode`) or a return's `returnState`. */
const DETAIL_IDS: Readonly<Record<string, string>> = {
  'return-not-reopened': 'order-ops.event-exchange-conflict',
  open: 'order-ops.event-return-open',
  processed: 'order-ops.event-return-processed',
  void: 'order-ops.event-return-void',
  reversed: 'order-ops.event-return-reversed',
  'paid-first': 'order-ops.event-return-paid-first',
  'refused-first': 'order-ops.event-return-refused-first',
};

const CHANGED_CONTENTS_ID = 'order-ops.changed-contents';
const FALLBACK_KIND_ID = 'order-ops.event-other';

/** One row of the timeline, ready to draw. */
export interface TimelineRow {
  readonly key: string;
  readonly at: string;
  readonly kindId: string;
  readonly from: string | null;
  readonly to: string | null;
  readonly actorKind: string;
  readonly actorId: string | null;
  /** The catalogue ids of the fields an edit changed; fields this dashboard has no word for are left out. */
  readonly fieldIds: readonly string[];
  /** An edit's total before and after, when it recorded them. */
  readonly total: { readonly before: number; readonly after: number } | null;
  /** The other order of an exchange or a merge, which the row links. */
  readonly otherOrderId: string | null;
  readonly note: string | null;
  readonly atLastCount: readonly Words[];
}

const wordsAtCount = ({ name, wasBack }: GoodsAtCountDto): Words => ({
  id: wasBack ? 'order-ops.goods-back-before-count' : 'order-ops.goods-back-after-count',
  values: { name: isolateName(name) },
});

/** The link row of a merge is an edit row with no fields: it reads as the merge, not as an empty edit. */
const kindIdOf = ({ kind, mergedWith, exchangeCode, returnState }: TimelineEventDto): string => {
  const detail = exchangeCode ?? returnState;
  if (detail != null && Object.hasOwn(DETAIL_IDS, detail)) return DETAIL_IDS[detail] ?? FALLBACK_KIND_ID;
  const known = mergedWith === null ? kind : 'merge';
  return Object.hasOwn(EVENT_KIND_IDS, known) ? (EVENT_KIND_IDS[known] ?? FALLBACK_KIND_ID) : FALLBACK_KIND_ID;
};

function rowOf(event: TimelineEventDto, index: number): TimelineRow {
  const knownFields = event.changedFields.flatMap((field) =>
    Object.hasOwn(CHANGED_FIELD_IDS, field) ? [CHANGED_FIELD_IDS[field] ?? field] : [],
  );
  const contentsIds = (event.diff?.contentsChanged.length ?? 0) > 0 ? [CHANGED_CONTENTS_ID] : [];
  return {
    key: `${event.at}-${String(index)}`,
    at: event.at,
    kindId: kindIdOf(event),
    from: event.from,
    to: event.to,
    actorKind: event.actorKind,
    actorId: event.actorId,
    fieldIds: event.kind === 'status' ? [] : [...knownFields, ...contentsIds],
    total: event.diff === null ? null : { before: event.diff.totalBefore, after: event.diff.totalAfter },
    otherOrderId: event.exchangeWith ?? event.mergedWith,
    note: event.note ?? null,
    atLastCount: (event.atLastCount ?? []).map(wordsAtCount),
  };
}

/** The timeline's rows, newest first (the server sends them oldest first). */
export const timelineRowsOf = (timeline: OrderTimelineDto): readonly TimelineRow[] =>
  timeline.events.map(rowOf).toReversed();

import { ParcelRepository } from '@cod/plugin-carriers';
import { CodOrderTrackingWriter } from '@cod/plugin-order-intake';
import { LabelStatuses } from '@cod/plugin-order-ops';
import { TenantTransaction } from '@cod/plugin-tenancy';
import type { Provider } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';
import { CloseDeliveredOrderService } from '../application/close-delivered-order.service';
import { TrackingListService } from '../application/tracking-list.service';
import { DELIVERY_EXPORTS } from '../domain/ports/delivery-exports.port';
import { DeliveryExportsAdapter } from './delivery-exports.adapter';
import { ParcelStatusService } from '../application/parcel-status.service';
import { LabelStatusService } from '../application/label-status.service';
import { ActionReachAdapter } from './action-reach.adapter';
import { ShownEnds } from './shown-ends';
import { StaffParcelsAdapter } from './staff-parcels.adapter';
import { scopedTransactions } from './apply-parcel-event.providers';
import { TrackedOrdersAdapter } from './tracked-orders.adapter';
import { TrackingReadsAdapter } from './tracking-reads.adapter';
import { trackingSignals } from './tracking.signals';

/** The page's use case over its reads. */
export const TRACKING_LIST_PROVIDERS: Provider[] = [
  ShownEnds,
  TrackingReadsAdapter,
  {
    provide: TrackingListService,
    useFactory: (reads: TrackingReadsAdapter) => new TrackingListService<RequestContext>(reads),
    inject: [TrackingReadsAdapter],
  },
  { provide: DELIVERY_EXPORTS, useClass: DeliveryExportsAdapter },
  {
    provide: CloseDeliveredOrderService,
    useFactory: (transactions: TenantTransaction, parcels: ParcelRepository, orders: TrackedOrdersAdapter) =>
      new CloseDeliveredOrderService({
        transactions: scopedTransactions(transactions),
        parcels,
        orders,
        signals: trackingSignals,
      }),
    inject: [TenantTransaction, ParcelRepository, TrackedOrdersAdapter],
  },
  StaffParcelsAdapter,
  {
    provide: ParcelStatusService,
    useFactory: (reads: TrackingReadsAdapter, parcels: StaffParcelsAdapter) =>
      new ParcelStatusService<RequestContext>(reads, parcels, () => new Date()),
    inject: [TrackingReadsAdapter, StaffParcelsAdapter],
  },
  {
    provide: LabelStatusService,
    useFactory: (reach: ActionReachAdapter, labels: LabelStatuses, orders: CodOrderTrackingWriter) =>
      new LabelStatusService<RequestContext>(reach, labels, orders),
    inject: [ActionReachAdapter, LabelStatuses, CodOrderTrackingWriter],
  },
];

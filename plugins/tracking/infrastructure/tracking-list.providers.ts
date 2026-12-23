import { CodOrderTrackingWriter } from '@cod/plugin-order-intake';
import { LabelStatuses } from '@cod/plugin-order-ops';
import type { Provider } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';
import { TrackingListService } from '../application/tracking-list.service';
import { DELIVERY_EXPORTS } from '../domain/ports/delivery-exports.port';
import { DeliveryExportsAdapter } from './delivery-exports.adapter';
import { ParcelStatusService } from '../application/parcel-status.service';
import { LabelStatusService } from '../application/label-status.service';
import { ActionReachAdapter } from './action-reach.adapter';
import { StaffParcelsAdapter } from './staff-parcels.adapter';
import { TrackingReadsAdapter } from './tracking-reads.adapter';

/** The page's use case over its reads. */
export const TRACKING_LIST_PROVIDERS: Provider[] = [
  TrackingReadsAdapter,
  {
    provide: TrackingListService,
    useFactory: (reads: TrackingReadsAdapter) => new TrackingListService<RequestContext>(reads),
    inject: [TrackingReadsAdapter],
  },
  { provide: DELIVERY_EXPORTS, useClass: DeliveryExportsAdapter },
  StaffParcelsAdapter,
  {
    provide: ParcelStatusService,
    useFactory: (reads: TrackingReadsAdapter, parcels: StaffParcelsAdapter) =>
      new ParcelStatusService<RequestContext>(reads, parcels),
    inject: [TrackingReadsAdapter, StaffParcelsAdapter],
  },
  {
    provide: LabelStatusService,
    useFactory: (reach: ActionReachAdapter, labels: LabelStatuses, orders: CodOrderTrackingWriter) =>
      new LabelStatusService<RequestContext>(reach, labels, orders),
    inject: [ActionReachAdapter, LabelStatuses, CodOrderTrackingWriter],
  },
];

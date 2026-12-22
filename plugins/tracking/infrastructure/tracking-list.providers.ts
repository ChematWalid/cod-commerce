import type { Provider } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';
import { TrackingListService } from '../application/tracking-list.service';
import { ParcelStatusService } from '../application/parcel-status.service';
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
  StaffParcelsAdapter,
  {
    provide: ParcelStatusService,
    useFactory: (reads: TrackingReadsAdapter, parcels: StaffParcelsAdapter) =>
      new ParcelStatusService<RequestContext>(reads, parcels),
    inject: [TrackingReadsAdapter, StaffParcelsAdapter],
  },
];

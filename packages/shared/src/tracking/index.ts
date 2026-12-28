import type { TrackingStatus } from '../statuses/tracking-statuses';
import thresholds from './late-thresholds.json';
import views from './views.json';

export * from './parcel-event';
export * from './api';
export * from './carrier-silence';
export * from './ended-parcel-checks';
export * from './parcel-end-api';
export * from './events';
export * from './delivery-export';
export * from './filter';

/** The tabs of the tracking page. */
export type TrackingView = keyof typeof views;
/** The statuses each tracking tab lists; null lists all. Data. */
export const TRACKING_VIEW_STATUSES = views as Readonly<Record<TrackingView, readonly TrackingStatus[] | null>>;
/** Hours an unfinished stage may last before the parcel counts as late. Data. */
export const LATE_AFTER_HOURS: Readonly<Partial<Record<TrackingStatus, number>>> = thresholds;

import { Logger } from '@vendure/core';
import type { TrackingActionSignals } from '../domain/ports/parcel-actions.port';

const LOG_CONTEXT = 'Tracking';

/** Tracking's parcel action log lines (ADR 0015). The worker's own are carriers' `parcel_action.ended`. */
export const trackingActionSignals: TrackingActionSignals = {
  settledInline: (action) => {
    const line = JSON.stringify({ event: 'tracking.parcel_action.settled', ...action });
    if (action.status === 'failed') Logger.warn(line, LOG_CONTEXT);
    else Logger.info(line, LOG_CONTEXT);
  },
  eventsRejected: (rejected) => {
    Logger.warn(JSON.stringify({ event: 'tracking.parcel_event.undated', ...rejected }), LOG_CONTEXT);
  },
};

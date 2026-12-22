import { Logger } from '@vendure/core';
import type { DispatchSignals } from '../domain/ports/dispatch-job.port';

const LOG_CONTEXT = 'CarriersDispatch';

const line = (event: string, fields: object): string =>
  JSON.stringify({ event: `carriers.dispatch.${event}`, ...fields });

/** The dispatch's steps as JSON log lines: ids, codes and class names only (ADR 0015). */
export const dispatchSignals: DispatchSignals = {
  preflightRefused: (refusal) => {
    Logger.verbose(line('refused', refusal), LOG_CONTEXT);
  },
  started: (parcel) => {
    Logger.verbose(line('started', parcel), LOG_CONTEXT);
  },
  succeeded: (parcel) => {
    Logger.info(line('succeeded', parcel), LOG_CONTEXT);
  },
  failed: (parcel) => {
    Logger.warn(line('failed', parcel), LOG_CONTEXT);
  },
  putOff: (parcel) => {
    Logger.info(line('put_off', parcel), LOG_CONTEXT);
  },
  notQueued: (lost) => {
    Logger.error(line('not_queued', lost), LOG_CONTEXT);
  },
};

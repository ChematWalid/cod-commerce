import {
  type CarrierAccountView,
  type CarrierCall,
  DomainError,
  type ParcelRef,
  type ParcelStatusEvent,
} from '@cod/shared';
import { z } from 'zod';
import { statusAnswer } from '../domain/answers';
import { ANSWER_LIMITS, STATUS_REQUESTS_MAX, UNKNOWN_CHECKS_MAX } from '../domain/constants';
import { eventsOf } from '../domain/status-events';
import type { EcotrackApi } from './ecotrack-api';

/** What {@link StatusReader} works with. */
export interface StatusReaderOptions {
  readonly api: EcotrackApi;
  readonly utcOffset: string;
  readonly now: () => number;
}

/** What one reading may still ask, and which parcels no answer named. */
interface Reading {
  readonly account: CarrierAccountView;
  readonly call: CarrierCall;
  requestsLeft: number;
  readonly missing: ParcelRef[];
}

const trackingInfo = z.object({ activity: z.unknown() });

/** Reads where parcels are now, up to a hundred a request. */
export class StatusReader {
  constructor(private readonly options: StatusReaderOptions) {}

  /** The present status and the latest remarks of each parcel the carrier told of. */
  async read(
    account: CarrierAccountView,
    parcels: readonly ParcelRef[],
    call: CarrierCall,
  ): Promise<readonly ParcelStatusEvent[]> {
    const reading: Reading = { account, call, requestsLeft: STATUS_REQUESTS_MAX, missing: [] };
    const events: ParcelStatusEvent[] = [];
    for (let start = 0; start < parcels.length; start += ANSWER_LIMITS.parcels) {
      events.push(...(await this.batch(reading, parcels.slice(start, start + ANSWER_LIMITS.parcels))));
    }
    // Without the same login an unknown number proves nothing.
    const doubtful = reading.missing.filter(({ isSameLogin }) => isSameLogin === true).slice(0, UNKNOWN_CHECKS_MAX);
    for (const parcel of doubtful) events.push(...(await this.goneOf(reading, parcel)));
    return events;
  }

  /** One number the carrier refuses may spoil the whole request, so a refused batch is asked again in halves. */
  private async batch(reading: Reading, parcels: readonly ParcelRef[]): Promise<ParcelStatusEvent[]> {
    if (parcels.length === 0 || reading.requestsLeft === 0) return [];
    reading.requestsLeft -= 1;
    const { api, now, utcOffset } = this.options;
    const askedAt = new Date(now()).toISOString();
    const numbers = parcels.map(({ trackingNumber }) => encodeURIComponent(trackingNumber)).join(',');
    const path = `get/orders/status?trackings=${numbers}&status=all`;
    const request = { method: 'GET', path, schema: statusAnswer, operation: 'statuses', hasTokenInUrl: true } as const;
    const answer = await api.ask(reading.account, request, reading.call);
    if (!answer.ok) {
      const half = Math.ceil(parcels.length / 2);
      if (parcels.length > 1) {
        return [
          ...(await this.batch(reading, parcels.slice(0, half))),
          ...(await this.batch(reading, parcels.slice(half))),
        ];
      }
      reading.missing.push(...parcels);
      return [];
    }
    const { data } = answer.data;
    return parcels.flatMap((parcel) => {
      const { trackingNumber } = parcel;
      if (!Object.hasOwn(data, trackingNumber)) {
        reading.missing.push(parcel);
        return [];
      }
      const events = eventsOf(trackingNumber, data[trackingNumber], { askedAt, utcOffset });
      if (events.length === 0) api.unreadable('statuses');
      return events;
    });
  }

  /** The parcel is gone when the carrier, asked for it alone, says that it knows no such number. */
  private async goneOf({ account, call }: Reading, { trackingNumber }: ParcelRef): Promise<ParcelStatusEvent[]> {
    const { api, now } = this.options;
    const path = `get/tracking/info?tracking=${encodeURIComponent(trackingNumber)}`;
    const occurredAt = new Date(now()).toISOString();
    try {
      const request = { method: 'GET', path, schema: trackingInfo, operation: 'statuses' } as const;
      const answer = await api.ask(account, request, call);
      if (answer.ok || !answer.fields.includes('tracking')) return [];
      return [{ trackingNumber, status: null, rawStatus: '', occurredAt, eventKey: 'unknown', isGone: true }];
    } catch (error: unknown) {
      // The statuses of the other parcels are read, and this one is asked for again later.
      if (error instanceof DomainError) return [];
      throw error;
    }
  }
}

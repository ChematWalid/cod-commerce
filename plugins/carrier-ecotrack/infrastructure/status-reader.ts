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

/** One reading, and which parcels no answer named. */
interface Reading {
  readonly account: CarrierAccountView;
  readonly call: CarrierCall;
  readonly missing: ParcelRef[];
}

const trackingInfo = z.object({ activity: z.unknown() });

/** One number the carrier refuses may spoil the whole request, so a refused batch is asked again in halves, last. */
const halvesOf = (parcels: readonly ParcelRef[]): readonly ParcelRef[][] => {
  const half = Math.ceil(parcels.length / 2);
  return [parcels.slice(0, half), parcels.slice(half)];
};

/** Reads where parcels are now, up to a hundred a request. */
export class StatusReader {
  constructor(private readonly options: StatusReaderOptions) {}

  /** The present status and the latest remarks of each parcel the carrier told of. */
  async read(
    account: CarrierAccountView,
    parcels: readonly ParcelRef[],
    call: CarrierCall,
  ): Promise<readonly ParcelStatusEvent[]> {
    const reading: Reading = { account, call, missing: [] };
    const events: ParcelStatusEvent[] = [];
    const batches: (readonly ParcelRef[])[] = [];
    for (let start = 0; start < parcels.length; start += ANSWER_LIMITS.parcels) {
      batches.push(parcels.slice(start, start + ANSWER_LIMITS.parcels));
    }
    for (let asked = 0; asked < STATUS_REQUESTS_MAX; asked += 1) {
      const batch = batches.shift();
      if (batch === undefined) break;
      const told = await this.batch(reading, batch);
      if (told !== null) events.push(...told);
      else if (batch.length > 1) batches.push(...halvesOf(batch));
      else reading.missing.push(...batch);
    }
    // Without the same login an unknown number proves nothing.
    const doubtful = reading.missing.filter(({ isSameLogin }) => isSameLogin === true).slice(0, UNKNOWN_CHECKS_MAX);
    for (const parcel of doubtful) events.push(...(await this.unknownOf(reading, parcel)));
    return events;
  }

  /** The carrier's present word for one parcel, or null when it does not tell. */
  async wordOf(account: CarrierAccountView, trackingNumber: string, call: CarrierCall): Promise<string | null> {
    // Without `isSameLogin`: an unknown number is not asked about a second time.
    const [present] = await this.read(account, [{ reference: '', trackingNumber, carrierParcelId: null }], call);
    return present?.rawStatus ?? null;
  }

  /** What the carrier tells of these parcels, or null when it refuses the question. */
  private async batch(reading: Reading, parcels: readonly ParcelRef[]): Promise<ParcelStatusEvent[] | null> {
    const { api, now, utcOffset } = this.options;
    const askedAt = new Date(now()).toISOString();
    const numbers = parcels.map(({ trackingNumber }) => encodeURIComponent(trackingNumber)).join(',');
    const path = `get/orders/status?trackings=${numbers}&status=all`;
    const request = { method: 'GET', path, schema: statusAnswer, operation: 'statuses', hasTokenInUrl: true } as const;
    const answer = await api.ask(reading.account, request, reading.call);
    if (!answer.ok) return null;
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

  /** Whether the carrier, asked for this parcel alone, says that it knows no such number. */
  async isUnknown(account: CarrierAccountView, { trackingNumber }: ParcelRef, call: CarrierCall): Promise<boolean> {
    const path = `get/tracking/info?tracking=${encodeURIComponent(trackingNumber)}`;
    const request = { method: 'GET', path, schema: trackingInfo, operation: 'statuses' } as const;
    const answer = await this.options.api.ask(account, request, call);
    return !answer.ok && answer.fields.includes('tracking');
  }

  private async unknownOf({ account, call }: Reading, parcel: ParcelRef): Promise<ParcelStatusEvent[]> {
    const { trackingNumber } = parcel;
    const occurredAt = new Date(this.options.now()).toISOString();
    try {
      if (!(await this.isUnknown(account, parcel, call))) return [];
      return [{ trackingNumber, status: null, rawStatus: '', occurredAt, eventKey: 'unknown', isUnknown: true }];
    } catch (error: unknown) {
      // The statuses of the other parcels are read, and this one is asked for again later.
      if (error instanceof DomainError) return [];
      throw error;
    }
  }
}

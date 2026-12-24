import type { CarrierApi } from '@cod/plugin-carriers';
import {
  type CarrierAccountView,
  type CarrierCall,
  carrierJsonOf,
  DomainError,
  type ParcelRef,
  type ParcelStatusEvent,
} from '@cod/shared';
import { type CarrierParcelRow, madeParcel, parcelList, parcelRow, rowList, workflowList } from '../domain/answers';
import { LIST_PAGE_SIZE, REFERENCE_TTL_MS, UNKNOWN_CHECKS_MAX } from '../domain/constants';
import { accepted } from '../domain/outcomes';
import { eventsOfParcel, parcelSnapshot } from '../domain/parcel-events';
import { stateIdOf } from '../domain/parcel-states';
import { isNoSuchParcel, problemTitleOf } from '../domain/problems';
import { isWaiting } from '../domain/statuses';

const unknownParcel = ({ trackingNumber }: ParcelRef): ParcelStatusEvent => ({
  ...{ trackingNumber, status: null, rawStatus: '', occurredAt: new Date().toISOString(), eventKey: 'unknown' },
  isUnknown: true,
});

/** Everything the adapter reads about parcels; it changes nothing at the carrier. */
export class ParcelReader {
  constructor(private readonly api: CarrierApi) {}

  /**
   * The parcel made under `reference`, or null when the carrier certainly has none. A search that answers anything else
   * than that one parcel may have ignored our filter, so it proves nothing and throws.
   */
  async byReference(
    account: CarrierAccountView,
    reference: string,
    call: CarrierCall,
  ): Promise<ReturnType<typeof accepted> | null> {
    const filter = { field: 'externalId', operator: 'eq', value: reference };
    const body = { pageNumber: 1, pageSize: 2, advancedFilter: { logic: 'and', filters: [filter] } };
    const asked = { method: 'POST', path: 'parcels/search', body, schema: parcelList, operation: 'find' } as const;
    const { items, totalCount } = await this.api.ask(account, asked, call);
    const [row, ...others] = items;
    if (row === undefined && totalCount === 0) return null;
    if (row?.externalId !== reference || others.length > 0) throw this.api.unreadable('find');
    return accepted(reference, row, isWaiting(row.state.name) === true);
  }

  /** The carrier's id of a parcel we know by its tracking number only. */
  async idOf(account: CarrierAccountView, trackingNumber: string, call: CarrierCall): Promise<string> {
    const path = `parcels/${encodeURIComponent(trackingNumber)}`;
    const row = await this.api.ask(account, { method: 'GET', path, schema: madeParcel, operation: 'cancel' }, call);
    if (row.trackingNumber !== trackingNumber) throw this.api.unreadable('cancel');
    return row.id;
  }

  /** The number of a parcel that was just made and is known by its id only. */
  async made(
    account: CarrierAccountView,
    id: string,
    call: CarrierCall,
  ): Promise<{ id: string; trackingNumber: string }> {
    const asked = { method: 'GET', path: `parcels/${id}`, schema: madeParcel, operation: 'create' } as const;
    const parcel = await this.api.ask(account, asked, call);
    if (parcel.id !== id) throw this.api.unreadable('create');
    return parcel;
  }

  /** The id of the state `name` for this account, or null when its workflow has no such state. */
  async stateId(account: CarrierAccountView, name: string, call: CarrierCall): Promise<string | null> {
    const body = { pageNumber: 1, pageSize: LIST_PAGE_SIZE };
    const asked = { method: 'POST', path: 'workflows/search', body, schema: workflowList } as const;
    const kept = { ...asked, ttlMs: REFERENCE_TTL_MS, operation: 'statuses' } as const;
    return stateIdOf((await this.api.remember(account, kept, call)).items, name);
  }

  /** Where these parcels are now, or that the carrier has none; one it only leaves out of its list has no event. */
  async events(
    account: CarrierAccountView,
    parcels: readonly ParcelRef[],
    call: CarrierCall,
  ): Promise<readonly ParcelStatusEvent[]> {
    const numbers = new Set(parcels.map(({ trackingNumber }) => trackingNumber));
    const unlisted = new Set(numbers);
    const read = (await this.search(account, numbers, call)).map((item) => {
      const { data: parcel } = parcelSnapshot.safeParse(item);
      if (parcel === undefined || !numbers.has(parcel.trackingNumber)) return { events: [], isWhole: false };
      unlisted.delete(parcel.trackingNumber);
      return eventsOfParcel(parcel);
    });
    if (read.some(({ isWhole }) => !isWhole)) this.api.unreadable('statuses');
    const events = read.flatMap((part) => part.events);
    // Another login never had the parcel, so its "not found" proves nothing.
    const doubtful = parcels.filter((parcel) => parcel.isSameLogin === true && unlisted.has(parcel.trackingNumber));
    for (const parcel of doubtful.slice(0, UNKNOWN_CHECKS_MAX)) {
      if (await this.isUnknown(account, parcel, call)) events.push(unknownParcel(parcel));
    }
    return events;
  }

  /** Whether the carrier, asked for this parcel alone, says that it has none. */
  private async isUnknown(account: CarrierAccountView, parcel: ParcelRef, call: CarrierCall): Promise<boolean> {
    const path = `parcels/${encodeURIComponent(parcel.carrierParcelId ?? parcel.trackingNumber)}`;
    try {
      const { status, body } = await this.api.send(account, { method: 'GET', path }, call);
      return isNoSuchParcel(status, problemTitleOf(status, carrierJsonOf(body)));
    } catch (error: unknown) {
      // Where the other parcels are is read, and this one is asked for again later.
      if (error instanceof DomainError) return false;
      throw error;
    }
  }

  /** These parcels as the carrier has them, by tracking number; one it does not list, or lists unreadably, is missing. */
  async rows(
    account: CarrierAccountView,
    parcels: readonly ParcelRef[],
    call: CarrierCall,
  ): Promise<ReadonlyMap<string, CarrierParcelRow>> {
    const ids = new Map(parcels.map(({ trackingNumber, carrierParcelId }) => [trackingNumber, carrierParcelId]));
    const rows = new Map<string, CarrierParcelRow>();
    for (const item of await this.search(account, new Set(ids.keys()), call)) {
      const { data: row } = parcelRow.safeParse(item);
      const id = row === undefined ? undefined : ids.get(row.trackingNumber);
      if (row !== undefined && (id === null || id === row.id)) rows.set(row.trackingNumber, row);
    }
    return rows;
  }

  /** The rows of parcels in one search, as they come. */
  private async search(
    account: CarrierAccountView,
    numbers: ReadonlySet<string>,
    call: CarrierCall,
  ): Promise<readonly unknown[]> {
    if (numbers.size === 0) return [];
    const filters = [...numbers].map((value) => ({ field: 'trackingNumber', operator: 'eq', value }));
    const body = { pageNumber: 1, pageSize: numbers.size, advancedFilter: { logic: 'or', filters } };
    const asked = { method: 'POST', path: 'parcels/search', body, schema: rowList, operation: 'statuses' } as const;
    return (await this.api.ask(account, asked, call)).items;
  }
}

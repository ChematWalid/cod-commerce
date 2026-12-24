import type { AdapterOperation, CarrierApi } from '@cod/plugin-carriers';
import type { CarrierAccountView, CarrierCall, ParcelOutcome, ParcelRef, ParcelStatusEvent } from '@cod/shared';
import { type CarrierParcelRow, madeParcel, parcelList, parcelRow, statusList, workflowList } from '../domain/answers';
import { LIST_PAGE_SIZE, REFERENCE_TTL_MS } from '../domain/constants';
import { accepted } from '../domain/outcomes';
import { eventsOfParcel, parcelSnapshot } from '../domain/parcel-events';
import { stateIdOf } from '../domain/parcel-states';
import { isWaiting } from '../domain/statuses';

/** Everything the adapter reads about parcels; it changes nothing at the carrier. */
export class ParcelReader {
  constructor(private readonly api: CarrierApi) {}

  /**
   * The parcel made under `reference`, or null when the carrier certainly has none. A search that answers anything else
   * than that one parcel may have ignored our filter, so it proves nothing and throws.
   */
  async byReference(account: CarrierAccountView, reference: string, call: CarrierCall): Promise<ParcelOutcome | null> {
    const filter = { field: 'externalId', operator: 'eq', value: reference };
    const body = { pageNumber: 1, pageSize: 2, advancedFilter: { logic: 'and', filters: [filter] } };
    const asked = { method: 'POST', path: 'parcels/search', body, schema: parcelList, operation: 'find' } as const;
    const { items, totalCount } = await this.api.ask(account, asked, call);
    const [row, ...others] = items;
    if (row === undefined && totalCount === 0) return null;
    if (row?.externalId !== reference || others.length > 0) throw this.api.unreadable('find');
    return accepted(reference, row, isWaiting(row.state.name) === true);
  }

  /** One parcel by the carrier's id of it, or by its tracking number when we have no id. */
  async parcel(
    account: CarrierAccountView,
    { carrierParcelId, trackingNumber }: ParcelRef,
    { operation, call }: { readonly operation: AdapterOperation; readonly call: CarrierCall },
  ): Promise<CarrierParcelRow> {
    const path = `parcels/${encodeURIComponent(carrierParcelId ?? trackingNumber)}`;
    const row = await this.api.ask(account, { method: 'GET', path, schema: parcelRow, operation }, call);
    const isAsked = carrierParcelId === null ? row.trackingNumber === trackingNumber : row.id === carrierParcelId;
    if (!isAsked) throw this.api.unreadable(operation);
    return row;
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

  /** Where these parcels are now, in one search; a parcel the carrier does not list has no event. */
  async events(
    account: CarrierAccountView,
    parcels: readonly ParcelRef[],
    call: CarrierCall,
  ): Promise<readonly ParcelStatusEvent[]> {
    const numbers = new Set(parcels.map(({ trackingNumber }) => trackingNumber));
    if (numbers.size === 0) return [];
    const filters = [...numbers].map((value) => ({ field: 'trackingNumber', operator: 'eq', value }));
    const body = { pageNumber: 1, pageSize: numbers.size, advancedFilter: { logic: 'or', filters } };
    const asked = { method: 'POST', path: 'parcels/search', body, schema: statusList, operation: 'statuses' } as const;
    const { items } = await this.api.ask(account, asked, call);
    const found = items.map((item) => {
      const { data: parcel } = parcelSnapshot.safeParse(item);
      return parcel !== undefined && numbers.has(parcel.trackingNumber) ? eventsOfParcel(parcel) : [];
    });
    if (found.some((events) => events.length === 0)) this.api.unreadable('statuses');
    return found.flat();
  }
}

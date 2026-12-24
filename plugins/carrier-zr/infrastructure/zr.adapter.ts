import type { CarrierApi } from '@cod/plugin-carriers';
import {
  type CarrierAccountView,
  type CarrierAdapter,
  type CarrierCall,
  type CarrierCapabilities,
  carrierJsonOf,
  type CarrierRate,
  type CarrierWebhookRequest,
  type ParcelInput,
  type ParcelOutcome,
  type ParcelRef,
  type ParcelStatusEvent,
} from '@cod/shared';
import { z } from 'zod';
import { LATE_CREATE_SECONDS, STATE_NAMES } from '../domain/constants';
import { isRefusal } from '../domain/create-answer';
import { ZR_FORM } from '../domain/form';
import { isWaiting } from '../domain/statuses';
import { eventsOf } from '../domain/webhook';
import type { ParcelCreator } from './parcel-creator';
import type { ParcelReader } from './parcel-reader';
import type { PriceReader } from './price-reader';

const HTTP_SUCCESS_FROM = 200;
const HTTP_SUCCESS_TO = 299;
const HTTP_NOT_FOUND = 404;
const isSuccess = (status: number): boolean => status >= HTTP_SUCCESS_FROM && status <= HTTP_SUCCESS_TO;

/** What {@link ZrAdapter} works with. */
export interface ZrAdapterOptions {
  readonly system: string;
  readonly api: CarrierApi;
  readonly creator: ParcelCreator;
  readonly reader: ParcelReader;
  readonly prices: PriceReader;
  /** How many cm³ the carrier bills as one kilogram. */
  readonly volumetricCm3PerKg: number;
}

/**
 * The adapter of ZR Express (P5.S6), built from its official docs only (API-SOURCE.md). Whatever is not surely a no is
 * left open, so no unclear answer makes a second parcel.
 */
export class ZrAdapter implements CarrierAdapter {
  readonly system: string;
  readonly experimental = true;
  readonly form = ZR_FORM;
  readonly capabilities: CarrierCapabilities;

  constructor(private readonly options: ZrAdapterOptions) {
    this.system = options.system;
    this.capabilities = {
      usesNetwork: true,
      idempotentReference: false,
      validation: true,
      // The docs only give HTML labels, so ours is printed.
      ownLabel: false,
      manualStatus: false,
      undispatch: true,
      webhook: true,
      polling: true,
      prices: true,
      supportsExchange: true,
      volumetric: true,
      volumetricCm3PerKg: options.volumetricCm3PerKg,
      lateCreateSeconds: LATE_CREATE_SECONDS,
    };
  }

  /** One small read that wants both the key and the account's id; its row does not matter. */
  async validateCredentials(account: CarrierAccountView, call: CarrierCall): Promise<void> {
    const schema = z.object({ items: z.array(z.unknown()) });
    const body = { pageNumber: 1, pageSize: 1 };
    const asked = { method: 'POST', path: 'territories/search', body, schema, operation: 'check' } as const;
    await this.options.api.ask(account, asked, call);
  }

  createParcels(
    account: CarrierAccountView,
    parcels: readonly ParcelInput[],
    call: CarrierCall,
  ): Promise<readonly ParcelOutcome[]> {
    return this.options.creator.create(account, parcels, call);
  }

  findParcel(account: CarrierAccountView, reference: string, call: CarrierCall): Promise<ParcelOutcome | null> {
    return this.options.reader.byReference(account, reference, call);
  }

  /** The carrier deletes by its own id only, so a parcel we know by its number is looked up first. */
  async cancel(account: CarrierAccountView, parcel: ParcelRef, call: CarrierCall): Promise<boolean> {
    const { api, reader } = this.options;
    const id = parcel.carrierParcelId ?? (await reader.parcel(account, parcel, { operation: 'cancel', call })).id;
    const path = `parcels/${encodeURIComponent(id)}`;
    const { status, body } = await api.send(account, { method: 'DELETE', path }, call);
    if (isSuccess(status) || status === HTTP_NOT_FOUND) return true;
    if (isRefusal(status, carrierJsonOf(body))) return false;
    throw api.unreadable('cancel', status);
  }

  async validate(
    account: CarrierAccountView,
    parcels: readonly ParcelRef[],
    call: CarrierCall,
  ): Promise<readonly string[]> {
    const validated: string[] = [];
    for (const parcel of parcels) {
      if (await this.isReady(account, parcel, call)) validated.push(parcel.trackingNumber);
    }
    return validated;
  }

  getStatuses(
    account: CarrierAccountView,
    parcels: readonly ParcelRef[],
    call: CarrierCall,
  ): Promise<readonly ParcelStatusEvent[]> {
    return this.options.reader.events(account, parcels, call);
  }

  syncPrices(account: CarrierAccountView, call: CarrierCall): Promise<readonly CarrierRate[]> {
    return this.options.prices.read(account, call);
  }

  /** The body says it all, so the account is not read. */
  parseWebhook(_account: unknown, { rawBody }: Pick<CarrierWebhookRequest, 'rawBody'>): readonly ParcelStatusEvent[] {
    const { events, isWhole } = eventsOf(rawBody);
    if (!isWhole) this.options.api.unreadable('webhook');
    return events;
  }

  /** Whether the parcel is ready now. It is read first: moving one that already left could bring it back to the start. */
  private async isReady(account: CarrierAccountView, parcel: ParcelRef, call: CarrierCall): Promise<boolean> {
    const { api, reader } = this.options;
    const { id: parcelId, state } = await reader.parcel(account, parcel, { operation: 'statuses', call });
    const waits = isWaiting(state.name);
    if (waits === false) return true;
    const newStateId = await reader.stateId(account, STATE_NAMES.ready, call);
    if (waits === null || newStateId === null) throw api.unreadable('statuses');
    const move = { method: 'PATCH', path: `parcels/${parcelId}/state`, body: { parcelId, newStateId } } as const;
    const { status, body } = await api.send(account, move, call);
    if (isSuccess(status)) return true;
    if (isRefusal(status, carrierJsonOf(body))) return false;
    throw api.unreadable('statuses', status);
  }
}

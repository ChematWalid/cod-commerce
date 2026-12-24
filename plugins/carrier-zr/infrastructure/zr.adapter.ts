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
import { LATE_CREATE_SECONDS } from '../domain/constants';
import { ZR_FORM } from '../domain/form';
import { isSuccess, PARCEL_NOT_FOUND, problemTitleOf } from '../domain/problems';
import { eventsOf } from '../domain/webhook';
import type { ParcelCreator } from './parcel-creator';
import type { ParcelReader } from './parcel-reader';
import type { ParcelValidator } from './parcel-validator';
import type { PriceReader } from './price-reader';

const HTTP_NOT_FOUND = 404;

/** What {@link ZrAdapter} works with. */
export interface ZrAdapterOptions {
  readonly system: string;
  readonly api: CarrierApi;
  readonly creator: ParcelCreator;
  readonly reader: ParcelReader;
  readonly validator: ParcelValidator;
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
    return this.options.reader.byReference(account, { reference }, call);
  }

  /** The carrier deletes by its own id only, so a parcel we know by its number is looked up first. */
  async cancel(account: CarrierAccountView, parcel: ParcelRef, call: CarrierCall): Promise<boolean> {
    const { api, reader } = this.options;
    const id = parcel.carrierParcelId ?? (await reader.idOf(account, parcel.trackingNumber, call));
    const path = `parcels/${encodeURIComponent(id)}`;
    const { status, body } = await api.send(account, { method: 'DELETE', path }, call);
    if (isSuccess(status)) return true;
    const title = problemTitleOf(status, carrierJsonOf(body));
    // Any other 404 may come from something in between, and another login never had the parcel: it may still go out.
    if (status === HTTP_NOT_FOUND && title === PARCEL_NOT_FOUND && parcel.isSameLogin === true) return true;
    if (status !== HTTP_NOT_FOUND && title !== null) return false;
    throw api.unreadable('cancel', status);
  }

  validate(account: CarrierAccountView, parcels: readonly ParcelRef[], call: CarrierCall): Promise<readonly string[]> {
    return this.options.validator.validate(account, parcels, call);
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
}

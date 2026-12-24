import type { AdapterOperation, AdapterSignals, CarrierPlaces, CreateGate } from '@cod/plugin-carriers';
import {
  type CarrierAccountView,
  type CarrierAdapter,
  CarrierAuthError,
  type CarrierCall,
  type CarrierCapabilities,
  type CarrierField,
  type CarrierRate,
  CarrierRateLimitedError,
  DomainError,
  type ParcelInput,
  type ParcelOutcome,
  type ParcelRef,
  type ParcelRejection,
  type ParcelStatusEvent,
} from '@cod/shared';
import { createAnswer, feesAnswer, simpleAnswer, tokenAnswer } from '../domain/answers';
import { LATE_CREATE_SECONDS, REJECTION_DETAILS as D, VALIDATE_BATCH } from '../domain/constants';
import { type CreateVerdict, verdictOf } from '../domain/create-answer';
import { ratesOf } from '../domain/fees';
import { type EcotrackParcel, payloadOf } from '../domain/parcel-payload';
import { isCancelled, isWaiting } from '../domain/statuses';
import type { Destinations } from './destinations';
import type { EcotrackApi } from './ecotrack-api';
import type { ParcelFinder } from './parcel-finder';
import type { ParcelValidator } from './parcel-validator';
import type { StatusReader } from './status-reader';

/** What {@link EcotrackAdapter} works with. */
export interface EcotrackAdapterOptions {
  readonly system: string;
  readonly form: readonly CarrierField[];
  readonly api: EcotrackApi;
  readonly destinations: Destinations;
  readonly finder: ParcelFinder;
  readonly validator: ParcelValidator;
  readonly statuses: StatusReader;
  readonly places: CarrierPlaces;
  readonly gate: CreateGate;
  readonly signals: AdapterSignals;
}

type Rejected = Extract<ParcelOutcome, { kind: 'rejected' }>;
type Prepared = { readonly ok: true; readonly payload: EcotrackParcel } | { readonly ok: false; readonly no: Rejected };

const rejected = (
  reference: string,
  detail: string | null,
  reason: ParcelRejection['reason'] = 'carrierRejected',
): Rejected => ({ kind: 'rejected', reference, reason, detail });

/** The errors that say the carrier did nothing and stop the whole call: they are for the account, not one parcel. */
const isAboutAccount = (error: unknown): boolean =>
  error instanceof CarrierAuthError || error instanceof CarrierRateLimitedError;

/**
 * The adapter of one company on the Ecotrack platform (P5.S5), built from its public API docs (API-SOURCE.md) and never
 * run against it. Whatever is not surely a no is left open, so no unclear answer makes a second parcel.
 */
export class EcotrackAdapter implements CarrierAdapter {
  readonly system: string;
  readonly experimental = true;
  readonly form: readonly CarrierField[];
  readonly capabilities: CarrierCapabilities = {
    usesNetwork: true,
    idempotentReference: false,
    validation: true,
    ownLabel: true,
    manualStatus: false,
    undispatch: true,
    webhook: false,
    polling: true,
    prices: true,
    supportsExchange: true,
    validateBatchSize: VALIDATE_BATCH,
    lateCreateSeconds: LATE_CREATE_SECONDS,
  };

  constructor(private readonly options: EcotrackAdapterOptions) {
    this.system = options.system;
    this.form = options.form;
  }

  async validateCredentials(account: CarrierAccountView, call: CarrierCall): Promise<void> {
    const { api } = this.options;
    const asked = { method: 'GET', path: 'validate/token', schema: tokenAnswer, hasTokenInUrl: true } as const;
    const answer = await api.ask(account, { ...asked, operation: 'check' }, call);
    if (!answer.ok || !answer.data.success) throw new CarrierAuthError();
  }

  async createParcels(
    account: CarrierAccountView,
    parcels: readonly ParcelInput[],
    call: CarrierCall,
  ): Promise<readonly ParcelOutcome[]> {
    const outcomes: ParcelOutcome[] = [];
    const payloads: EcotrackParcel[] = [];
    // One at a time: they share the carrier's lists, which the first one fetches.
    for (const parcel of parcels) {
      const prepared = await this.prepare(account, parcel, call);
      if (prepared.ok) payloads.push(prepared.payload);
      else outcomes.push(prepared.no);
    }
    if (payloads.length === 0) return outcomes;
    const body = { orders: Object.fromEntries(payloads.map((payload, index) => [index, payload])) };
    const asked = { method: 'POST', path: 'create/orders', body, schema: createAnswer, operation: 'create' } as const;
    const answer = await this.options.api.ask(account, asked, call);
    for (const { reference } of payloads) {
      const verdict: CreateVerdict = answer.ok
        ? verdictOf(answer.data, reference)
        : { kind: 'refused', reason: 'carrierRejected', isSure: false };
      const outcome = await this.outcomeOf(account, { verdict, reference }, call);
      if (outcome !== null) outcomes.push(outcome);
    }
    return outcomes;
  }

  /**
   * A cancelled parcel answers `rejected`: the carrier will not carry it, so its reference is free again. One found
   * waiting is not validated, which is final: it may carry an older version of the order.
   */
  async findParcel(account: CarrierAccountView, reference: string, call: CarrierCall): Promise<ParcelOutcome | null> {
    const row = await this.options.finder.find(account, reference, call);
    if (row === null) return null;
    if (isCancelled(row.status)) return rejected(reference, D.cancelled);
    const awaitingValidation = isWaiting(row.status);
    return { kind: 'accepted', reference, trackingNumber: row.tracking, carrierParcelId: null, awaitingValidation };
  }

  async validate(
    account: CarrierAccountView,
    parcels: readonly ParcelRef[],
    call: CarrierCall,
  ): Promise<readonly string[]> {
    const validated: string[] = [];
    for (const { trackingNumber } of parcels) {
      if (await this.options.validator.validate(account, trackingNumber, call)) validated.push(trackingNumber);
    }
    return validated;
  }

  /** The carrier deletes a parcel until it is validated; after that the merchant can only ask it for a return. */
  async cancel(account: CarrierAccountView, parcel: ParcelRef, call: CarrierCall): Promise<boolean> {
    const { api, statuses, validator } = this.options;
    const path = `delete/order?tracking=${encodeURIComponent(parcel.trackingNumber)}`;
    const asked = { method: 'DELETE', path, schema: simpleAnswer, operation: 'cancel' } as const;
    const answer = await api.ask(account, asked, call);
    // An unknown number was deleted before, unless another login made it: then the parcel may well be on its way. The
    // docs do not say what else a refused deletion means, so the question is put again on its own.
    if (!answer.ok) return parcel.isSameLogin === true && (await statuses.isUnknown(account, parcel, call));
    if (answer.data.success) return true;
    const status = await validator.statusOf(account, parcel.trackingNumber, call);
    return status !== null && isCancelled(status);
  }

  getStatuses(
    account: CarrierAccountView,
    parcels: readonly ParcelRef[],
    call: CarrierCall,
  ): Promise<readonly ParcelStatusEvent[]> {
    return this.options.statuses.read(account, parcels, call);
  }

  /** One parcel a call, as the carrier prints them. */
  async getLabels(
    account: CarrierAccountView,
    [parcel, ...others]: readonly ParcelRef[],
    call: CarrierCall,
  ): Promise<Uint8Array | null> {
    if (parcel === undefined || others.length > 0) return null;
    const path = `get/order/label?tracking=${encodeURIComponent(parcel.trackingNumber)}`;
    return this.options.api.fetchPdf(account, path, call);
  }

  /** Null, which changes nothing, for a table without one usable price: `[]` would say that nowhere is served. */
  async syncPrices(account: CarrierAccountView, call: CarrierCall): Promise<readonly CarrierRate[] | null> {
    const { api, places, signals, system } = this.options;
    const asked = { method: 'GET', path: 'get/fees', schema: feesAnswer, operation: 'prices' } as const;
    const answer = await api.ask(account, asked, call);
    if (!answer.ok) throw api.unreadable('prices');
    const { rates, unreadable } = ratesOf(answer.data, await places.all());
    if (unreadable > 0) signals.problem({ system, operation: 'prices', problem: 'price_unreadable' });
    return rates.length === 0 ? null : rates;
  }

  /** What to send for one parcel, or why nothing is sent. Nothing is out yet, so even a failed lookup is a sure no. */
  private async prepare(account: CarrierAccountView, parcel: ParcelInput, call: CarrierCall): Promise<Prepared> {
    const { gate, destinations } = this.options;
    const { reference, storeId } = parcel;
    if (!(await gate.isOpen(storeId))) return { ok: false, no: rejected(reference, D.notOpen) };
    try {
      const to = await destinations.resolve(account, parcel, call);
      if (!to.ok) return { ok: false, no: rejected(reference, null, to.reason) };
      return { ok: true, payload: payloadOf(parcel, to.route) };
    } catch (error: unknown) {
      if (isAboutAccount(error)) throw error;
      this.reportFault(error, 'places');
      return { ok: false, no: rejected(reference, D.placesUnreadable) };
    }
  }

  /** The outcome of one parcel that was sent, or null when only a later lookup can tell. */
  private async outcomeOf(
    account: CarrierAccountView,
    { verdict, reference }: { readonly verdict: CreateVerdict; readonly reference: string },
    call: CarrierCall,
  ): Promise<ParcelOutcome | null> {
    if (verdict.kind === 'accepted') {
      return this.accepted(account, { reference, trackingNumber: verdict.trackingNumber }, call);
    }
    if (verdict.kind === 'unclear') {
      this.options.api.unreadable('create');
      return null;
    }
    const refused = rejected(reference, D.refused, verdict.reason);
    if (verdict.isSure) return refused;
    try {
      // The refusal may mean "this reference exists": then the parcel is there, and refusing it would make a second.
      const found = (await this.findParcel(account, reference, call)) ?? refused;
      return found.kind === 'accepted' ? { ...found, alreadyExisted: true } : found;
    } catch (error: unknown) {
      // The create is out, so no error of the lookup may say that nothing was made.
      this.reportFault(error, 'find');
      return null;
    }
  }

  /** A parcel just made: validated at once when the account says so, else waiting for a member to do it. */
  private async accepted(
    account: CarrierAccountView,
    parcel: { readonly reference: string; readonly trackingNumber: string },
    call: CarrierCall,
  ): Promise<ParcelOutcome> {
    const isValidated =
      account.autoValidate && (await this.options.validator.tryValidate(account, parcel.trackingNumber, call));
    return { kind: 'accepted', ...parcel, carrierParcelId: null, awaitingValidation: !isValidated };
  }

  /** The typed errors were reported where they were made; anything else, such as our own database, is told here. */
  private reportFault(error: unknown, operation: AdapterOperation): void {
    if (!(error instanceof DomainError)) this.options.api.unreadable(operation);
  }
}

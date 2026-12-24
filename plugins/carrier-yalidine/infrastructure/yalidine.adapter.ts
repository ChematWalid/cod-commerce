import type { AdapterOperation, CarrierApi, CreateGate } from '@cod/plugin-carriers';
import {
  type CarrierAccountView,
  type CarrierAdapter,
  CarrierAuthError,
  type CarrierCall,
  type CarrierCapabilities,
  type CarrierRate,
  CarrierRateLimitedError,
  type CarrierWebhookRequest,
  DomainError,
  type ParcelInput,
  type ParcelOutcome,
  type ParcelRef,
  type ParcelRejection,
  type ParcelStatusEvent,
} from '@cod/shared';
import { z } from 'zod';
import { type CarrierParcelRow, deleteAnswer, labelList, parcelList } from '../domain/answers';
import { LATE_CREATE_SECONDS, REJECTION_DETAILS as D } from '../domain/constants';
import { createAnswer, verdictOf } from '../domain/create-answer';
import { YALIDINE_FORM } from '../domain/form';
import { labelUrlOf } from '../domain/label-url';
import { payloadOf, type YalidineParcel } from '../domain/parcel-payload';
import { isCancelled, presentEventOf } from '../domain/statuses';
import { eventsOf } from '../domain/webhook';
import type { Destinations } from './destinations';
import type { PriceReader } from './price-reader';

/** What {@link YalidineAdapter} works with. */
export interface YalidineAdapterOptions {
  readonly system: string;
  readonly api: CarrierApi;
  readonly destinations: Destinations;
  readonly prices: PriceReader;
  readonly gate: CreateGate;
  /** The most the carrier collects for one parcel, whole DZD. */
  readonly maxCollect: number;
  /** The offset of a time the carrier writes without one. */
  readonly utcOffset: string;
  /** The sites a label may be fetched from. */
  readonly labelHosts: readonly string[];
  /** Milliseconds since the epoch. */
  readonly now: () => number;
}

type Rejected = Extract<ParcelOutcome, { kind: 'rejected' }>;
type Prepared = { readonly ok: true; readonly payload: YalidineParcel } | { readonly ok: false; readonly no: Rejected };

const rejected = (
  reference: string,
  detail: string | null,
  reason: ParcelRejection['reason'] = 'carrierRejected',
): Rejected => ({ kind: 'rejected', reference, reason, detail });

const accepted = (reference: string, trackingNumber: string): ParcelOutcome => ({
  kind: 'accepted',
  reference,
  trackingNumber,
  carrierParcelId: null,
  awaitingValidation: false,
});

const pathOf = (trackingNumber: string): string => `parcels/${encodeURIComponent(trackingNumber)}`;

/** The errors that say the carrier did nothing and stop the whole call: they are for the account, not one parcel. */
const isAboutAccount = (error: unknown): boolean =>
  error instanceof CarrierAuthError || error instanceof CarrierRateLimitedError;

/**
 * The adapter of one company on the Yalidine platform (P5.S4), built from third-party descriptions of its API
 * (API-SOURCE.md). Whatever is not surely a no is left open, so no unclear answer makes a second parcel.
 */
export class YalidineAdapter implements CarrierAdapter {
  readonly system: string;
  readonly experimental = true;
  readonly form = YALIDINE_FORM;
  readonly capabilities: CarrierCapabilities = {
    usesNetwork: true,
    idempotentReference: false,
    validation: false,
    ownLabel: true,
    manualStatus: false,
    undispatch: true,
    webhook: true,
    polling: true,
    pollBatchSize: 1,
    prices: true,
    supportsExchange: true,
    lateCreateSeconds: LATE_CREATE_SECONDS,
  };

  constructor(private readonly options: YalidineAdapterOptions) {
    this.system = options.system;
  }

  /** One small authenticated read; its rows do not matter. */
  async validateCredentials(account: CarrierAccountView, call: CarrierCall): Promise<void> {
    const schema = z.object({ data: z.array(z.unknown()) });
    await this.options.api.ask(
      account,
      { method: 'GET', path: 'wilayas/?page_size=1', schema, operation: 'check' },
      call,
    );
  }

  async createParcels(
    account: CarrierAccountView,
    parcels: readonly ParcelInput[],
    call: CarrierCall,
  ): Promise<readonly ParcelOutcome[]> {
    const outcomes: ParcelOutcome[] = [];
    const payloads: YalidineParcel[] = [];
    // One at a time: they share the carrier's lists, which the first one fetches.
    for (const parcel of parcels) {
      const prepared = await this.prepare(account, parcel, call);
      if (prepared.ok) payloads.push(prepared.payload);
      else outcomes.push(prepared.no);
    }
    if (payloads.length === 0) return outcomes;
    const answer = await this.options.api.ask(
      account,
      { method: 'POST', path: 'parcels/', body: payloads, schema: createAnswer, operation: 'create' },
      call,
    );
    for (const { order_id: reference } of payloads) {
      const outcome = await this.outcomeOf(account, { answer, reference }, call);
      if (outcome !== null) outcomes.push(outcome);
    }
    return outcomes;
  }

  /** A cancelled parcel answers `rejected`: the carrier will not carry it, so its reference is free again. */
  async findParcel(account: CarrierAccountView, reference: string, call: CarrierCall): Promise<ParcelOutcome | null> {
    const { api } = this.options;
    const path = `parcels/?order_id=${encodeURIComponent(reference)}`;
    const { data, total_data: total } = await api.ask(
      account,
      { method: 'GET', path, schema: parcelList, operation: 'find' },
      call,
    );
    const [row, ...others] = data;
    if (row === undefined && total === 0) return null;
    if (row?.order_id !== reference || others.length > 0) throw api.unreadable('find');
    return isCancelled(row.last_status) ? rejected(reference, D.cancelled) : accepted(reference, row.tracking);
  }

  async cancel(account: CarrierAccountView, { trackingNumber }: ParcelRef, call: CarrierCall): Promise<boolean> {
    const path = pathOf(trackingNumber);
    const answer = await this.options.api.ask(
      account,
      { method: 'DELETE', path, schema: deleteAnswer, operation: 'cancel' },
      call,
    );
    if (answer.some(({ tracking, deleted }) => tracking === trackingNumber && deleted)) return true;
    // "Not deleted" is also what an earlier cancel gets, so the parcel itself has the last word.
    const row = await this.rowOf(account, { trackingNumber, operation: 'cancel' }, call);
    if (row === undefined) throw this.options.api.unreadable('cancel');
    return isCancelled(row.last_status);
  }

  /** One parcel a request: no source names a filter for several. One missing from the list says nothing. */
  async getStatuses(
    account: CarrierAccountView,
    parcels: readonly ParcelRef[],
    call: CarrierCall,
  ): Promise<readonly ParcelStatusEvent[]> {
    const events: ParcelStatusEvent[] = [];
    for (const { trackingNumber } of parcels) {
      const askedAt = new Date(this.options.now()).toISOString();
      const row = await this.rowOf(account, { trackingNumber, operation: 'statuses' }, call);
      if (row !== undefined) events.push(presentEventOf(row, askedAt));
    }
    return events;
  }

  syncPrices(account: CarrierAccountView, call: CarrierCall): Promise<readonly CarrierRate[] | null> {
    return this.options.prices.read(account, call);
  }

  /** One parcel a call: we cannot join two PDFs. Null, reported, for a label that is not a PDF on a known site. */
  async getLabels(
    account: CarrierAccountView,
    [parcel, ...others]: readonly ParcelRef[],
    call: CarrierCall,
  ): Promise<Uint8Array | null> {
    if (parcel === undefined || others.length > 0) return null;
    const { api, labelHosts } = this.options;
    const path = pathOf(parcel.trackingNumber);
    const asked = { method: 'GET', path, schema: labelList, operation: 'labels' } as const;
    const { data } = await api.ask(account, asked, call);
    const url = labelUrlOf(data.find(({ tracking }) => tracking === parcel.trackingNumber)?.label, labelHosts);
    if (url !== null) return api.fetchPdf(url, call);
    api.unreadable('labels');
    return null;
  }

  /** The body says it all, so the account is not read. */
  parseWebhook(_account: unknown, { rawBody }: Pick<CarrierWebhookRequest, 'rawBody'>): readonly ParcelStatusEvent[] {
    const { events, isWhole } = eventsOf(rawBody, this.options.utcOffset);
    if (!isWhole) this.options.api.unreadable('webhook');
    return events;
  }

  private async rowOf(
    account: CarrierAccountView,
    { trackingNumber, operation }: { trackingNumber: string; operation: AdapterOperation },
    call: CarrierCall,
  ): Promise<CarrierParcelRow | undefined> {
    const asked = { method: 'GET', path: pathOf(trackingNumber), schema: parcelList, operation } as const;
    const { data } = await this.options.api.ask(account, asked, call);
    return data.find(({ tracking }) => tracking === trackingNumber);
  }

  /** What to send for one parcel, or why nothing is sent. Nothing is out yet, so even a failed lookup is a sure no. */
  private async prepare(account: CarrierAccountView, parcel: ParcelInput, call: CarrierCall): Promise<Prepared> {
    const { gate, maxCollect, destinations } = this.options;
    const { reference, collect, storeId } = parcel;
    if (!(await gate.isOpen(storeId))) return { ok: false, no: rejected(reference, D.notOpen) };
    if (collect > maxCollect) return { ok: false, no: rejected(reference, D.overMaximum) };
    try {
      const from = await destinations.departureOf(account, call);
      if (from === null) return { ok: false, no: rejected(reference, D.departureUnknown) };
      const to = await destinations.resolve(account, parcel, call);
      if (!to.ok) return { ok: false, no: rejected(reference, null, to.reason) };
      return { ok: true, payload: payloadOf(parcel, { ...to, from: from.name }) };
    } catch (error: unknown) {
      if (isAboutAccount(error)) throw error;
      this.reportFault(error, 'places');
      return { ok: false, no: rejected(reference, D.placesUnreadable) };
    }
  }

  /** The outcome of one parcel that was sent, or null when only a later lookup can tell. */
  private async outcomeOf(
    account: CarrierAccountView,
    { answer, reference }: { answer: z.output<typeof createAnswer>; reference: string },
    call: CarrierCall,
  ): Promise<ParcelOutcome | null> {
    const verdict = verdictOf(answer, reference);
    if (verdict.kind === 'accepted') return accepted(reference, verdict.trackingNumber);
    if (verdict.kind === 'unclear') {
      this.options.api.unreadable('create');
      return null;
    }
    try {
      // A refusal may mean "this order_id exists": then the parcel is there, and refusing it would make a second.
      const found = await this.findParcel(account, reference, call);
      // Found, not made by this create: the handover checks it is not of an older order (issue 691).
      if (found?.kind === 'accepted') return { ...found, alreadyExisted: true };
      return found ?? (verdict.namesParcel ? null : rejected(reference, D.refused));
    } catch (error: unknown) {
      // The create is out, so no error of the lookup may say that nothing was made.
      this.reportFault(error, 'find');
      return null;
    }
  }

  /** The typed errors were reported where they were made; anything else, such as our own database, is told here. */
  private reportFault(error: unknown, operation: AdapterOperation): void {
    if (!(error instanceof DomainError)) this.options.api.unreadable(operation);
  }
}

import { type AdapterSignals, type CarrierApi, type CarrierPlaces, type CreateGate, isPdf } from '@cod/plugin-carriers';
import {
  type CarrierAccountView,
  type CarrierAdapter,
  CarrierAuthError,
  type CarrierCall,
  type CarrierCapabilities,
  type CarrierHttpResponse,
  carrierJsonOf,
  type CarrierRate,
  CarrierRateLimitedError,
  DomainError,
  type ParcelInput,
  type ParcelOutcome,
  type ParcelRef,
  type ParcelRejection,
  type ParcelStatusEvent,
} from '@cod/shared';
import {
  addsFee,
  communeList,
  createAnswer,
  feeList,
  historyList,
  missingParameter,
  orderDetails,
  parcelHistory,
  statusChange,
} from '../domain/answers';
import { CANCEL_STATUS, CHECK_WILAYA, LATE_CREATE_SECONDS, REJECTION_DETAILS as D, SYSTEM } from '../domain/constants';
import { ELOGISTIA_FORM } from '../domain/form';
import { paramsOf } from '../domain/parcel-params';
import { ratesOf } from '../domain/rates';
import { eventsOf, hasLeftSeller, isCancelled } from '../domain/statuses';
import { ELOGISTIA_SYSTEM } from '../domain/systems';
import { communesPath, type Destinations } from './destinations';
import { signedPathOf } from './signed-path';

const HTTP_OK = 200;
const HTTP_CREATED = 201;
const HTTP_BAD_REQUEST = 400;
const HTTP_NOT_FOUND = 404;

/** What {@link ElogistiaAdapter} works with. */
export interface ElogistiaAdapterOptions {
  readonly api: CarrierApi;
  readonly destinations: Destinations;
  readonly places: CarrierPlaces;
  readonly signals: AdapterSignals;
  readonly gate: CreateGate;
  /** The offset of a time, which the carrier writes without one. */
  readonly utcOffset: string;
  /** Parcels per status request. */
  readonly trackingBatch: number;
}

type Params = Readonly<Record<string, string>>;
type Prepared = { readonly ok: true; readonly params: Params } | { readonly ok: false; readonly no: ParcelOutcome };

const rejected = (
  reference: string,
  detail: string | null,
  reason: ParcelRejection['reason'] = 'carrierRejected',
): ParcelOutcome => ({ kind: 'rejected', reference, reason, detail });

const isUsable = ({ status }: CarrierHttpResponse): boolean => status === HTTP_OK || status === HTTP_CREATED;

/** The errors that say the carrier did nothing and stop the whole call: they are for the account, not one parcel. */
const isAboutAccount = (error: unknown): boolean =>
  error instanceof CarrierAuthError || error instanceof CarrierRateLimitedError;

/**
 * The Elogistia adapter (P5.S7), built from documents that are very probably the carrier's own (API-SOURCE.md). They
 * describe no error and no lookup by our reference: whatever is not surely a no is left open, and there is no
 * `findParcel`, so the merchant settles an unanswered create (D5701, D5709).
 */
export class ElogistiaAdapter implements CarrierAdapter {
  readonly system = SYSTEM;
  readonly experimental = true;
  readonly form = ELOGISTIA_FORM;
  readonly capabilities: CarrierCapabilities = {
    usesNetwork: true,
    idempotentReference: false,
    validation: false,
    ownLabel: true,
    manualStatus: false,
    undispatch: true,
    webhook: false,
    polling: true,
    prices: true,
    supportsExchange: false,
    lateCreateSeconds: LATE_CREATE_SECONDS,
    // One request a poll.
    pollBatchSize: ELOGISTIA_SYSTEM.trackingBatch,
  };

  constructor(private readonly options: ElogistiaAdapterOptions) {}

  /** One small authenticated read; its rows do not matter. */
  async validateCredentials(account: CarrierAccountView, call: CarrierCall): Promise<void> {
    const path = communesPath(account, CHECK_WILAYA);
    const asked = { method: 'GET', path, schema: communeList, operation: 'check' } as const;
    await this.options.api.ask(account, asked, call);
  }

  /** One request a parcel: the carrier takes no more. */
  async createParcels(
    account: CarrierAccountView,
    parcels: readonly ParcelInput[],
    call: CarrierCall,
  ): Promise<readonly ParcelOutcome[]> {
    const outcomes: ParcelOutcome[] = [];
    let isAnySent = false;
    for (const parcel of parcels) {
      try {
        const prepared = await this.prepare(account, parcel, call);
        const outcome = prepared.ok ? await this.create(account, prepared.params, call) : prepared.no;
        isAnySent ||= prepared.ok;
        if (outcome !== null) outcomes.push(outcome);
      } catch (error: unknown) {
        // Once a create is out, no error may say that nothing was made: the parcels left count as possibly created.
        if (isAnySent && error instanceof DomainError) break;
        throw error;
      }
    }
    return outcomes;
  }

  /**
   * True only for a parcel the carrier never had: after the pickup `cancelled` may be a mere label, and sending the
   * order again would make a second real parcel. Our own status may be hours old, so the history is read first. The
   * carrier's yes counts only when it names this parcel as cancelled; if not, the parcel itself has the last word.
   */
  async cancel(account: CarrierAccountView, { trackingNumber }: ParcelRef, call: CarrierCall): Promise<boolean> {
    const { api } = this.options;
    if (await this.hasLeft(account, trackingNumber, call)) return false;
    const path = signedPathOf(account, 'updateOrdersStatus', { tracking: trackingNumber, status: CANCEL_STATUS });
    const response = await api.send(account, { method: 'GET', path }, call);
    const change = statusChange.safeParse(carrierJsonOf(response.body)).data;
    if (isUsable(response) && change?.tracking === trackingNumber && isCancelled(change.new_statue.label)) return true;
    const details = signedPathOf(account, 'getOrders', { tracking: trackingNumber });
    const asked = { method: 'GET', path: details, schema: orderDetails, operation: 'cancel' } as const;
    const { rows } = await api.ask(account, asked, call);
    const order = rows.find(({ Tracking }) => Tracking === trackingNumber);
    if (order === undefined) throw api.unreadable('cancel');
    return isCancelled(order.Status);
  }

  async getStatuses(
    account: CarrierAccountView,
    parcels: readonly ParcelRef[],
    call: CarrierCall,
  ): Promise<readonly ParcelStatusEvent[]> {
    const { trackingBatch } = this.options;
    const events: ParcelStatusEvent[] = [];
    for (let start = 0; start < parcels.length; start += trackingBatch) {
      const batch = parcels.slice(start, start + trackingBatch).map(({ trackingNumber }) => trackingNumber);
      events.push(...(await this.historyOf(account, batch, call)));
    }
    return events;
  }

  /** One parcel a call: we cannot join two PDFs. Null, reported, for an answer that is not a PDF. */
  async getLabels(
    account: CarrierAccountView,
    [parcel, ...others]: readonly ParcelRef[],
    call: CarrierCall,
  ): Promise<Uint8Array | null> {
    if (parcel === undefined || others.length > 0) return null;
    const { api } = this.options;
    const path = signedPathOf(account, 'printBordereau_10x15', { tracking: parcel.trackingNumber });
    const response = await api.send(account, { method: 'GET', path, accept: '*/*' }, call);
    if (isUsable(response) && isPdf(response.body)) return response.body;
    api.unreadable('labels', response.status);
    return null;
  }

  async syncPrices(account: CarrierAccountView, call: CarrierCall): Promise<readonly CarrierRate[]> {
    const { api, places, signals } = this.options;
    const path = signedPathOf(account, 'getShippingCost');
    // Asked afresh: the list kept for dispatches may be hours old.
    const fees = await api.ask(account, { method: 'GET', path, schema: feeList, operation: 'prices' }, call);
    const { rates, unreadable } = ratesOf(fees.rows, await places.all());
    if (unreadable + fees.unreadable > 0)
      signals.problem({ system: SYSTEM, operation: 'prices', problem: 'price_unreadable' });
    return rates;
  }

  /** What to send for one parcel, or why nothing is sent. Nothing is out yet, so even a failed lookup is a sure no. */
  private async prepare(account: CarrierAccountView, parcel: ParcelInput, call: CarrierCall): Promise<Prepared> {
    const { gate, destinations, api } = this.options;
    const { reference, storeId } = parcel;
    if (!(await gate.isOpen(storeId))) return { ok: false, no: rejected(reference, D.notOpen) };
    try {
      const destination = await destinations.resolve(account, parcel, call);
      if (!destination.ok) return { ok: false, no: rejected(reference, null, destination.reason) };
      return { ok: true, params: paramsOf(parcel, destination.to) };
    } catch (error: unknown) {
      if (isAboutAccount(error)) throw error;
      // The typed errors were reported where they were made; anything else, such as our own database, is told here.
      if (!(error instanceof DomainError)) api.unreadable('places');
      return { ok: false, no: rejected(reference, D.placesUnreadable) };
    }
  }

  /** The outcome of one parcel that was sent, or null when nobody can tell. */
  private async create(account: CarrierAccountView, params: Params, call: CarrierCall): Promise<ParcelOutcome | null> {
    const { api, signals } = this.options;
    const reference = params['IdCommande'] ?? '';
    const response = await api.send(
      account,
      { method: 'POST', path: signedPathOf(account, 'insertCommande', params) },
      call,
    );
    const body = carrierJsonOf(response.body);
    const made = isUsable(response) ? createAnswer.safeParse(body).data : undefined;
    if (made !== undefined) {
      if (addsFee(made)) signals.problem({ system: SYSTEM, operation: 'create', problem: 'fee_added' });
      const trackingNumber = made.success;
      return { kind: 'accepted', reference, trackingNumber, carrierParcelId: null, awaitingValidation: false };
    }
    if (response.status === HTTP_BAD_REQUEST && missingParameter.safeParse(body).success) {
      return rejected(reference, D.missingParameter);
    }
    api.unreadable('create', response.status);
    return null;
  }

  /**
   * Whether the carrier has, or had, the parcel.
   *
   * @throws {CarrierNoAnswerError}, reported, when its whole history cannot be read.
   */
  private async hasLeft(account: CarrierAccountView, trackingNumber: string, call: CarrierCall): Promise<boolean> {
    const { api, utcOffset } = this.options;
    const parcels = await this.listOf(account, [trackingNumber], call);
    if (parcels === null) return false;
    const own = parcels.filter((parcel) => parcelHistory.safeParse(parcel).data?.tracking === trackingNumber);
    const { events, isWhole } = eventsOf(own, utcOffset);
    if (own.length === 0 || !isWhole) throw api.unreadable('cancel');
    return hasLeftSeller(events);
  }

  /** The histories the carrier lists for these numbers; null when it has none yet for one of them. */
  private async listOf(
    account: CarrierAccountView,
    trackingNumbers: readonly string[],
    call: CarrierCall,
  ): Promise<readonly unknown[] | null> {
    const { api } = this.options;
    const path = signedPathOf(account, 'getManyTracking', { tracking: trackingNumbers.join(',') });
    const response = await api.send(account, { method: 'GET', path }, call);
    if (response.status === HTTP_NOT_FOUND) return null;
    const parcels = isUsable(response) ? historyList.safeParse(carrierJsonOf(response.body)).data : undefined;
    if (parcels === undefined) throw api.unreadable('statuses', response.status);
    return parcels;
  }

  private async historyOf(
    account: CarrierAccountView,
    trackingNumbers: readonly string[],
    call: CarrierCall,
  ): Promise<readonly ParcelStatusEvent[]> {
    const { api, utcOffset } = this.options;
    const parcels = await this.listOf(account, trackingNumbers, call);
    if (parcels === null) return this.historiesOneByOne(account, trackingNumbers, call);
    const { events, isWhole } = eventsOf(parcels, utcOffset);
    if (!isWhole) api.unreadable('statuses');
    return events.filter(({ trackingNumber }) => trackingNumbers.includes(trackingNumber));
  }

  /** A 404 says that a parcel has no history yet. Of several numbers it may be one, so each is then asked for alone. */
  private async historiesOneByOne(
    account: CarrierAccountView,
    trackingNumbers: readonly string[],
    call: CarrierCall,
  ): Promise<readonly ParcelStatusEvent[]> {
    if (trackingNumbers.length < 2) return [];
    const events: ParcelStatusEvent[] = [];
    for (const trackingNumber of trackingNumbers) {
      events.push(...(await this.historyOf(account, [trackingNumber], call)));
    }
    return events;
  }
}

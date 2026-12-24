import { type CarrierApi, type CreateGate, isPdf } from '@cod/plugin-carriers';
import {
  type CarrierAccountView,
  type CarrierAdapter,
  CarrierAuthError,
  type CarrierCall,
  type CarrierCapabilities,
  carrierJsonOf,
  CarrierRateLimitedError,
  DomainError,
  type ParcelInput,
  type ParcelOutcome,
  type ParcelRef,
  type ParcelRejection,
  type ParcelStatusEvent,
} from '@cod/shared';
import { createdOrder, statusChange, wilayaList } from '../domain/answers';
import {
  ABORT_REASON,
  ABORTED,
  LATE_CREATE_SECONDS,
  POLL_BATCH_SIZE,
  PRODUCTS_RETRY_SECONDS,
  REJECTION_DETAILS as D,
  RUN_MS,
  SHIPPED,
} from '../domain/constants';
import { MAYSTRO_FORM } from '../domain/form';
import { type MaystroOrder, payloadOf } from '../domain/order-payload';
import { type Destinations, WILAYAS_PATH } from './destinations';
import type { HistoryReader } from './history-reader';
import type { ProductSync } from './product-sync';

const HTTP_OK = 200;
const HTTP_CREATED = 201;
const HTTP_BAD_REQUEST = 400;
const HTTP_NOT_FOUND = 404;

/** What {@link MaystroAdapter} works with. */
export interface MaystroAdapterOptions {
  readonly system: string;
  readonly api: CarrierApi;
  /** The client of the host that makes orders and tells their history. */
  readonly orders: CarrierApi;
  readonly destinations: Destinations;
  readonly products: ProductSync;
  readonly histories: HistoryReader;
  readonly gate: CreateGate;
  /** The heaviest parcel the carrier takes. */
  readonly maxWeightGrams: number;
  readonly now: () => number;
}

type Rejected = Extract<ParcelOutcome, { kind: 'rejected' }>;
type Prepared = { readonly ok: true; readonly payload: MaystroOrder } | { readonly ok: false; readonly no: Rejected };

const rejected = (
  reference: string,
  detail: string | null,
  reason: ParcelRejection['reason'] = 'carrierRejected',
): Rejected => ({ kind: 'rejected', reference, reason, detail });

/** The errors that say the carrier did nothing and stop the whole call: they are for the account, not one parcel. */
const isAboutAccount = (error: unknown): boolean =>
  error instanceof CarrierAuthError || error instanceof CarrierRateLimitedError;

/**
 * The adapter of Maystro Delivery (P5.S6), built from its public documentation alone (API-SOURCE.md). The carrier
 * offers no lookup by our reference, so a create without a clear answer is left to a person and never sent again.
 */
export class MaystroAdapter implements CarrierAdapter {
  readonly system: string;
  readonly experimental = true;
  readonly form = MAYSTRO_FORM;
  readonly capabilities: CarrierCapabilities = {
    usesNetwork: true,
    idempotentReference: false,
    validation: false,
    ownLabel: true,
    manualStatus: false,
    undispatch: true,
    webhook: false,
    polling: true,
    prices: false,
    supportsExchange: false,
    lateCreateSeconds: LATE_CREATE_SECONDS,
    pollBatchSize: POLL_BATCH_SIZE,
  };

  constructor(private readonly options: MaystroAdapterOptions) {
    this.system = options.system;
  }

  /** One small authenticated read; its rows do not matter. */
  async validateCredentials(account: CarrierAccountView, call: CarrierCall): Promise<void> {
    const asked = { method: 'GET', path: WILAYAS_PATH, schema: wilayaList, operation: 'check' } as const;
    await this.options.api.ask(account, asked, call);
  }

  /** One request per parcel. A fault stops the rest, which are left out once an earlier parcel was made. */
  async createParcels(
    account: CarrierAccountView,
    parcels: readonly ParcelInput[],
    call: CarrierCall,
  ): Promise<readonly ParcelOutcome[]> {
    const outcomes: ParcelOutcome[] = [];
    for (const parcel of parcels) {
      try {
        const prepared = await this.prepare(account, parcel, call);
        outcomes.push(prepared.ok ? await this.create(account, prepared.payload, call) : prepared.no);
      } catch (error: unknown) {
        // An error speaks for the whole call, and would lose the number of a parcel that was made.
        if (!outcomes.some(({ kind }) => kind === 'accepted')) throw error;
        this.reportFault(error);
        break;
      }
    }
    return outcomes;
  }

  /**
   * True only when the order is aborted now and no driver ever had it: "aborted" is also what a failed delivery on its
   * way back is called, and taking that for a cancel would send the goods twice.
   */
  async cancel(account: CarrierAccountView, parcel: ParcelRef, call: CarrierCall): Promise<boolean> {
    const { carrierParcelId } = parcel;
    if (carrierParcelId === null) return false;
    const { api, histories } = this.options;
    if (await histories.wasShipped(account, parcel, call)) return false;
    const path = `shared/status/${encodeURIComponent(carrierParcelId)}/`;
    const change = { method: 'PATCH', path, body: { status: ABORTED, abort_reason: ABORT_REASON } } as const;
    const { status, body } = await api.send(account, change, call);
    if (status === HTTP_BAD_REQUEST || status === HTTP_NOT_FOUND) return false;
    const answer = status === HTTP_OK ? statusChange.safeParse(carrierJsonOf(body)) : undefined;
    if (answer?.success !== true) throw api.unreadable('cancel', status);
    // It may have left with a driver since its history was read.
    return answer.data.new_status === ABORTED && answer.data.old_status !== SHIPPED;
  }

  getStatuses(
    account: CarrierAccountView,
    parcels: readonly ParcelRef[],
    call: CarrierCall,
  ): Promise<readonly ParcelStatusEvent[]> {
    return this.options.histories.read(account, parcels, call);
  }

  /** One parcel a call, so a label always belongs to the parcel it is asked for. Null, reported, for no PDF. */
  async getLabels(
    account: CarrierAccountView,
    [parcel, ...others]: readonly ParcelRef[],
    call: CarrierCall,
  ): Promise<Uint8Array | null> {
    const id = parcel?.carrierParcelId ?? null;
    if (id === null || others.length > 0) return null;
    const { api } = this.options;
    const path = 'delivery/starter/v2/starter_bordureau/';
    // The documentation names no media type, so none is asked for.
    const asked = { method: 'POST', path, body: { orders_ids: [id] }, accept: '*/*' } as const;
    const { status, body } = await api.send(account, asked, call);
    if (status === HTTP_OK && isPdf(body)) return body;
    api.unreadable('labels', status);
    return null;
  }

  /** What to send for one parcel, or why nothing is sent. No order is out yet, so even a failed step is a sure no. */
  private async prepare(account: CarrierAccountView, parcel: ParcelInput, call: CarrierCall): Promise<Prepared> {
    const { gate, destinations, products, maxWeightGrams, now } = this.options;
    const { reference, storeId, weightGrams } = parcel;
    const startedAt = now();
    if (!(await gate.isOpen(storeId))) return { ok: false, no: rejected(reference, D.notOpen) };
    if ((weightGrams ?? 0) > maxWeightGrams) return { ok: false, no: rejected(reference, D.overWeight) };
    let failed: string = D.placesUnreadable;
    try {
      const to = await destinations.resolve(account, parcel, call);
      if (!to.ok) return { ok: false, no: rejected(reference, null, to.reason) };
      failed = D.productNotMade;
      const synced = await products.linesOf(account, parcel, call, startedAt);
      if (!synced.ok) return { ok: false, no: rejected(reference, synced.detail) };
      // An order sent this late could lose its answer, and then nobody knows whether it was made.
      if (now() - startedAt > RUN_MS) throw new CarrierRateLimitedError(PRODUCTS_RETRY_SECONDS);
      return { ok: true, payload: payloadOf(parcel, to, synced.lines) };
    } catch (error: unknown) {
      if (isAboutAccount(error)) throw error;
      this.reportFault(error);
      return { ok: false, no: rejected(reference, failed) };
    }
  }

  /** Sends one order. Only a 400 is a sure no; whatever else is not a whole yes may have made it. */
  private async create(account: CarrierAccountView, order: MaystroOrder, call: CarrierCall): Promise<ParcelOutcome> {
    const { orders } = this.options;
    const { external_order_id: reference } = order;
    const { status, body } = await orders.send(account, { method: 'POST', path: 'stores/orders/', body: order }, call);
    if (status === HTTP_BAD_REQUEST) return rejected(reference, D.refused);
    const made = status === HTTP_CREATED ? createdOrder.safeParse(carrierJsonOf(body)) : undefined;
    if (made?.success !== true) throw orders.unreadable('create', status);
    const { id: carrierParcelId, display_id: trackingNumber } = made.data;
    return { kind: 'accepted', reference, trackingNumber, carrierParcelId, awaitingValidation: false };
  }

  /** The typed errors were reported where they were made; anything else, such as our own database, is told here. */
  private reportFault(error: unknown): void {
    if (!(error instanceof DomainError)) this.options.api.unreadable('create');
  }
}

import type { CarrierApi } from '@cod/plugin-carriers';
import {
  type CarrierAccountView,
  type CarrierCall,
  carrierJsonOf,
  CarrierNoAnswerError,
  CarrierRateLimitedError,
  CarrierUnavailableError,
  type ParcelRef,
  type ParcelStatusEvent,
} from '@cod/shared';
import { type OrderHistory, orderHistory } from '../domain/answers';
import { RUN_MS, SHIPPED } from '../domain/constants';
import { eventsOf } from '../domain/statuses';

const HTTP_OK = 200;

/** What {@link HistoryReader} works with. */
export interface HistoryReaderOptions {
  /** The client of the orders host. */
  readonly orders: CarrierApi;
  readonly now: () => number;
  /** From 0 to 1. */
  readonly random: () => number;
}

/** The errors after which the next request would fare no better. */
const isOutage = (error: unknown): boolean =>
  error instanceof CarrierRateLimitedError ||
  error instanceof CarrierUnavailableError ||
  error instanceof CarrierNoAnswerError;

/** Reads the dated history of parcels, one request each. */
export class HistoryReader {
  constructor(private readonly options: HistoryReaderOptions) {}

  /**
   * The events of as many parcels as fit in one call; the rest are left out, for the next poll. It starts at a random
   * parcel and goes round, so that the last ones of a long list are not the ones left out every time.
   *
   * @throws the first fault when not one history could be read, and any refused login.
   */
  async read(
    account: CarrierAccountView,
    parcels: readonly ParcelRef[],
    call: CarrierCall,
  ): Promise<readonly ParcelStatusEvent[]> {
    const { now, random } = this.options;
    const startedAt = now();
    const first = Math.floor(random() * parcels.length);
    const events: ParcelStatusEvent[] = [];
    let isRead = false;
    let fault: CarrierNoAnswerError | undefined;
    for (const parcel of [...parcels.slice(first), ...parcels.slice(0, first)]) {
      if (now() - startedAt > RUN_MS) break;
      try {
        const history = await this.historyOf(account, parcel, call);
        if (history instanceof CarrierNoAnswerError) {
          fault ??= history;
          continue;
        }
        events.push(...eventsOf(parcel.trackingNumber, history));
        isRead = true;
      } catch (error: unknown) {
        if (!isRead || !isOutage(error)) throw error;
        // What was read counts; the next poll asks for the rest.
        break;
      }
    }
    if (!isRead && fault !== undefined) throw fault;
    return events;
  }

  /**
   * Whether a driver has, or had, the parcel.
   *
   * @throws {CarrierNoAnswerError}, reported, when its history cannot be read.
   */
  async wasShipped(account: CarrierAccountView, parcel: ParcelRef, call: CarrierCall): Promise<boolean> {
    const history = await this.historyOf(account, parcel, call);
    if (history instanceof CarrierNoAnswerError) throw history;
    return history.some(({ status }) => status === SHIPPED);
  }

  /** One parcel's history, or the reported error of an answer we cannot read, which says nothing of the others. */
  private async historyOf(
    account: CarrierAccountView,
    { carrierParcelId }: ParcelRef,
    call: CarrierCall,
  ): Promise<OrderHistory | CarrierNoAnswerError> {
    const { orders } = this.options;
    // Every parcel we made has one; without it there is nothing to ask for.
    if (carrierParcelId === null) return orders.unreadable('statuses');
    const path = `stores/history_order/${encodeURIComponent(carrierParcelId)}`;
    const { status, body } = await orders.send(account, { method: 'GET', path }, call);
    const history = status === HTTP_OK ? orderHistory.safeParse(carrierJsonOf(body)) : undefined;
    return history?.success === true ? history.data : orders.unreadable('statuses', status);
  }
}

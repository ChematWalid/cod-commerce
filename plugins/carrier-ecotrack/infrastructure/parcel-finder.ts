import { type CarrierAccountView, type CarrierCall, CarrierInconclusiveError } from '@cod/shared';
import { type CarrierParcelRow, ordersPage } from '../domain/answers';
import { FIND_MAX_PAGES } from '../domain/constants';
import { parcelSearchOf } from '../domain/parcel-search';
import { isCancelled } from '../domain/statuses';
import type { EcotrackApi } from './ecotrack-api';

/**
 * Finds a parcel by our own reference. The carrier has no such search, so its list is read from the day the reference
 * was made. "None" makes a second real parcel possible, so it is said only of a list that was read whole and stood
 * still meanwhile.
 */
export class ParcelFinder {
  constructor(private readonly options: { readonly api: EcotrackApi; readonly now: () => number }) {}

  /**
   * The parcel under `reference`, one that is not cancelled if there is any, or null when the carrier surely has none.
   *
   * @throws {CarrierInconclusiveError} when the list cannot prove it: too long, too old, or changed while it was read.
   */
  async find(account: CarrierAccountView, reference: string, call: CarrierCall): Promise<CarrierParcelRow | null> {
    const from = parcelSearchOf(reference, new Date(this.options.now()));
    if (from === null) throw new CarrierInconclusiveError();
    const read = new Set<string>();
    let cancelled: CarrierParcelRow | null = null;
    for (let page = 1; ; page += 1) {
      const { data, last_page: last, total } = await this.pageOf(account, { from, page }, call);
      const rows = data.filter((row) => row.reference === reference);
      const live = rows.find(({ status }) => !isCancelled(status));
      if (live !== undefined) return live;
      cancelled ??= rows[0] ?? null;
      for (const { tracking } of data) read.add(tracking);
      if (last > FIND_MAX_PAGES) throw new CarrierInconclusiveError();
      if (page < last) continue;
      // A parcel that came or went between two pages may have hidden another one, such as a live one beside a cancelled.
      if (read.size !== total) throw new CarrierInconclusiveError();
      return cancelled;
    }
  }

  private async pageOf(
    account: CarrierAccountView,
    { from, page }: { readonly from: string; readonly page: number },
    call: CarrierCall,
  ) {
    const { api } = this.options;
    const path = `get/orders?page=${String(page)}&start_date=${from}`;
    const answer = await api.ask(account, { method: 'GET', path, schema: ordersPage, operation: 'find' }, call);
    if (!answer.ok || answer.data.current_page !== page) throw api.unreadable('find');
    return answer.data;
  }
}

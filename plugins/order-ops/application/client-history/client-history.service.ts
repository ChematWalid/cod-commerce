import { CLIENT_HISTORY_LATEST_MAX, type ClientHistory, type ClientHistoryOrder, type TenantScope } from '@cod/shared';
import {
  assertHistoryReadable,
  clientHistoryOf,
  type HistorySubject,
  type StatusCount,
} from '../../domain/client-history/history';
import { OrderNotFoundError } from '../../domain/errors';
import type { ActionOrderReader } from '../../domain/ports/order-actions.port';
import { type ActionCaller, callerOrderOf } from '../action-caller';

/** The orders a caller may list: every order of `allStoreIds`, and on `assigned` stores only their own (D4117). */
export interface HistoryReach {
  readonly allStoreIds: readonly string[];
  readonly assigned?: ActionCaller['assigned'];
}

/** A buyer's orders by the phone of one order: counted business-wide, the latest listed within the reach. */
export interface PhoneHistory extends HistorySubject {
  readonly byStatus: readonly StatusCount[];
  readonly latest: readonly ClientHistoryOrder[];
}

/** The `cod_order` read model by phone (D4305), in the caller's transaction. */
export interface PhoneHistorySource {
  /** The history of the phone of the business's order `codOrderId`; null for none. */
  historyOf(scope: TenantScope, codOrderId: string, reach: HistoryReach, limit: number): Promise<PhoneHistory | null>;
}

/** What the client history reads through. */
export interface ClientHistoryPorts {
  readonly orders: ActionOrderReader;
  readonly history: PhoneHistorySource;
}

/** The caller's reach as the list draws it: the stores they see whole, apart from their assigned-only ones. */
const reachOf = ({ storeIds, assigned }: ActionCaller): HistoryReach => ({
  allStoreIds: storeIds.filter((storeId) => !(assigned?.storeIds.includes(storeId) ?? false)),
  ...(assigned === undefined ? {} : { assigned }),
});

/**
 * The buyer history of an order (D4305): the phone is the order's own, never the caller's, so no phone can be probed.
 * The counts span every store of the business; `latest` lists only the orders the caller may reach.
 */
export class ClientHistoryService {
  constructor(private readonly ports: ClientHistoryPorts) {}

  /**
   * The history of order `id`'s buyer; `phone`, when given, must be that buyer's.
   *
   * @throws {OrderNotFoundError} for an order outside the caller's reach.
   * @throws {ClientHistoryRefusedError} for another phone or a masked order.
   */
  async historyOf(caller: ActionCaller, id: string, phone?: string): Promise<ClientHistory> {
    const order = await callerOrderOf(this.ports.orders, caller, id);
    const history = await this.ports.history.historyOf(
      caller.scope,
      order.id,
      reachOf(caller),
      CLIENT_HISTORY_LATEST_MAX,
    );
    if (history === null) throw new OrderNotFoundError();
    assertHistoryReadable(history, phone);
    return clientHistoryOf(history.byStatus, history.latest);
  }
}

import {
  ACTIVITY_ACTIONS,
  ACTIVITY_ENTITY_TYPES,
  type CustomerBlockBody,
  type CustomerBlockView,
  type CustomerUnblockView,
  DomainError,
  type TenantScope,
  UNSHIPPED_STATES,
} from '@cod/shared';
import { BLOCK_CANCEL_PAGE, CUSTOMERS_SPANS } from '../domain/constants';
import { banAuthorityOf, type CustomerCaller } from '../domain/customer-reach';
import type { CustomerRecord } from '../domain/customer-record';
import type { BuyerOrder } from '../domain/customer-row';
import { CustomersForbiddenError } from '../domain/errors';
import { customerWithin } from './customer-access';
import type { CustomerProjection } from './customer-projection.service';
import type { BuyerBanPort, BuyerOrdersPort, CustomerTransactions } from './ports/customer-projection.port';
import type { CustomerActivityPort, CustomerReadStore, OrderCancellerPort } from './ports/customers-api.port';
import type { BlockCancels, CustomersSignals } from './ports/customers-signals.port';

/** What a block reads and writes through. */
export interface CustomerBlockPorts {
  readonly customers: Pick<CustomerReadStore, 'findById'>;
  readonly orders: Pick<BuyerOrdersPort, 'ordersOf'>;
  readonly bans: Omit<BuyerBanPort, 'standingOf'>;
  readonly cancels: OrderCancellerPort;
  /** Re-reads the standing onto the customer row at once, as the ban event's delivery will (D4706). */
  readonly standings: Pick<CustomerProjection, 'banChanged'>;
  readonly transactions: CustomerTransactions;
  readonly activity: CustomerActivityPort;
  readonly signals: CustomersSignals;
  /** Called with an unshipped order whose cancel failed; the ban and the other cancels stand. */
  readonly onCancelFailure: (scope: TenantScope, codOrderId: string, error: unknown) => void;
  /** Called once a block is done, with its counts. */
  readonly onBlocked: (scope: TenantScope, customerId: string, outcome: CustomerBlockView) => void;
}

/**
 * Blocks and unblocks a customer (D4704, D4705): `orders.customers.manage` on a store the customer ordered in, and
 * spam's own ban authority, which spam's facade decides. The ban commits first in its own transaction; the unshipped
 * orders are then cancelled one by one in the caller's `orders.cancel` reach (others skipped), and a failed cancel
 * never undoes the ban.
 */
export class CustomerBlockService {
  constructor(private readonly ports: CustomerBlockPorts) {}

  /** In a span, counted by outcome. @throws CustomerNotFoundError, CustomersForbiddenError (no ban authority) */
  block(caller: CustomerCaller, id: string, body: CustomerBlockBody): Promise<CustomerBlockView> {
    const { signals } = this.ports;
    return signals.traced(CUSTOMERS_SPANS.block, async () => {
      try {
        const outcome = await this.blockNow(caller, id, body);
        signals.blockEnded(outcome.created ? 'banned' : 'already_banned');
        return outcome;
      } catch (error: unknown) {
        signals.blockEnded(error instanceof DomainError ? 'refused' : 'failed');
        throw error;
      }
    });
  }

  private async blockNow(caller: CustomerCaller, id: string, body: CustomerBlockBody): Promise<CustomerBlockView> {
    const { scope } = caller;
    const phone = (await this.writable(caller, id)).phoneE164;
    const { created } = await this.ports.bans.ban(scope, banAuthorityOf(caller.reach), phone, body.reason);
    const cancels = body.alsoCancelUnshipped ? await this.cancelUnshipped(caller, phone) : NO_CANCELS;
    const outcome = { created, ...cancels };
    await this.ports.transactions.run(scope, async (tx) => {
      await this.ports.standings.banChanged(tx, phone);
      await this.ports.activity.record(tx, {
        action: ACTIVITY_ACTIONS.CUSTOMER_BLOCKED,
        entityType: ACTIVITY_ENTITY_TYPES.CUSTOMER,
        entityId: id,
        summary: 'Customer blocked',
        diff: { reason: body.reason, alsoCancelUnshipped: body.alsoCancelUnshipped, ...outcome },
      });
    });
    this.ports.onBlocked(scope, id, outcome);
    return outcome;
  }

  /** Lifts the customer's ban in every store. @throws CustomerNotFoundError, CustomersForbiddenError */
  async unblock(caller: CustomerCaller, id: string): Promise<CustomerUnblockView> {
    const { scope } = caller;
    const phone = (await this.writable(caller, id)).phoneE164;
    const unbanned = await this.ports.bans.unban(scope, banAuthorityOf(caller.reach), phone);
    await this.ports.transactions.run(scope, async (tx) => {
      await this.ports.standings.banChanged(tx, phone);
      await this.ports.activity.record(tx, {
        action: ACTIVITY_ACTIONS.CUSTOMER_UNBLOCKED,
        entityType: ACTIVITY_ENTITY_TYPES.CUSTOMER,
        entityId: id,
        summary: 'Customer unblocked',
        diff: { unbanned },
      });
    });
    return { unbanned };
  }

  /** Whether the caller may block a buyer who ordered in `storeId`, by `block`'s rule (the order page's Ban, D4306). */
  mayBlockIn(caller: CustomerCaller, storeId: string): boolean {
    return caller.reach.manage.some((granted) => granted === storeId) && this.mayBan(caller);
  }

  private mayBan(caller: CustomerCaller): boolean {
    return this.ports.bans.mayBan(banAuthorityOf(caller.reach));
  }

  private async writable(caller: CustomerCaller, id: string): Promise<CustomerRecord> {
    const record = await customerWithin(this.ports.customers, caller, id, caller.reach.manage);
    if (!this.mayBan(caller)) throw new CustomersForbiddenError();
    return record;
  }

  private async cancelUnshipped(caller: CustomerCaller, phoneE164: string): Promise<BlockCancels> {
    const { scope } = caller;
    const [orders, cancelStores] = await Promise.all([
      this.unshippedOf(caller, phoneE164),
      this.ports.cancels.cancelStoresOf(scope),
    ]);
    const cancels = { cancelled: 0, skipped: 0, failed: 0 };
    for (const order of orders) {
      if (!cancelStores.includes(order.storeId)) {
        cancels.skipped += 1;
        continue;
      }
      try {
        await this.ports.cancels.cancelForBlock(scope, order.id);
        cancels.cancelled += 1;
      } catch (error: unknown) {
        cancels.failed += 1;
        this.ports.onCancelFailure(scope, order.id, error);
      }
    }
    this.ports.signals.blockCancelled(cancels);
    return cancels;
  }

  /** Every unshipped order of the buyer in the business, read in full before the first cancel moves one. */
  private async unshippedOf(caller: CustomerCaller, phoneE164: string): Promise<BuyerOrder[]> {
    const { scope, reach } = caller;
    const orders: BuyerOrder[] = [];
    for (;;) {
      const query = { offset: orders.length, limit: BLOCK_CANCEL_PAGE, states: UNSHIPPED_STATES };
      const page = await this.ports.orders.ordersOf(scope, reach.businessStores, phoneE164, query);
      orders.push(...page.items);
      if (page.items.length < BLOCK_CANCEL_PAGE) return orders;
    }
  }
}

const NO_CANCELS: BlockCancels = { cancelled: 0, skipped: 0, failed: 0 };

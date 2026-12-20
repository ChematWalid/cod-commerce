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
import { CUSTOMERS_SPANS } from '../domain/constants';
import { banAuthorityOf, type CustomerCaller } from '../domain/customer-reach';
import type { CustomerRecord } from '../domain/customer-record';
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
  /** Most unshipped orders one block cancels inline (`BLOCK_CANCEL_INLINE_MAX`, D4720). */
  readonly cancelCap: number;
  /** Called with an unshipped order whose cancel failed; the ban and the other cancels stand. */
  readonly onCancelFailure: (scope: TenantScope, codOrderId: string, error: unknown) => void;
  /** Called once a block is done, with its counts. */
  readonly onBlocked: (scope: TenantScope, customerId: string, outcome: CustomerBlockView) => void;
}

/**
 * Blocks and unblocks a customer (D4704, D4705): `orders.customers.manage` on a store the customer ordered in, and
 * spam's own ban authority, which spam's facade decides. The ban commits first in its own transaction; up to
 * `cancelCap` unshipped orders are then cancelled one by one in the caller's `orders.cancel` reach (others skipped,
 * the rest counted as `remaining` for the next block), and a failed cancel never undoes the ban.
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

  private mayBan(caller: CustomerCaller): boolean {
    return this.ports.bans.mayBan(banAuthorityOf(caller.reach));
  }

  private async writable(caller: CustomerCaller, id: string): Promise<CustomerRecord> {
    const record = await customerWithin(this.ports.customers, caller, id, caller.reach.manage);
    if (!this.mayBan(caller)) throw new CustomersForbiddenError();
    return record;
  }

  /** Cancels the first `cancelCap` unshipped orders in the caller's cancel reach; counts the others. */
  private async cancelUnshipped(caller: CustomerCaller, phoneE164: string): Promise<BlockCancels> {
    const { scope, reach } = caller;
    const cancelStores = await this.ports.cancels.cancelStoresOf(scope);
    const states = UNSHIPPED_STATES;
    const [inReach, all] = await Promise.all([
      this.ports.orders.ordersOf(scope, cancelStores, phoneE164, { offset: 0, limit: this.ports.cancelCap, states }),
      this.ports.orders.ordersOf(scope, reach.businessStores, phoneE164, { offset: 0, limit: 1, states }),
    ]);
    const cancels = { cancelled: 0, skipped: all.total - inReach.total, failed: 0 };
    for (const order of inReach.items) {
      try {
        await this.ports.cancels.cancelForBlock(scope, order.id);
        cancels.cancelled += 1;
      } catch (error: unknown) {
        cancels.failed += 1;
        this.ports.onCancelFailure(scope, order.id, error);
      }
    }
    const outcome = { ...cancels, remaining: inReach.total - inReach.items.length };
    this.ports.signals.blockCancelled(outcome);
    return outcome;
  }
}

const NO_CANCELS: BlockCancels = { cancelled: 0, skipped: 0, failed: 0, remaining: 0 };

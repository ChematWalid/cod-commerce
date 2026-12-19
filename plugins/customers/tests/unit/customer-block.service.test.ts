import { ACTIVITY_ACTIONS, type TenantScope } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { CustomerBlockService } from '../../application/customer-block.service';
import type { BanAuthority } from '../../domain/customer-reach';
import { CUSTOMERS_METRICS, CUSTOMERS_SPANS } from '../../domain/constants';
import { CustomerNotFoundError, CustomersForbiddenError } from '../../domain/errors';
import { aBuyerOrder, buyerOrdersFake, type FakeBuyerOrder } from '../fakes/buyer-orders';
import { A, aCaller, aRecord, listWorld, S1, S2 } from '../fakes/customer-records';
import { countsOf, recordingSignals } from '../fakes/recording-signals';

const PHONE = '+213555123411';
const BLOCKER = aCaller({ manage: [S1], spamManage: [S1, S2], viewPhone: [S1, S2] });

const coversAll = (authority: BanAuthority): boolean =>
  [authority.manage, authority.viewPhone].every((granted) =>
    authority.businessStores.every((store) => granted.includes(store)),
  );

/** The block over one customer of A (ordered in S1), its orders, and every call the use case made in order. */
/** `ban` is what the ban answers, or the error it throws. */
function blockWorld(
  orders: FakeBuyerOrder[] = [],
  failing: readonly string[] = [],
  ban: { created: boolean } | Error = { created: true },
) {
  const world = listWorld([aRecord()]);
  const { signals, recorded: metrics, spans } = recordingSignals();
  const calls: string[] = [];
  const failures: string[] = [];
  const blocked: unknown[] = [];
  const service = new CustomerBlockService({
    customers: world.customers,
    orders: buyerOrdersFake(orders),
    bans: {
      mayBan: coversAll,
      ban: (_scope, _authority, phone, reason) => {
        calls.push(`ban:${phone}:${reason}`);
        return ban instanceof Error ? Promise.reject(ban) : Promise.resolve(ban);
      },
      unban: (_scope, _authority, phone) => {
        calls.push(`unban:${phone}`);
        return Promise.resolve(true);
      },
    },
    cancels: {
      cancelStoresOf: () => Promise.resolve([S1]),
      cancelForBlock: (_scope, id) => {
        calls.push(`cancel:${id}`);
        return failing.includes(id) ? Promise.reject(new Error('illegal move')) : Promise.resolve();
      },
    },
    standings: {
      banChanged: (_scope, phone) => {
        calls.push(`standing:${phone}`);
        return Promise.resolve();
      },
    },
    transactions: { run: (scope: TenantScope, work) => work(scope) },
    activity: world.activity,
    signals,
    onCancelFailure: (_scope, id) => failures.push(id),
    onBlocked: (_scope, _id, outcome) => blocked.push(outcome),
  });
  return { service, calls, failures, blocked, recorded: world.recorded, metrics, spans };
}

describe('customer block (D4704, D4705)', () => {
  it('bans the E.164 phone once, refreshes the standing and records the block, cancelling nothing unasked', async () => {
    // Arrange
    const { service, calls, recorded, blocked } = blockWorld([aBuyerOrder(A.businessId, S1, PHONE)]);

    // Act
    const answer = await service.block(BLOCKER, '7001', { reason: 'refused_delivery', alsoCancelUnshipped: false });

    // Assert
    expect(answer).toEqual({ created: true, cancelled: 0, skipped: 0, failed: 0 });
    expect(calls).toEqual([`ban:${PHONE}:refused_delivery`, `standing:${PHONE}`]);
    expect(recorded).toEqual([
      expect.objectContaining({ action: ACTIVITY_ACTIONS.CUSTOMER_BLOCKED, entityId: '7001' }),
    ]);
    expect(JSON.stringify(recorded)).not.toContain(PHONE);
    expect(blocked).toEqual([answer]);
  });

  it('cancels the unshipped orders in reach after the ban, skips other stores, keeps the ban on a failure', async () => {
    // Arrange
    const pending = aBuyerOrder(A.businessId, S1, PHONE);
    const confirmed = aBuyerOrder(A.businessId, S1, PHONE, { status: 'Confirmed' });
    const otherStore = aBuyerOrder(A.businessId, S2, PHONE, { status: 'Scheduled' });
    const shipped = aBuyerOrder(A.businessId, S1, PHONE, { status: 'Shipped' });
    const { service, calls, failures } = blockWorld([pending, confirmed, otherStore, shipped], [confirmed.id]);

    // Act
    const answer = await service.block(BLOCKER, '7001', { reason: 'fake_orders', alsoCancelUnshipped: true });

    // Assert
    expect(answer).toEqual({ created: true, cancelled: 1, skipped: 1, failed: 1 });
    expect(calls[0]).toBe(`ban:${PHONE}:fake_orders`);
    expect(calls.filter((call) => call.startsWith('cancel:')).sort()).toEqual(
      [`cancel:${pending.id}`, `cancel:${confirmed.id}`].sort(),
    );
    expect(calls).not.toContain(`cancel:${shipped.id}`);
    expect(failures).toEqual([confirmed.id]);
    expect(calls.at(-1)).toBe(`standing:${PHONE}`);
  });

  it('refuses a caller without spam ban authority on every store, and a customer outside its stores', async () => {
    // Arrange
    const { service, calls } = blockWorld();
    const body = { reason: 'other', alsoCancelUnshipped: false } as const;

    // Act
    const oneStore = service.block(aCaller({ manage: [S1], spamManage: [S1], viewPhone: [S1, S2] }), '7001', body);
    const masked = service.block(aCaller({ manage: [S1], spamManage: [S1, S2] }), '7001', body);
    const outside = service.block({ ...BLOCKER, reach: { ...BLOCKER.reach, manage: [S2] } }, '7001', body);

    // Assert
    await expect(oneStore).rejects.toBeInstanceOf(CustomersForbiddenError);
    await expect(masked).rejects.toBeInstanceOf(CustomersForbiddenError);
    await expect(outside).rejects.toBeInstanceOf(CustomerNotFoundError);
    expect(calls).toEqual([]);
  });

  it('unblocks through the same authority and refreshes the standing', async () => {
    // Arrange
    const { service, calls, recorded } = blockWorld();

    // Act
    const answer = await service.unblock(BLOCKER, '7001');

    // Assert
    expect(answer).toEqual({ unbanned: true });
    expect(calls).toEqual([`unban:${PHONE}`, `standing:${PHONE}`]);
    expect(recorded).toEqual([expect.objectContaining({ action: ACTIVITY_ACTIONS.CUSTOMER_UNBLOCKED })]);
  });

  it('counts each block and its cancels by outcome, in a span, with closed labels only', async () => {
    // Arrange
    const confirmed = aBuyerOrder(A.businessId, S1, PHONE, { status: 'Confirmed' });
    const orders = [aBuyerOrder(A.businessId, S1, PHONE), confirmed, aBuyerOrder(A.businessId, S2, PHONE)];
    const fresh = blockWorld(orders, [confirmed.id]);
    const again = blockWorld([], [], { created: false });
    const broken = blockWorld([], [], new Error('db down'));
    const cancelAll = { reason: 'fake_orders', alsoCancelUnshipped: true } as const;

    // Act
    await fresh.service.block(BLOCKER, '7001', cancelAll);
    await again.service.block(BLOCKER, '7001', cancelAll);
    await again.service.block(aCaller({ manage: [S1] }), '7001', cancelAll).catch(() => undefined);
    await broken.service.block(BLOCKER, '7001', cancelAll).catch(() => undefined);

    // Assert
    expect(countsOf(fresh.metrics, CUSTOMERS_METRICS.blocks)).toEqual([[{ outcome: 'banned' }, 1]]);
    expect(countsOf(fresh.metrics, CUSTOMERS_METRICS.blockCancels)).toEqual([
      [{ outcome: 'cancelled' }, 1],
      [{ outcome: 'skipped' }, 1],
      [{ outcome: 'failed' }, 1],
    ]);
    expect(countsOf(again.metrics, CUSTOMERS_METRICS.blocks)).toEqual([
      [{ outcome: 'already_banned' }, 1],
      [{ outcome: 'refused' }, 1],
    ]);
    expect(countsOf(broken.metrics, CUSTOMERS_METRICS.blocks)).toEqual([[{ outcome: 'failed' }, 1]]);
    expect(again.spans).toEqual([
      { name: CUSTOMERS_SPANS.block, failed: false },
      { name: CUSTOMERS_SPANS.block, failed: true },
    ]);
  });
});

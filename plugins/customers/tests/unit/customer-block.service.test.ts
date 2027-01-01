import { ACTIVITY_ACTIONS, DomainError, PARCEL_IN_DOUBT_CODE, type TenantScope } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { CustomerBlockService } from '../../application/customer-block.service';
import type { BanAuthority } from '../../domain/customer-reach';
import { CUSTOMERS_METRICS, CUSTOMERS_SPANS } from '../../domain/constants';
import { BlockCancelRefusedError, CustomerNotFoundError, CustomersForbiddenError } from '../../domain/errors';
import { aBuyerOrder, buyerOrdersFake, type FakeBuyerOrder } from '../fakes/buyer-orders';
import { A, aCaller, aRecord, listWorld, S1, S2 } from '../fakes/customer-records';
import { countsOf, recordingSignals } from '../fakes/recording-signals';

const PHONE = '+213555123411';
const BLOCKER = aCaller({ manage: [S1], spamManage: [S1, S2], viewPhone: [S1, S2] });

const coversAll = (authority: BanAuthority): boolean =>
  [authority.manage, authority.viewPhone].every((granted) =>
    authority.businessStores.every((store) => granted.includes(store)),
  );

interface BlockWorldOptions {
  readonly cancelCap?: number;
  readonly checkError?: Error;
  readonly txFailures?: number;
  readonly failWith?: Error;
}

class InDoubtError extends DomainError {
  readonly code = PARCEL_IN_DOUBT_CODE;
}

/** The block over one customer of A (ordered in S1), its orders, and every call the use case made in order. */
/** `ban` is what the ban answers, or the error it throws. */
function blockWorld(
  orders: FakeBuyerOrder[] = [],
  failing: readonly string[] = [],
  ban: { created: boolean } | Error = { created: true },
  { cancelCap = 200, checkError, txFailures = 0, failWith = new Error('illegal move') }: BlockWorldOptions = {},
) {
  let failuresLeft = txFailures;
  const auditFailures: string[] = [];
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
      cancelPolicyOf: () => Promise.resolve({ reasonRequired: false, cancelReasons: [] }),
      check: (_scope, request) => {
        if (checkError !== undefined) return Promise.reject(checkError);
        calls.push(`check:${request.cancelReasonId ?? ''}`);
        return Promise.resolve();
      },
      cancelForBlock: (_scope, id) => {
        calls.push(`cancel:${id}`);
        if (failing.includes(id)) return Promise.reject(failWith);
        const index = orders.findIndex((order) => order.id === id);
        const order = orders[index];
        if (order !== undefined) orders[index] = { ...order, status: 'Cancelled' };
        return Promise.resolve();
      },
    },
    standings: {
      banChanged: (_scope, phone) => {
        calls.push(`standing:${phone}`);
        return Promise.resolve();
      },
    },
    transactions: {
      run: (scope: TenantScope, work) => {
        if (failuresLeft-- > 0) return Promise.reject(new Error('connection lost'));
        return work(scope);
      },
    },
    activity: world.activity,
    signals,
    cancelCap,
    onCancelFailure: (_scope, id) => failures.push(id),
    onBlocked: (_scope, _id, outcome) => blocked.push(outcome),
    onAuditFailure: (_scope, id, entry) => auditFailures.push(`${id}:${entry.action}`),
  });
  return { service, calls, failures, auditFailures, blocked, recorded: world.recorded, metrics, spans };
}

describe('customer block (D4704, D4705)', () => {
  it('bans the E.164 phone once, refreshes the standing and records the block, cancelling nothing unasked', async () => {
    // Arrange
    const { service, calls, recorded, blocked } = blockWorld([aBuyerOrder(A.businessId, S1, PHONE)]);

    // Act
    const answer = await service.block(BLOCKER, '7001', { reason: 'refused_delivery', alsoCancelUnshipped: false });

    // Assert
    expect(answer).toEqual({
      created: true,
      cancelled: 0,
      skipped: 0,
      failed: 0,
      inDoubt: 0,
      remaining: 0,
      madeForParcels: [],
    });
    expect(calls).toEqual([`ban:${PHONE}:refused_delivery`, `standing:${PHONE}`]);
    expect(recorded).toEqual([
      expect.objectContaining({ action: ACTIVITY_ACTIONS.CUSTOMER_BLOCKED, entityId: '7001' }),
    ]);
    expect(JSON.stringify(recorded)).not.toContain(PHONE);
    expect(blocked).toEqual([answer]);
  });

  it('names the orders made for found parcels in reach, which it leaves as they are, and counts the others', async () => {
    const made = { status: 'Confirmed', isForFoundParcel: true } as const;
    const [inReach, elsewhere] = [S1, S2].map((store) => aBuyerOrder(A.businessId, store, PHONE, made));
    const { service, calls } = blockWorld([inReach, elsewhere].filter((order) => order !== undefined));

    const answer = await service.block(BLOCKER, '7001', { reason: 'fake_orders', alsoCancelUnshipped: true });

    expect(answer).toMatchObject({ cancelled: 0, skipped: 1, madeForParcels: [inReach?.orderNumber] });
    expect(calls.filter((call) => call.startsWith('cancel:'))).toEqual([]);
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
    expect(answer).toEqual({
      created: true,
      cancelled: 1,
      skipped: 1,
      failed: 1,
      inDoubt: 0,
      remaining: 0,
      madeForParcels: [],
    });
    expect(calls.slice(0, 2)).toEqual(['check:', `ban:${PHONE}:fake_orders`]);
    expect(calls.filter((call) => call.startsWith('cancel:')).sort()).toEqual(
      [`cancel:${pending.id}`, `cancel:${confirmed.id}`].sort(),
    );
    expect(calls).not.toContain(`cancel:${shipped.id}`);
    expect(failures).toEqual([confirmed.id]);
    expect(calls.at(-1)).toBe(`standing:${PHONE}`);
  });

  it('counts an order whose parcel is in doubt as failed, with that reason, and keeps the ban', async () => {
    const lost = aBuyerOrder(A.businessId, S1, PHONE, { status: 'Confirmed' });
    const pending = aBuyerOrder(A.businessId, S1, PHONE);
    const failWith = new InDoubtError('nobody answered for the parcel');
    const { service, failures } = blockWorld([lost, pending], [lost.id], { created: true }, { failWith });

    const answer = await service.block(BLOCKER, '7001', { reason: 'fake_orders', alsoCancelUnshipped: true });

    expect(answer).toEqual({
      created: true,
      cancelled: 1,
      skipped: 0,
      failed: 1,
      inDoubt: 1,
      remaining: 0,
      madeForParcels: [],
    });
    expect(failures).toEqual([lost.id]);
  });

  it('bans nothing when the cancel reason is refused', async () => {
    // Arrange
    const orders = [aBuyerOrder(A.businessId, S1, PHONE)];
    const { service, calls, metrics } = blockWorld(
      orders,
      [],
      { created: true },
      { checkError: new BlockCancelRefusedError('x') },
    );

    // Act
    const refused = service.block(BLOCKER, '7001', { reason: 'other', alsoCancelUnshipped: true });

    // Assert
    await expect(refused).rejects.toBeInstanceOf(BlockCancelRefusedError);
    expect(calls).toEqual([]);
    expect(countsOf(metrics, CUSTOMERS_METRICS.blocks)).toEqual([[{ outcome: 'refused' }, 1]]);
  });

  it('cancels at most the inline cap, answers how many remain, and a second block cancels the rest', async () => {
    // Arrange
    const orders = Array.from({ length: 5 }, () => aBuyerOrder(A.businessId, S1, PHONE));
    const { service, calls, blocked } = blockWorld(orders, [], { created: false }, { cancelCap: 2 });
    const body = { reason: 'fake_orders', alsoCancelUnshipped: true } as const;

    // Act
    const first = await service.block(BLOCKER, '7001', body);
    const second = await service.block(BLOCKER, '7001', body);
    const third = await service.block(BLOCKER, '7001', body);

    // Assert
    expect([first, second, third]).toEqual([
      { created: false, cancelled: 2, skipped: 0, failed: 0, inDoubt: 0, remaining: 3, madeForParcels: [] },
      { created: false, cancelled: 2, skipped: 0, failed: 0, inDoubt: 0, remaining: 1, madeForParcels: [] },
      { created: false, cancelled: 1, skipped: 0, failed: 0, inDoubt: 0, remaining: 0, madeForParcels: [] },
    ]);
    expect(new Set(calls.filter((call) => call.startsWith('cancel:'))).size).toBe(5);
    expect(blocked[0]).toMatchObject({ remaining: 3 });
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

  it('retries the activity row when its transaction fails, so the block is on record', async () => {
    // Arrange
    const { service, recorded, auditFailures } = blockWorld([], [], { created: true }, { txFailures: 2 });

    // Act
    await service.block(BLOCKER, '7001', { reason: 'other', alsoCancelUnshipped: false });

    // Assert
    expect(recorded).toEqual([expect.objectContaining({ action: ACTIVITY_ACTIONS.CUSTOMER_BLOCKED })]);
    expect(auditFailures).toEqual([]);
  });

  it('reports a block or an unblock whose activity row could not be written at all, and fails', async () => {
    // Arrange
    const banned = blockWorld([], [], { created: true }, { txFailures: 3 });
    const lifted = blockWorld([], [], { created: true }, { txFailures: 3 });

    // Act
    const block = banned.service.block(BLOCKER, '7001', { reason: 'other', alsoCancelUnshipped: false });
    const unblock = lifted.service.unblock(BLOCKER, '7001');

    // Assert
    await expect(block).rejects.toThrow('connection lost');
    await expect(unblock).rejects.toThrow('connection lost');
    expect(banned.auditFailures).toEqual([`7001:${ACTIVITY_ACTIONS.CUSTOMER_BLOCKED}`]);
    expect(lifted.auditFailures).toEqual([`7001:${ACTIVITY_ACTIONS.CUSTOMER_UNBLOCKED}`]);
    expect(countsOf(banned.metrics, CUSTOMERS_METRICS.blocks)).toEqual([[{ outcome: 'audit_failed' }, 1]]);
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

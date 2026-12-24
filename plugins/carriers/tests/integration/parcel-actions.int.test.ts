import { RateLimiter } from '@cod/plugin-rate-limit';
import { CARRIER_ACCOUNT_ERROR_CODES, CARRIER_ROUTES } from '@cod/shared';
import { Logger } from '@vendure/core';
import { describe, expect, it, vi } from 'vitest';
import { ParcelActions } from '../../index';
import { ParcelActionReconcileSource } from '../../infrastructure/parcel-action.reconcile-source';
import { pathOf, TEST_TIMEOUT_MS } from './carriers-kit';
import { dispatchKit, dispatchSuite } from './dispatch-kit';
import { TOKEN_ONE } from './endpoint-registry';
import { parcelActionsKit } from './parcel-actions-kit';

const suite = dispatchSuite(985);
const kit = dispatchKit(suite);
const actions = parcelActionsKit(suite, kit);
const a = () => suite.fixtures.a;
const service = () => suite.app.get(ParcelActions);
const events = (trackingNumber: string) => ({
  trackingNumber,
  status: 'in-transit',
  rawStatus: 'Moving',
  occurredAt: '2026-12-22T10:00:00+01:00',
  eventKey: `k-${trackingNumber}`,
  driverPhone: '+213555000009',
});

describe('asking a carrier about its parcels (D5206, D5214)', { timeout: TEST_TIMEOUT_MS }, () => {
  it('cancels a parcel in the worker and settles it, keeping no lease and no answer', async () => {
    // Arrange
    const { parcel, batchId } = await actions.aCancel();
    const before = actions.asked('/cancel');
    const scope = await kit.api().scopeOf(a());

    // Act
    const waiting = await service().batch(scope, batchId, '5');
    await vi.waitFor(() => {
      expect(actions.heldJobs()).toHaveLength(1);
    });
    await actions.run(parcel.id);

    // Assert
    expect(waiting).toEqual([{ parcelId: parcel.id, kind: 'undispatch', status: 'open', code: null }]);
    expect(actions.heldJobs()).toMatchObject([{ kind: 'undispatch', businessId: a().businessId }]);
    expect(actions.asked('/cancel')).toBe(before + 1);
    expect(actions.settled.at(-1)).toMatchObject({ parcelId: parcel.id, outcome: true, requestedById: '5' });
    expect(await service().batch(scope, batchId, '5')).toMatchObject([{ status: 'done', code: null }]);
    expect(await actions.actionOf(parcel.id)).toMatchObject({
      claimedUntil: null,
      nextAttemptAt: null,
      carrierOutcome: null,
      settledAt: expect.any(Date) as Date,
    });
  });

  it('says so when the carrier refuses the cancel', async () => {
    // Arrange
    const { parcel } = await actions.aCancel();
    actions.server().answer('POST /cancel', { synthetic: true, body: { cancelled: false } });

    // Act
    await actions.run(parcel.id);

    // Assert
    expect(await actions.actionOf(parcel.id)).toMatchObject({ status: 'refused', code: 'test.refused' });
  });

  it('spends one call per account on a bulk request, and matches each answer to its parcel', async () => {
    // Arrange
    const [one, two] = [await kit.account('finds'), await kit.account('finds')];
    const parcels = [await actions.parcelAt(one), await actions.parcelAt(one), await actions.parcelAt(two)] as const;
    const [first, second, third] = parcels;
    const validated = [first.trackingNumber, third.trackingNumber];
    actions.server().answer('POST /validate', { synthetic: true, body: { validated } });
    const calls = actions.asked('/validate');

    // Act
    await actions.start(
      'validate',
      parcels.map(({ id }) => id),
    );
    await vi.waitFor(() => {
      expect(actions.heldJobs()).toHaveLength(2);
    });
    await actions.run(first.id);
    await actions.run(third.id);

    // Assert
    expect(actions.asked('/validate')).toBe(calls + 2);
    const statuses = await Promise.all(parcels.map(async ({ id }) => (await actions.actionOf(id))['status']));
    expect(statuses).toEqual(['done', 'refused', 'done']);
    expect(await actions.actionOf(second.id)).toMatchObject({ kind: 'validate' });
  });

  it("gives each refreshed parcel its own events, and does not keep a driver's phone in the row", async () => {
    // Arrange
    const accountId = await kit.account('finds');
    const [one, two] = [await actions.parcelAt(accountId), await actions.parcelAt(accountId)];
    const body = { events: [events(one.trackingNumber), events('of-someone-else')] };
    actions.server().answer('POST /statuses', { synthetic: true, body });

    // Act
    await actions.start('refresh', [one.id, two.id]);
    await actions.run(one.id);

    // Assert
    const outcomes = actions.settled.slice(-2).map(({ parcelId, outcome }) => [parcelId, outcome]);
    expect(outcomes).toEqual([
      [one.id, [events(one.trackingNumber)]],
      [two.id, []],
    ]);
    expect(await actions.actionOf(one.id)).toMatchObject({ status: 'done', carrierOutcome: null });
  });

  it('closes the parcel that moved on without asking the carrier, and goes on with the others', async () => {
    // Arrange
    const { parcel: gone } = await actions.aCancel();
    actions.ineligible.set(gone.id, { status: 'failed', code: 'test.finished' });
    const calls = actions.asked('/cancel');

    // Act
    await actions.run(gone.id);

    // Assert
    expect(actions.asked('/cancel')).toBe(calls);
    expect(await actions.actionOf(gone.id)).toMatchObject({ status: 'failed', code: 'test.finished' });
  });

  it('opens one change and one refresh per parcel at most, also for two requests at once', async () => {
    // Arrange
    const parcel = await actions.parcelAt(await kit.account('finds'));

    // Act
    const both = await Promise.all([actions.start('undispatch', [parcel.id]), actions.start('validate', [parcel.id])]);
    const refresh = await actions.start('refresh', [parcel.id]);
    const again = await actions.start('refresh', [parcel.id]);

    // Assert
    expect(both.filter(({ batchId }) => batchId === null)).toEqual([{ batchId: null, alreadyOpen: [parcel.id] }]);
    expect(refresh.batchId).not.toBeNull();
    expect(again).toEqual({ batchId: null, alreadyOpen: [parcel.id] });
    const open = await service().openFor(await kit.api().scopeOf(a()), [parcel.id]);
    expect(open).toHaveLength(2);
  });

  it('queues nothing and leaves nothing when the request is rolled back', async () => {
    // Arrange
    const parcel = await actions.parcelAt(await kit.account('finds'));

    // Act
    const asking = actions.inTransaction(async (tx) => {
      await service().start(tx, { kind: 'undispatch', parcelIds: [parcel.id], requestedById: '5' });
      throw new Error('synthetic');
    });
    await expect(asking).rejects.toThrow('synthetic');
    await new Promise((resolve) => setTimeout(resolve, 200));

    // Assert
    expect(actions.heldJobs()).toEqual([]);
    expect(await actions.actionsOf(parcel.id)).toEqual([]);
  });

  it('counts a cancel and a dispatch against one bucket, the account', async () => {
    // Arrange
    const { parcel, accountId } = await actions.aCancel();
    const toSend = await kit.parcel(await kit.confirmed(), accountId);
    const consume = vi.spyOn(suite.app.get(RateLimiter), 'consumeRule');
    consume.mockResolvedValue({ allowed: true, retryAfterSeconds: 0, exhausted: false });

    // Act
    await kit.run(toSend);
    await actions.run(parcel.id);
    const [dispatch, cancel, ...more] = consume.mock.calls;
    consume.mockRestore();

    // Assert
    expect(more).toEqual([]);
    expect(cancel).toEqual(dispatch);
    expect(cancel?.[1]).toBe(`carrier:${accountId}`);
  });

  it('keeps the account while something is asked of it', async () => {
    // Arrange
    const { parcel, accountId } = await actions.aCancel();
    const path = pathOf(CARRIER_ROUTES.account, accountId);

    // Act
    const busy = await kit.api().rest('DELETE', path);
    await actions.run(parcel.id);
    const deleted = await kit.api().rest('DELETE', path);

    // Assert
    expect(busy).toMatchObject({ status: 409, body: { code: CARRIER_ACCOUNT_ERROR_CODES.BUSY } });
    expect(deleted.status).toBe(204);
  });
});

describe('the actions whose job was lost', { timeout: TEST_TIMEOUT_MS }, () => {
  it('are offered one entry per job, page after page', async () => {
    // Arrange: one job of two parcels, and one of a cancel
    const accountId = await kit.account('finds');
    const [one, two] = [await actions.parcelAt(accountId), await actions.parcelAt(accountId)];
    await actions.start('refresh', [one.id, two.id]);
    const { parcel } = await actions.aCancel();
    const groups = [await actions.actionOf(one.id), await actions.actionOf(parcel.id)].map((row) => row['groupId']);
    const source = suite.app.get(ParcelActionReconcileSource);
    const later = new Date(Date.now() + 600_000);

    // Act
    const found: unknown[] = [];
    let [due] = await source.findDue(later, 1);
    while (due !== undefined) {
      found.push(due.data['groupId']);
      [due] = await source.findDue(later, 1, due);
    }

    // Assert
    expect(found.filter((groupId) => groups.includes(groupId))).toEqual(groups);
    expect(new Set(found).size).toBe(found.length);
  });
});

describe('who sees an action', { timeout: TEST_TIMEOUT_MS }, () => {
  it('shows a batch to its requester only, and nothing of it to another business', async () => {
    // Arrange
    const { parcel, batchId } = await actions.aCancel();
    const [own, foreign] = [await kit.api().scopeOf(a()), await kit.api().scopeOf(suite.fixtures.b)];
    await actions.run(parcel.id, suite.fixtures.b);

    // Act
    const seen = {
      requester: await service().batch(own, batchId, '5'),
      colleague: await service().batch(own, batchId, '6'),
      superadmin: await service().batch(own, batchId, null),
      unknown: await service().batch(own, 'nope', '5'),
      foreign: await service().batch(foreign, batchId, '5'),
    };
    const started = await actions.start('refresh', [parcel.id], suite.fixtures.b);

    // Assert: B's run of A's job changed nothing either
    expect(seen).toEqual({
      requester: [{ parcelId: parcel.id, kind: 'undispatch', status: 'open', code: null }],
      colleague: null,
      superadmin: null,
      unknown: null,
      foreign: null,
    });
    expect(await service().openFor(foreign, [parcel.id])).toEqual([]);
    expect(started).toEqual({ batchId: null, alreadyOpen: [] });
    expect(await actions.actionsOf(parcel.id)).toHaveLength(1);
  });

  it('holds no credential in a row, a log line, an error or a job', async () => {
    // Arrange: one cancel that works, one refused sign-in and one that fails
    const lines: string[] = [];
    for (const level of ['error', 'warn', 'info', 'verbose', 'debug'] as const) {
      vi.spyOn(Logger, level).mockImplementation((message: unknown) => {
        lines.push(String(message));
      });
    }
    const [fine, refused, down] = [await actions.aCancel(), await actions.aCancel(), await actions.aCancel()];
    const server = actions.server();
    const sent = server.requests.length;

    // Act
    await actions.run(fine.parcel.id);
    server.answer('POST /cancel', { synthetic: true, status: 401, body: { echoed: TOKEN_ONE } });
    await actions.run(refused.parcel.id);
    server.answer('POST /cancel', { synthetic: true, status: 500, body: { echoed: TOKEN_ONE } });
    const error: unknown = await actions.run(down.parcel.id).catch((caught: unknown) => caught);
    const jobs = JSON.stringify(kit.jobs);
    vi.restoreAllMocks();

    // Assert
    expect(server.requests.slice(sent).map(({ headers }) => headers.authorization)).toEqual(Array(3).fill(TOKEN_ONE));
    const rows = await kit.api().sql('SELECT * FROM parcel_action');
    expect(lines.some((line) => line.includes('carriers.parcel_action.ended'))).toBe(true);
    expect(JSON.stringify([rows, lines, String(error), jobs])).not.toContain(TOKEN_ONE);
  });
});

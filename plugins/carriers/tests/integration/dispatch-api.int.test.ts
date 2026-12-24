import {
  CARRIER_ACCOUNT_ERROR_CODES as A,
  CARRIER_ROUTES,
  type DispatchFailure,
  dispatchBatchResultSchema,
  ORDER_CARRIER_ERROR_CODES as C,
  type PermissionKey,
} from '@cod/shared';
import { describe, expect, it, vi } from 'vitest';
import { STOCK_AVAILABILITY, type StockAvailability } from '../../index';
import { DISPATCH_FAKES, refusing } from '../fixtures/dispatching-carrier';
import { pathOf, TEST_TIMEOUT_MS } from './carriers-kit';
import { dispatchKit, dispatchSuite, fakes } from './dispatch-kit';

const suite = dispatchSuite(977);
const kit = dispatchKit(suite);
const a = () => suite.fixtures.a;
const DISPATCH: readonly PermissionKey[] = ['orders.view', 'orders.view-all', 'orders.dispatch'];
const NOBODY = '9007199254740993';

const reasons = (failures: readonly DispatchFailure[]) =>
  Object.fromEntries(failures.map(({ codOrderId, reason }) => [codOrderId, reason]));

describe('POST /orders/dispatch', { timeout: TEST_TIMEOUT_MS }, () => {
  it('sends the orders that can go and names why each other one cannot', async () => {
    // Arrange
    const accountId = await kit.account('finds');
    const refused = await kit.account('finds');
    await kit.api().sql(`UPDATE carrier_account SET status = 'auth_failed' WHERE id = $1`, [refused]);
    const [good, rejected] = [await kit.confirmed(), await kit.confirmed()];
    const spoilt: Record<string, string> = {};
    const spoil = async (reason: string, change: string, ...parameters: unknown[]): Promise<void> => {
      const { codOrderId } = await kit.confirmed();
      await kit.api().sql(`UPDATE cod_order SET ${change} WHERE id = $1`, [codOrderId, ...parameters]);
      spoilt[codOrderId] = reason;
    };
    for (const { codOrderId } of [good, rejected]) await kit.choose(codOrderId, accountId);
    await spoil('noCarrier', '"carrierAccountId" = NULL');
    await spoil('noCarrier', '"carrierAccountId" = $2', NOBODY);
    await spoil('carrierAuthFailed', '"carrierAccountId" = $2', refused);
    await spoil('wrongPhone', `"carrierAccountId" = $2, "phoneE164" = '+21312'`, accountId);
    await spoil('provinceUnavailable', `"carrierAccountId" = $2, "wilayaCode" = '99'`, accountId);
    await spoil('townUnavailable', '"carrierAccountId" = $2, "communeOns" = 3101', accountId);
    await spoil('stockShort', '"carrierAccountId" = $2', accountId);
    await spoil('notConfirmed', `"carrierAccountId" = $2, status = 'Pending'`, accountId);
    const foreign = await kit.confirmed(suite.fixtures.b.stores[0]);
    const lost = { [foreign.codOrderId]: 'notFound', [NOBODY]: 'notFound' };
    const short = Object.keys(spoilt).filter((id) => spoilt[id] === 'stockShort');
    const stock = suite.app.get<StockAvailability>(STOCK_AVAILABILITY);
    const check = vi.spyOn(stock, 'shortOrdersOf').mockResolvedValueOnce(new Set(short));
    await kit.api().asOwner(a());
    const ids = [good.codOrderId, rejected.codOrderId, ...Object.keys(spoilt), ...Object.keys(lost)];

    // Act
    const { batchId, failures } = await kit.dispatch({ ids });
    const waiting = await kit.batch(batchId);
    fakes.finds.script.push(refusing('carrierRejected', 'Unknown street'));
    const [first, second] = [...kit.jobs];
    await kit.run(first?.parcelId ?? '');
    await kit.run(second?.parcelId ?? '');
    const settled = await kit.batch(batchId);

    // Assert
    expect(reasons(failures)).toEqual({ ...spoilt, ...lost });
    expect(check.mock.calls[0]?.[1].map(({ id }) => id)).toEqual(expect.arrayContaining(short));
    expect(dispatchBatchResultSchema.parse(waiting)).toEqual(waiting);
    expect([...waiting.pending].sort()).toEqual([good.codOrderId, rejected.codOrderId].sort());
    expect(settled.pending).toEqual([]);
    expect(settled.dispatchedOrders).toHaveLength(1);
    expect(settled.failureReasons).toContainEqual(
      expect.objectContaining({ reason: 'carrierRejected', detail: 'Unknown street' }),
    );
    // The result keeps to orders the member still reaches, so the ones never found are only in the first answer.
    expect(settled.nonDispatchedOrders).toHaveLength(Object.keys(spoilt).length + 1);
    expect(settled).toMatchObject({ stockShort: short, wrongPhone: expect.any(Array) as string[] });
  });

  it('lists the live parcel of an order dispatched again, whatever account is asked, and makes nothing', async () => {
    // Arrange
    const order = await kit.confirmed();
    const [first, other] = [await kit.account('finds'), await kit.account('idempotent')];
    const before = await kit.dispatch({ ids: [order.codOrderId], agentId: first });

    // Act
    const queued = [...kit.jobs];
    const again = await kit.dispatch({ ids: [order.codOrderId], agentId: other });
    const jobsOfSecond = [...kit.jobs];
    await kit.run(queued[0]?.parcelId ?? '');
    const afterwards = await kit.dispatch({ ids: [order.codOrderId], agentId: other });

    // Assert
    expect([before.failures, again.failures, afterwards.failures]).toEqual([[], [], []]);
    expect(queued).toHaveLength(1);
    expect(jobsOfSecond).toEqual([]);
    expect((await kit.batch(again.batchId)).dispatchedOrders).toEqual([order.codOrderId]);
    expect((await kit.batch(afterwards.batchId)).dispatchedOrders).toEqual([order.codOrderId]);
    expect(
      await kit.api().sql('SELECT "carrierAccountId" FROM parcel WHERE "codOrderId" = $1', [order.codOrderId]),
    ).toEqual([{ carrierAccountId: first }]);
  });

  it("answers 404 for another business's, a deleted or an unknown agent, and writes nothing", async () => {
    // Arrange
    const ofB = await kit.account('finds', {}, suite.fixtures.b);
    const deleted = await kit.account('finds');
    await kit.api().rest('DELETE', pathOf(CARRIER_ROUTES.account, deleted));
    const order = await kit.confirmed();
    await kit.api().asOwner(a());
    const written = () =>
      kit.api().sql('SELECT (SELECT count(*) FROM parcel) AS p, (SELECT count(*) FROM dispatch_batch) AS b');
    const before = await written();

    // Act
    const answers = [];
    for (const agentId of [ofB, deleted, NOBODY]) {
      answers.push(await kit.api().rest('POST', '/orders/dispatch', { ids: [order.codOrderId], agentId }));
    }

    // Assert
    for (const answer of answers) expect(answer).toMatchObject({ status: 404, body: { code: A.NOT_FOUND } });
    expect(await written()).toEqual(before);
  });

  it('only says what it would refuse in a preflight', async () => {
    // Arrange
    const [ready, bare] = [await kit.confirmed(), await kit.confirmed()];
    const accountId = await kit.account('finds');
    await kit.choose(ready.codOrderId, accountId);
    const parcels = () => kit.api().sql('SELECT id FROM parcel');
    const before = await parcels();

    // Act
    const answer = await kit
      .api()
      .rest('POST', '/orders/dispatch/preflight', { ids: [ready.codOrderId, bare.codOrderId] });

    // Assert
    expect(answer).toMatchObject({
      status: 200,
      body: { preflightFailures: [{ codOrderId: bare.codOrderId, reason: 'noCarrier', detail: null }] },
    });
    expect(await parcels()).toEqual(before);
  });

  it('refuses a malformed request (422) and a member without the permission (403)', async () => {
    // Arrange
    await kit.api().asOwner(a());
    const many = Array.from({ length: 101 }, (_, index) => String(index + 1));

    // Act
    const bad = [];
    for (const body of [{ ids: [] }, { ids: many }, { ids: ['1', '1'] }, { ids: ['1'], storeId: '2' }]) {
      bad.push((await kit.api().rest('POST', '/orders/dispatch', body)).status);
    }
    await kit.api().asMember(a(), ['orders.view', 'orders.view-all', 'orders.edit']);
    const denied = await kit.api().rest('POST', '/orders/dispatch', { ids: ['1'] });

    // Assert
    expect(bad).toEqual([422, 422, 422, 422]);
    expect(denied.status).toBe(403);
  });

  it('writes who sent each order in the activity log', async () => {
    // Arrange
    const order = await kit.confirmed();
    const accountId = await kit.account('finds');
    const member = await kit.api().member(a(), DISPATCH);
    await kit.api().team.signIn(member, a().stores[0]);

    // Act
    await kit.dispatch({ ids: [order.codOrderId], agentId: accountId });

    // Assert
    const rows = await kit.api().sql(
      `SELECT "actorAdministratorId"::text AS actor, "storeId", summary FROM activity_log WHERE "entityId" = $1
       ORDER BY "createdAt" DESC LIMIT 1`,
      [order.codOrderId],
    );
    expect(rows).toEqual([
      { actor: String(member.administratorId), storeId: order.storeId, summary: 'Order sent to a carrier' },
    ]);
  });
});

describe('reading a dispatch', { timeout: TEST_TIMEOUT_MS }, () => {
  const read = async (path: string) => {
    const { status, body } = await kit.api().rest('GET', path);
    return [status, body['code']];
  };

  it('shows a batch to the member who made it only, and only the orders they still reach (M12)', async () => {
    // Arrange
    const accountId = await kit.account('finds');
    const [own, taken] = [await kit.confirmed(), await kit.confirmed()];
    const agent = await kit.api().member(a(), ['orders.view', 'orders.dispatch']);
    const assign = (codOrderId: string, to: number) =>
      kit.api().sql('UPDATE cod_order SET "assigneeId" = $2 WHERE id = $1', [codOrderId, to]);
    for (const { codOrderId } of [own, taken]) await assign(codOrderId, agent.administratorId);
    await kit.api().team.signIn(agent, a().stores[0]);
    const { batchId } = await kit.dispatch({ ids: [own.codOrderId, taken.codOrderId], agentId: accountId });
    const whole = await kit.batch(batchId);

    // Act
    await assign(taken.codOrderId, 1);
    const cut = await kit.batch(batchId);
    const others = [];
    for (const business of [a(), suite.fixtures.b]) {
      await kit.api().asOwner(business);
      others.push(await read(`/orders/dispatch/${batchId}`), await read(`/orders/dispatch/${NOBODY}`));
    }

    // Assert
    expect(whole.pending).toHaveLength(2);
    expect(cut.pending).toEqual([own.codOrderId]);
    expect(others).toEqual(others.map(() => [404, C.BATCH_NOT_FOUND]));
  });

  it("shows an order's newest parcel, null before the first, and no other business's", async () => {
    // Arrange
    const order = await kit.confirmed();
    const accountId = await kit.account('finds');
    const path = `/orders/${order.codOrderId}/parcel`;
    const none = await kit.api().rest('GET', path);
    fakes.finds.script.push(refusing('carrierRejected', '12 rue du Buyer'));
    await kit.dispatch({ ids: [order.codOrderId], agentId: accountId });
    await kit.run(kit.jobs[0]?.parcelId ?? '');
    await kit.api().rest('DELETE', pathOf(CARRIER_ROUTES.account, accountId));

    // Act
    const failed = await kit.api().rest('GET', path);
    await kit.api().asOwner(suite.fixtures.b);
    const foreign = await read(path);

    // Assert
    expect(none).toMatchObject({ status: 200, body: { parcel: null } });
    expect(failed.body).toMatchObject({
      parcel: {
        state: 'failed',
        reason: 'carrierRejected',
        agent: { id: accountId, system: 'noest' },
        trackingNumber: null,
        dispatchedAt: null,
      },
    });
    // The carrier's words may quote the buyer: only the batch's maker sees them.
    expect(failed.text).not.toContain('rue du Buyer');
    expect(foreign).toEqual([404, C.ORDER_NOT_FOUND]);
  });

  it("names the business's own accounts to choose from, and nothing else of them", async () => {
    // Arrange
    const ofB = await kit.account('finds', {}, suite.fixtures.b);
    const own = await kit.account('idempotent', { name: 'Depot' });
    await kit.api().asMember(a(), ['orders.view', 'orders.dispatch']);

    // Act
    const answer = await kit.api().rest('GET', '/orders/dispatch/agents');

    // Assert
    const agents = answer.body as unknown as { id: string }[];
    expect(agents).toContainEqual({ id: own, name: 'Depot', system: DISPATCH_FAKES.idempotent });
    expect(agents.map(({ id }) => id)).not.toContain(ofB);
    expect(agents.every((agent) => Object.keys(agent).length === 3)).toBe(true);
  });
});

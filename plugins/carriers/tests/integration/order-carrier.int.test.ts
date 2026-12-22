import { ACTIVITY_ACTIONS, CARRIER_ACCOUNT_ERROR_CODES as A, CARRIER_ROUTES, type PermissionKey } from '@cod/shared';
import {
  type BusinessFixture,
  createTwoBusinesses,
  PLUGIN_TEST_INITIAL_DATA,
  type StoreFixture,
  type TwoBusinesses,
} from '@cod/testing';
import { ActionStores } from '@cod/plugin-order-ops';
import { TransactionalConnection } from '@vendure/core';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { projectionKit } from '../../../order-intake/tests/integration/cod-order-projection-kit';
import { MOVE_CONFLICT_CODE, ORDER_CARRIER_ERROR_CODES as C, ORDER_CARRIER_ROUTE } from '../../domain/constants';
import { CarrierAccountRefusalError } from '../../domain/errors';
import { ParcelRepository } from '../../infrastructure/parcel.repository';
import {
  BOOT_TIMEOUT_MS,
  carriersKit,
  carriersTestEnvironment,
  untilOneWaits,
  pathOf,
  TEST_TIMEOUT_MS,
} from './carriers-kit';
import { connectBody } from './endpoint-registry';

const { server, adminClient } = carriersTestEnvironment(943);
const DISPATCH: readonly PermissionKey[] = ['orders.view', 'orders.dispatch'];
let fixtures: TwoBusinesses;
let kit: ReturnType<typeof carriersKit>;
let orders: ReturnType<typeof projectionKit>;

beforeAll(async () => {
  await server.init({ initialData: PLUGIN_TEST_INITIAL_DATA, customerCount: 0 });
  fixtures = await createTwoBusinesses(adminClient);
  kit = carriersKit(server.app, adminClient);
  orders = projectionKit(server.app, 943_000);
}, BOOT_TIMEOUT_MS);

afterAll(async () => {
  await server.destroy();
});

const anOrder = async (business: BusinessFixture, store: StoreFixture = business.stores[0], status = 'Confirmed') =>
  (await orders.seedOrder(business, store, { status })).id;
const patch = (codOrderId: string, agentId: unknown) =>
  kit.rest('PATCH', pathOf(ORDER_CARRIER_ROUTE, codOrderId), { agentId });
const carrierOf = async (codOrderId: string) => (await orders.rowOf(codOrderId))['carrierAccountId'];

/** An account of `business`, whose owner stays signed in. */
const anAccount = async (business: BusinessFixture): Promise<string> => {
  await kit.asOwner(business);
  return (await kit.connect(connectBody())).id;
};

const aParcel = async (business: BusinessFixture, codOrderId: string, carrierAccountId: string): Promise<string> =>
  server.app.get(ParcelRepository).insert(await kit.scopeOf(business), {
    storeId: business.stores[0].id,
    codOrderId,
    orderId: codOrderId,
    carrierAccountId,
    batchId: '9',
    reference: `ref-${codOrderId}`,
    openingAllowed: true,
  });

describe('PATCH /orders/:id/carrier', { timeout: TEST_TIMEOUT_MS }, () => {
  it('sets then clears the carrier of a Confirmed order, with an activity row and no staff touch', async () => {
    // Arrange
    const { a } = fixtures;
    const account = await anAccount(a);
    const order = await anOrder(a);
    const before = await orders.rowOf(order);

    // Act
    const set = await patch(order, account);
    const chosen = await orders.rowOf(order);
    const cleared = await patch(order, null);

    // Assert
    expect([set, cleared]).toMatchObject([
      { status: 204, text: '' },
      { status: 204, text: '' },
    ]);
    expect(chosen).toEqual({ ...before, carrierAccountId: account });
    expect(await orders.rowOf(order)).toEqual(before);
    const log = await kit.sql(`SELECT action, "storeId", diff FROM activity_log WHERE "entityId" = $1`, [order]);
    const row = {
      action: ACTIVITY_ACTIONS.ORDER_UPDATED,
      storeId: a.stores[0].id,
      diff: { codOrderId: order, from: null, to: null, changedFields: ['carrierAccountId'] },
    };
    expect(log).toEqual([row, row]);
  });

  it('answers 409 unless the order is Confirmed and has no live parcel; a failed parcel does not count', async () => {
    // Arrange
    const { a } = fixtures;
    const account = await anAccount(a);
    const statuses = ['Pending', 'Shipped', 'Cancelled'];
    const others = [];
    for (const status of statuses) others.push(await anOrder(a, a.stores[0], status));
    const order = await anOrder(a);
    const parcel = await aParcel(a, order, account);

    // Act
    const refused = [];
    for (const id of others) refused.push(await patch(id, account));
    const dispatching = await patch(order, account);
    await kit.sql(`UPDATE parcel SET state = 'failed' WHERE id = $1`, [parcel]);
    const afterFailure = await patch(order, account);

    // Assert
    expect(refused.map((answer) => [answer.status, answer.body['code']])).toEqual(
      statuses.map(() => [409, C.ORDER_NOT_CONFIRMED]),
    );
    expect(await Promise.all(others.map(carrierOf))).toEqual([null, null, null]);
    expect(dispatching).toMatchObject({ status: 409, body: { code: C.PARCEL_LIVE } });
    expect(dispatching.body['message']).not.toBe(C.PARCEL_LIVE);
    expect(afterFailure.status).toBe(204);
  });

  it("answers 404 for another business's, a deleted or an unknown account, and for another business's order", async () => {
    // Arrange
    const { a, b } = fixtures;
    const [ofB, orderOfB] = [await anAccount(b), await anOrder(b)];
    const deleted = await anAccount(a);
    await kit.rest('DELETE', pathOf(CARRIER_ROUTES.account, deleted));
    const own = await anAccount(a);
    const order = await anOrder(a);

    // Act
    const accounts = [await patch(order, ofB), await patch(order, deleted), await patch(order, '9007199254740993')];
    const foreign = [await patch(orderOfB, own), await patch(orderOfB, null), await patch('9007199254740993', own)];

    // Assert
    for (const answer of accounts) expect(answer).toMatchObject({ status: 404, body: { code: A.NOT_FOUND } });
    for (const answer of foreign) expect(answer).toMatchObject({ status: 404, body: { code: C.ORDER_NOT_FOUND } });
    expect([await carrierOf(order), await carrierOf(orderOfB)]).toEqual([null, null]);
  });

  it('refuses a body the schema does not know (422)', async () => {
    // Arrange
    await kit.asOwner(fixtures.a);
    const order = await anOrder(fixtures.a);

    // Act
    const answers = [await patch(order, 'x1'), await patch(order, undefined)];

    // Assert
    for (const answer of answers) expect(answer).toMatchObject({ status: 422, body: { code: A.INVALID_INPUT } });
  });

  it('reaches only the orders the caller may list on the stores where they hold orders.dispatch', async () => {
    // Arrange
    const { a } = fixtures;
    const account = await anAccount(a);
    const [own, colleague, otherStore] = [await anOrder(a), await anOrder(a), await anOrder(a, a.stores[1])];
    const agent = await kit.member(a, DISPATCH, [a.stores[0]]);
    await kit.sql('UPDATE cod_order SET "assigneeId" = $2 WHERE id = $1', [own, String(agent.administratorId)]);
    await kit.team.signIn(agent, a.stores[0]);

    // Act
    const answers = [await patch(own, account), await patch(colleague, account), await patch(otherStore, account)];
    await kit.asMember(a, [...DISPATCH, 'orders.view-all'], [a.stores[0]]);
    const manager = [await patch(colleague, account), await patch(otherStore, account)];
    await kit.asMember(a, ['orders.view', 'orders.view-all', 'orders.edit']);
    const denied = await patch(colleague, null);

    // Assert
    expect(answers.map((answer) => answer.status)).toEqual([204, 404, 404]);
    expect(manager.map((answer) => answer.status)).toEqual([204, 404]);
    expect(denied.status).toBe(403);
    expect(await carrierOf(otherStore)).toBeNull();
  });

  it('waits for a delete that holds the account, then answers 404', async () => {
    // Arrange: the delete has locked and marked the account, and has not committed
    const { a } = fixtures;
    const account = await anAccount(a);
    const order = await anOrder(a);
    const runner = server.app.get(TransactionalConnection).rawConnection.createQueryRunner();
    await runner.startTransaction();
    await runner.query('SELECT 1 FROM carrier_account WHERE id = $1 FOR UPDATE', [account]);
    await runner.query('UPDATE carrier_account SET "deletedAt" = now() WHERE id = $1', [account]);

    // Act
    const choosing = patch(order, account);
    await untilOneWaits(kit);
    await runner.commitTransaction();
    await runner.release();

    // Assert
    expect(await choosing).toMatchObject({ status: 404, body: { code: A.NOT_FOUND } });
    expect(await carrierOf(order)).toBeNull();
  });

  it("answers order-ops' move conflict as a translated 409 (M10)", async () => {
    // Arrange
    await kit.asOwner(fixtures.a);
    const conflict = Object.assign(new CarrierAccountRefusalError(A.BUSY), { code: MOVE_CONFLICT_CODE });
    const spy = vi.spyOn(server.app.get(ActionStores), 'run').mockRejectedValueOnce(conflict);

    // Act
    const answer = await patch('5', null);
    spy.mockRestore();

    // Assert
    expect(answer).toMatchObject({ status: 409, body: { code: MOVE_CONFLICT_CODE } });
    expect(answer.body['message']).not.toBe(MOVE_CONFLICT_CODE);
  });
});

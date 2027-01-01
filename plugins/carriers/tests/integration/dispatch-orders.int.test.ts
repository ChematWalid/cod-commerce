import { DISPATCH_ROUTES, type DispatchOrderView, type PermissionKey } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { TEST_TIMEOUT_MS } from './carriers-kit';
import { dispatchKit, dispatchSuite } from './dispatch-kit';

const suite = dispatchSuite(984);
const kit = dispatchKit(suite);
const a = () => suite.fixtures.a;
const DISPATCH: readonly PermissionKey[] = ['orders.view', 'orders.view-all', 'orders.dispatch'];
const NOBODY = '9007199254740993';

const read = async (ids: readonly string[]) => {
  const answer = await kit.api().rest('POST', DISPATCH_ROUTES.orders, { ids });
  return { ...answer, orders: answer.body as unknown as DispatchOrderView[] };
};

describe('POST /orders/dispatch/orders', { timeout: TEST_TIMEOUT_MS }, () => {
  it('answers what the dialog shows of each order, with no phone or address, and writes nothing', async () => {
    // Arrange
    const [first, second] = [await kit.confirmed(), await kit.confirmed(a().stores[0], 2)];
    const accountId = await kit.account('finds');
    await kit.choose(first.codOrderId, accountId);
    await kit.api().asMember(a(), DISPATCH);
    const written = () =>
      kit.api().sql('SELECT (SELECT count(*) FROM parcel) AS p, (SELECT count(*) FROM dispatch_batch) AS b');
    const before = await written();

    // Act
    const answer = await read([first.codOrderId, second.codOrderId]);

    // Assert
    expect(answer.status).toBe(200);
    expect(answer.orders).toEqual([
      expect.objectContaining({ id: first.codOrderId, carrierAccountId: accountId }),
      expect.objectContaining({
        id: second.codOrderId,
        carrierAccountId: null,
        items: [{ label: expect.any(String) as string, quantity: 2 }],
      }),
    ]);
    expect(Object.keys(answer.orders[0] ?? {}).sort()).toEqual(
      ['carrierAccountId', 'customerName', 'id', 'items', 'orderNumber', 'origins'].sort(),
    );
    expect(await written()).toEqual(before);
  });

  it("leaves out another business's, an unknown and an unreachable order, all alike", async () => {
    // Arrange
    const [own, other] = [await kit.confirmed(), await kit.confirmed()];
    const foreign = await kit.confirmed(suite.fixtures.b.stores[0]);
    const agent = await kit.api().member(a(), ['orders.view', 'orders.dispatch']);
    await kit
      .api()
      .sql('UPDATE cod_order SET "assigneeId" = $2 WHERE id = $1', [own.codOrderId, String(agent.administratorId)]);
    await kit.api().team.signIn(agent, a().stores[0]);

    // Act
    const answer = await read([own.codOrderId, other.codOrderId, foreign.codOrderId, NOBODY]);

    // Assert
    expect(answer.orders.map(({ id }) => id)).toEqual([own.codOrderId]);
  });

  it('refuses a malformed request (422) and a member without the permission (403)', async () => {
    // Arrange
    await kit.api().asOwner(a());
    const many = Array.from({ length: 101 }, (_, index) => String(index + 1));

    // Act
    const bad = [];
    for (const ids of [[], many, ['1', '1']]) bad.push((await read(ids)).status);
    await kit.api().asMember(a(), ['orders.view', 'orders.view-all', 'orders.edit']);
    const denied = await read(['1']);

    // Assert
    expect(bad).toEqual([422, 422, 422]);
    expect(denied.status).toBe(403);
  });
});

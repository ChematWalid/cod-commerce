import { OutboxParkError } from '@cod/plugin-platform-outbox';
import { createTwoBusinesses, PLUGIN_TEST_INITIAL_DATA, type TwoBusinesses } from '@cod/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { distributionKit, distributionTestEnvironment, type TestMember } from './distribution-kit';

const BOOT_TIMEOUT_MS = 240_000;
const SETUP_TIMEOUT_MS = 180_000;
const { server, adminClient } = distributionTestEnvironment(961);

let fixtures: TwoBusinesses;
let kit: ReturnType<typeof distributionKit>;
let first: TestMember;
let second: TestMember;
let noOrderView: TestMember;
let secondStoreOnly: TestMember;
let foreign: TestMember;

beforeAll(async () => {
  await server.init({ initialData: PLUGIN_TEST_INITIAL_DATA, customerCount: 0 });
  fixtures = await createTwoBusinesses(adminClient);
  kit = distributionKit(server.app, adminClient, 961_000);
}, BOOT_TIMEOUT_MS);

beforeAll(async () => {
  const { a, b } = fixtures;
  first = await kit.member(a, ['orders.view']);
  second = await kit.member(a, ['orders.view']);
  noOrderView = await kit.member(a, ['team.members.view']);
  secondStoreOnly = await kit.member(a, ['orders.view'], [a.stores[1]]);
  foreign = await kit.member(b, ['orders.view']);
  await kit.useMode(a, 'evenly');
  await kit.useMode(b, 'evenly');
}, SETUP_TIMEOUT_MS);

afterAll(async () => {
  await server.destroy();
});

/** P4.S4 Task 4 (D4409–D4411): a placed order is handed out by the `order.placed` consumer. */
describe('automatic assignment of a placed order', () => {
  it('gives a placed order in an evenly business to the member with the fewest open, with one system row', async () => {
    // Arrange
    const { a } = fixtures;
    await kit.onlyReceiving(a, [first, second]);
    await kit.holding(a, first, 1);
    const order = await kit.seedOrder(a, a.stores[0]);

    // Act
    await kit.deliver(a, order.id);

    // Assert
    const { assigneeId, events } = await kit.assignmentOf(order.id);
    expect(assigneeId).toBe(second.administratorId);
    expect(events).toEqual([
      {
        actorKind: 'system',
        payload: {
          fromAssigneeId: null,
          toAssigneeId: second.administratorId,
          how: 'auto',
          reason: 'evenly',
          ruleId: null,
          hop: null,
        },
      },
    ]);
  });

  it('does nothing on a repeat delivery: one assignee, one timeline row', async () => {
    // Arrange
    const { a } = fixtures;
    await kit.onlyReceiving(a, [first, second]);
    const order = await kit.seedOrder(a, a.stores[0]);
    await kit.deliver(a, order.id);
    const before = await kit.assignmentOf(order.id);

    // Act: the other member now has fewer open, so a second pick would move the order
    await kit.deliver(a, order.id);

    // Assert
    const after = await kit.assignmentOf(order.id);
    expect(after.assigneeId).toBe(before.assigneeId);
    expect(after.events).toHaveLength(1);
  });

  it('leaves an order a manager unassigned before the delivery ran unassigned (m10)', async () => {
    // Arrange
    const { a } = fixtures;
    await kit.onlyReceiving(a, [first]);
    const order = await kit.seedOrder(a, a.stores[0]);
    await kit.sql(`UPDATE cod_order SET "assignedAt" = now() WHERE "id" = $1`, [order.id]);

    // Act
    await kit.deliver(a, order.id);

    // Assert
    expect(await kit.assignmentOf(order.id)).toEqual({ assigneeId: null, events: [] });
  });

  it('leaves an order its creator already holds alone', async () => {
    // Arrange
    const { a } = fixtures;
    await kit.onlyReceiving(a, [first]);
    const order = await kit.seedOrder(a, a.stores[0]);
    await kit.sql(`UPDATE cod_order SET "assigneeId" = $2, "assignedAt" = now() WHERE "id" = $1`, [
      order.id,
      second.administratorId,
    ]);

    // Act
    await kit.deliver(a, order.id);

    // Assert
    expect(await kit.assignmentOf(order.id)).toEqual({ assigneeId: second.administratorId, events: [] });
  });

  it('parks a malformed delivery', async () => {
    // Arrange
    const { a } = fixtures;
    const order = await kit.seedOrder(a, a.stores[0]);

    // Act
    const attempt = kit.deliver(a, order.id, { orderId: 'not-an-id' });

    // Assert
    await expect(attempt).rejects.toBeInstanceOf(OutboxParkError);
  });

  it("never picks a member of another business, even one with less load (A's own member holds 3)", async () => {
    // Arrange
    const { a, b } = fixtures;
    await kit.onlyReceiving(a, [first]);
    await kit.onlyReceiving(b, [foreign]);
    await kit.holding(a, first, 3);
    const order = await kit.seedOrder(a, a.stores[0]);

    // Act
    await kit.deliver(a, order.id);

    // Assert
    expect((await kit.assignmentOf(order.id)).assigneeId).toBe(first.administratorId);
  });

  it("never picks a member without orders.view on the order's store (R3)", async () => {
    // Arrange
    const { a } = fixtures;
    await kit.onlyReceiving(a, [first, noOrderView, secondStoreOnly]);
    await kit.holding(a, first, 4);
    const onFirstStore = await kit.seedOrder(a, a.stores[0]);
    const onSecondStore = await kit.seedOrder(a, a.stores[1]);

    // Act
    await kit.deliver(a, onFirstStore.id);
    await kit.deliver(a, onSecondStore.id);

    // Assert
    expect((await kit.assignmentOf(onFirstStore.id)).assigneeId).toBe(first.administratorId);
    expect((await kit.assignmentOf(onSecondStore.id)).assigneeId).toBe(secondStoreOnly.administratorId);
  });

  it('leaves the order unassigned when no member can take it', async () => {
    // Arrange
    const { a } = fixtures;
    await kit.onlyReceiving(a, [noOrderView]);
    const order = await kit.seedOrder(a, a.stores[0]);

    // Act
    await kit.deliver(a, order.id);

    // Assert
    expect(await kit.assignmentOf(order.id)).toEqual({ assigneeId: null, events: [] });
  });

  it('skips the order, and acknowledges the delivery, when the stored settings no longer parse', async () => {
    // Arrange
    const { b } = fixtures;
    await kit.onlyReceiving(b, [foreign]);
    await kit.sql(`UPDATE assignment_settings SET "workingHours" = '{}'::jsonb WHERE "businessId" = $1`, [
      b.businessId,
    ]);
    const order = await kit.seedOrder(b, b.stores[0]);

    // Act
    await kit.deliver(b, order.id);

    // Assert
    expect(await kit.assignmentOf(order.id)).toEqual({ assigneeId: null, events: [] });
  });
});

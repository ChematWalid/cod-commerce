import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import { ACTIVITY_ACTIONS, SUGGESTED_CANCEL_REASONS } from '@cod/shared';
import { createTwoBusinesses, PLUGIN_TEST_INITIAL_DATA, type TwoBusinesses } from '@cod/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fieldsOf, rowsOf, SettingsApiKit, settingsApiEnvironment } from './settings-api-kit';

const BOOT_TIMEOUT_MS = 180_000;
const SNOWFLAKE_WORKER_ID = 961;
const NAME_TAKEN = 'order-ops.name-taken';
const INVALID_INPUT = 'order-ops.invalid-input';

/** Every settings route, with a body a writer would send, for the permission matrix. */
const READS = [
  ['GET', '/cancel-reasons'],
  ['GET', '/custom-status'],
  ['GET', '/order-settings'],
] as const;

/** The settings REST routes (P4.S1 Task 8, D4113): permissions, seed-once, counts, validation and archive. */
describe('order-ops settings over REST', () => {
  const { server, adminClient } = settingsApiEnvironment(SNOWFLAKE_WORKER_ID, {
    plugins: [RbacPlugin],
    partitionedSchemas: [ACTIVITY_LOG_SCHEMA],
  });
  let fixtures: TwoBusinesses;
  let fresh: TwoBusinesses;
  let kit: SettingsApiKit;

  beforeAll(async () => {
    await server.init({ initialData: PLUGIN_TEST_INITIAL_DATA, customerCount: 0 });
    fixtures = await createTwoBusinesses(adminClient);
    fresh = await createTwoBusinesses(adminClient);
    kit = new SettingsApiKit(server.app, adminClient);
  }, BOOT_TIMEOUT_MS);

  afterAll(async () => {
    await server.destroy();
  });

  it('lets orders.view read the settings and refuses it every write', async () => {
    // Arrange
    const { a } = fixtures;
    await kit.asOwner(a);
    const reason = fieldsOf(await kit.rest('POST', '/cancel-reasons', { name: 'perm', color: 'red' }));
    const status = fieldsOf(await kit.rest('POST', '/custom-status', { name: 'perm', color: 'red' }));
    await kit.asMember(a, ['orders.view']);

    // Act
    const reads = await Promise.all(READS.map(([method, path]) => kit.rest(method, path)));
    const writes = await Promise.all([
      kit.rest('POST', '/cancel-reasons', { name: 'nope', color: 'red' }),
      kit.rest('POST', '/cancel-reasons/suggested'),
      kit.rest('PATCH', `/cancel-reasons/${String(reason['id'])}`, { name: 'nope' }),
      kit.rest('DELETE', `/cancel-reasons/${String(reason['id'])}`),
      kit.rest('POST', '/custom-status', { name: 'nope', color: 'red' }),
      kit.rest('PATCH', `/custom-status/${String(status['id'])}`, { name: 'nope' }),
      kit.rest('PUT', '/order-settings', { requireCancelReason: true, useLabelStatuses: true }),
    ]);

    // Assert
    expect(reads.map((answer) => answer.status)).toEqual([200, 200, 200]);
    expect(writes.map((answer) => answer.status)).toEqual([403, 403, 403, 403, 403, 403, 403]);
  });

  it('lets store.settings.edit write and refuses it the reads', async () => {
    // Arrange
    await kit.asMember(fixtures.a, ['store.settings.edit']);

    // Act
    const created = await kit.rest('POST', '/cancel-reasons', { name: 'by editor', color: 'blue' });
    const saved = await kit.rest('PUT', '/order-settings', { requireCancelReason: true, useLabelStatuses: false });
    const reads = await Promise.all(READS.map(([method, path]) => kit.rest(method, path)));

    // Assert
    expect(created.status).toBe(201);
    expect(fieldsOf(created)).toMatchObject({ name: 'by editor', color: 'blue', askForNote: false, archived: false });
    expect(saved).toEqual({
      status: 200,
      body: { requireCancelReason: true, useLabelStatuses: false, carrierSilenceDays: null },
    });
    expect(reads.map((answer) => answer.status)).toEqual([403, 403, 403]);
    expect(await kit.activityCount(fixtures.a, ACTIVITY_ACTIONS.ORDER_SETTINGS_UPDATED)).toBe(1);
  });

  it('refuses every write to a member holding store.settings.edit on one store of two (D4120)', async () => {
    // Arrange
    const { a } = fixtures;
    await kit.asOwner(a);
    const reason = fieldsOf(await kit.rest('POST', '/cancel-reasons', { name: 'store-limited', color: 'red' }));
    const status = fieldsOf(await kit.rest('POST', '/custom-status', { name: 'store-limited', color: 'red' }));
    const before = await kit.rest('GET', '/order-settings');
    await kit.asMember(a, ['store.settings.edit', 'orders.view'], [a.stores[0]]);

    // Act
    const writes = await Promise.all([
      kit.rest('POST', '/cancel-reasons', { name: 'limited', color: 'red' }),
      kit.rest('POST', '/cancel-reasons/suggested'),
      kit.rest('PATCH', `/cancel-reasons/${String(reason['id'])}`, { name: 'limited' }),
      kit.rest('DELETE', `/cancel-reasons/${String(reason['id'])}`),
      kit.rest('POST', '/custom-status', { name: 'limited', color: 'red' }),
      kit.rest('PATCH', `/custom-status/${String(status['id'])}`, { name: 'limited' }),
      kit.rest('PUT', '/order-settings', { requireCancelReason: true, useLabelStatuses: true }),
    ]);
    const after = await kit.rest('GET', '/order-settings');
    const reasons = rowsOf(await kit.rest('GET', '/cancel-reasons'));

    // Assert
    expect(writes.map((answer) => answer.status)).toEqual([403, 403, 403, 403, 403, 403, 403]);
    expect(after.body).toEqual(before.body);
    expect(reasons.find((row) => row['id'] === reason['id'])).toMatchObject({ name: 'store-limited', archived: false });
    expect(reasons.some((row) => row['name'] === 'limited')).toBe(false);
  });

  it('seeds the suggested reasons exactly once, even for two calls at once', async () => {
    // Arrange
    const { a, b } = fresh;
    await kit.asOwner(a);

    // Act
    const [first, second] = await Promise.all([
      kit.rest('POST', '/cancel-reasons/suggested'),
      kit.rest('POST', '/cancel-reasons/suggested'),
    ]);
    const third = await kit.rest('POST', '/cancel-reasons/suggested');
    await kit.asOwner(b);
    await kit.rest('POST', '/cancel-reasons', { name: SUGGESTED_CANCEL_REASONS[0]?.name, color: 'red' });
    const [concurrentB] = await Promise.all([
      kit.rest('POST', '/cancel-reasons/suggested'),
      kit.rest('POST', '/cancel-reasons/suggested'),
    ]);

    // Assert
    const names = SUGGESTED_CANCEL_REASONS.map((reason) => reason.name);
    expect([first.status, second.status, third.status]).toEqual([200, 200, 200]);
    expect(rowsOf(first).map((row) => row['name'])).toEqual(names);
    expect(rowsOf(second)).toEqual(rowsOf(first));
    expect(rowsOf(third)).toEqual(rowsOf(first));
    expect(await kit.activityCount(a, ACTIVITY_ACTIONS.CANCEL_REASON_CREATED)).toBe(names.length);
    expect(rowsOf(concurrentB)).toHaveLength(names.length);
    expect(await kit.activityCount(b, ACTIVITY_ACTIONS.CANCEL_REASON_CREATED)).toBe(names.length);
  });

  it("counts each reason's orders over the caller's stores only", async () => {
    // Arrange
    const { a } = fixtures;
    const [first, second] = a.stores;
    await kit.asOwner(a);
    const reason = fieldsOf(await kit.rest('POST', '/cancel-reasons', { name: 'counted', color: 'teal' }));
    const id = String(reason['id']);
    await kit.cancelledOrder(a, first, id);
    await kit.cancelledOrder(a, second, id);
    await kit.cancelledOrder(a, second, id);

    // Act
    const owner = rowsOf(await kit.rest('GET', '/cancel-reasons'));
    await kit.asMember(a, ['orders.view'], [first]);
    const firstOnly = rowsOf(await kit.rest('GET', '/cancel-reasons'));

    // Assert
    expect(owner.find((row) => row['id'] === id)?.['orderCount']).toBe(3);
    expect(firstOnly.find((row) => row['id'] === id)?.['orderCount']).toBe(1);
  });

  it('archives a used reason and keeps it on its orders', async () => {
    // Arrange
    const { a } = fixtures;
    await kit.asOwner(a);
    const reason = fieldsOf(await kit.rest('POST', '/cancel-reasons', { name: 'to archive', color: 'gray' }));
    const id = String(reason['id']);
    const orderId = await kit.cancelledOrder(a, a.stores[0], id);

    // Act
    const archived = await kit.rest('DELETE', `/cancel-reasons/${id}`);
    const listed = rowsOf(await kit.rest('GET', '/cancel-reasons')).find((row) => row['id'] === id);

    // Assert
    expect(archived.status).toBe(200);
    expect(fieldsOf(archived)).toMatchObject({ id, archived: true });
    expect(listed).toMatchObject({ archived: true, orderCount: 1 });
    const [order] = await kit.sql<{ cancelReasonId: string }>('SELECT "cancelReasonId" FROM cod_order WHERE id = $1', [
      orderId,
    ]);
    expect(order?.cancelReasonId).toBe(id);
    expect(await kit.activityCount(a, ACTIVITY_ACTIONS.CANCEL_REASON_ARCHIVED)).toBe(1);
  });

  it('refuses a colour outside the nine names and a taken name, with stable codes', async () => {
    // Arrange
    await kit.asOwner(fixtures.a);
    const taken = fieldsOf(await kit.rest('POST', '/custom-status', { name: 'Waiting', color: 'amber' }));
    await kit.rest('POST', '/cancel-reasons', { name: 'other one', color: 'amber' });
    const second = fieldsOf(await kit.rest('POST', '/cancel-reasons', { name: 'second one', color: 'amber' }));

    // Act
    const answers = await Promise.all([
      kit.rest('POST', '/cancel-reasons', { name: 'hex', color: '#ff0000' }),
      kit.rest('POST', '/custom-status', { name: 'magenta', color: 'magenta' }),
      kit.rest('PATCH', `/custom-status/${String(taken['id'])}`, { color: 'cyan' }),
      kit.rest('POST', '/custom-status', { name: 'Waiting', color: 'red' }),
      kit.rest('POST', '/cancel-reasons', { name: 'other one', color: 'red' }),
      kit.rest('PATCH', `/cancel-reasons/${String(second['id'])}`, { name: 'other one' }),
    ]);
    const label = await kit.rest('POST', '/custom-status', { name: 'Waiting', color: 'red', kind: 'label' });

    // Assert
    expect(answers.map((answer) => [answer.status, fieldsOf(answer)['code']])).toEqual([
      [400, INVALID_INPUT],
      [400, INVALID_INPUT],
      [400, INVALID_INPUT],
      [409, NAME_TAKEN],
      [409, NAME_TAKEN],
      [409, NAME_TAKEN],
    ]);
    expect(label.status).toBe(201);
    expect(fieldsOf(label)).toMatchObject({ kind: 'label', isActive: true, description: '' });
  });

  it('answers the settings defaults, then the saved ones, and lists both status kinds', async () => {
    // Arrange
    const { b } = fixtures;
    await kit.asOwner(b);
    const before = await kit.rest('GET', '/order-settings');

    // Act
    await kit.rest('PUT', '/order-settings', { requireCancelReason: false, useLabelStatuses: true });
    await kit.rest('POST', '/custom-status', { name: 'Shown', color: 'green', kind: 'label' });
    const after = await kit.rest('GET', '/order-settings');
    const statuses = rowsOf(await kit.rest('GET', '/custom-status'));

    // Assert
    expect(before.body).toEqual({ requireCancelReason: false, useLabelStatuses: false, carrierSilenceDays: null });
    expect(after.body).toEqual({ requireCancelReason: false, useLabelStatuses: true, carrierSilenceDays: null });
    expect(statuses.map((row) => [row['name'], row['kind']])).toEqual([['Shown', 'label']]);
  });
});

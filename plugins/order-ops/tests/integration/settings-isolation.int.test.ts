import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import { createTwoBusinesses, failureOf, PLUGIN_TEST_INITIAL_DATA, type TwoBusinesses } from '@cod/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fieldsOf, rowsOf, SettingsApiKit, settingsApiEnvironment } from './settings-api-kit';

const BOOT_TIMEOUT_MS = 180_000;
const SNOWFLAKE_WORKER_ID = 962;

const REASON_FIELDS = 'id name color askForNote archived sortOrder orderCount';
const STATUS_FIELDS = 'id kind name description color isActive';
const CREATE_REASON = `mutation ($input: CreateCancelReasonInput!) { createCancelReason(input: $input) { ${REASON_FIELDS} } }`;
const UPDATE_REASON = `mutation ($id: String!, $input: UpdateCancelReasonInput!) {
  updateCancelReason(id: $id, input: $input) { ${REASON_FIELDS} }
}`;
const ARCHIVE_REASON = `mutation ($id: String!) { archiveCancelReason(id: $id) { ${REASON_FIELDS} } }`;
const SEED = `mutation { seedSuggestedCancelReasons { ${REASON_FIELDS} } }`;
const REASONS = `query { cancelReasons { ${REASON_FIELDS} } }`;
const CREATE_STATUS = `mutation ($input: CreateCustomStatusInput!) { createCustomStatus(input: $input) { ${STATUS_FIELDS} } }`;
const UPDATE_STATUS = `mutation ($id: String!, $input: UpdateCustomStatusInput!) {
  updateCustomStatus(id: $id, input: $input) { ${STATUS_FIELDS} }
}`;
const STATUSES = `query { customStatuses { ${STATUS_FIELDS} } }`;
const SETTINGS = 'query { orderSettings { requireCancelReason useLabelStatuses } }';
const SAVE_SETTINGS = `mutation ($input: OrderSettingsInput!) {
  updateOrderSettings(input: $input) { requireCancelReason useLabelStatuses }
}`;

interface ReasonResult {
  readonly id: string;
  readonly name: string;
  readonly orderCount: number | null;
}

interface StatusResult {
  readonly id: string;
  readonly kind: string;
}

/** The settings over GraphQL, as the dashboard reads them, and two-business isolation on both surfaces (ADR 0002). */
describe('order-ops settings over GraphQL and between businesses', () => {
  const { server, adminClient } = settingsApiEnvironment(SNOWFLAKE_WORKER_ID, {
    plugins: [RbacPlugin],
    partitionedSchemas: [ACTIVITY_LOG_SCHEMA],
  });
  let fixtures: TwoBusinesses;
  let kit: SettingsApiKit;
  let reasonOfA: ReasonResult;
  let statusOfA: StatusResult;

  beforeAll(async () => {
    await server.init({ initialData: PLUGIN_TEST_INITIAL_DATA, customerCount: 0 });
    fixtures = await createTwoBusinesses(adminClient);
    kit = new SettingsApiKit(server.app, adminClient);
    await kit.asOwner(fixtures.a);
    reasonOfA = (
      await kit.gql<{ createCancelReason: ReasonResult }>(CREATE_REASON, {
        input: { name: 'A only', color: 'red', askForNote: null },
      })
    ).createCancelReason;
    statusOfA = (
      await kit.gql<{ createCustomStatus: StatusResult }>(CREATE_STATUS, {
        input: { name: 'A status', color: 'blue', kind: 'label' },
      })
    ).createCustomStatus;
    await kit.gql(SAVE_SETTINGS, { input: { requireCancelReason: true, useLabelStatuses: true } });
  }, BOOT_TIMEOUT_MS);

  afterAll(async () => {
    await server.destroy();
  });

  it('reads and writes the same settings as REST', async () => {
    // Arrange
    await kit.asOwner(fixtures.a);

    // Act
    const { cancelReasons } = await kit.gql<{ cancelReasons: ReasonResult[] }>(REASONS);
    const { customStatuses } = await kit.gql<{ customStatuses: StatusResult[] }>(STATUSES);
    const updated = await kit.gql<{ updateCancelReason: ReasonResult }>(UPDATE_REASON, {
      id: reasonOfA.id,
      input: { name: 'A renamed', color: null },
    });
    const restReasons = rowsOf(await kit.rest('GET', '/cancel-reasons'));
    const restSettings = await kit.rest('GET', '/order-settings');

    // Assert
    expect(cancelReasons).toEqual([{ ...reasonOfA, orderCount: 0 }]);
    expect(reasonOfA).toMatchObject({ name: 'A only', orderCount: null });
    expect(customStatuses).toEqual([statusOfA]);
    expect(updated.updateCancelReason.name).toBe('A renamed');
    expect(restReasons.map((row) => row['name'])).toEqual(['A renamed']);
    expect(restSettings.body).toEqual({ requireCancelReason: true, useLabelStatuses: true, carrierSilenceDays: null });
  });

  it("keeps a business's silent days to itself, and a save without them leaves them", async () => {
    const both = { requireCancelReason: false, useLabelStatuses: false };
    await kit.asOwner(fixtures.a);
    await kit.rest('PUT', '/order-settings', { ...both, carrierSilenceDays: 5 });
    const kept = await kit.rest('PUT', '/order-settings', { requireCancelReason: true, useLabelStatuses: true });
    const outside = await kit.rest('PUT', '/order-settings', { ...both, carrierSilenceDays: 0 });
    await kit.asOwner(fixtures.b);
    const ofB = await kit.rest('GET', '/order-settings');

    expect(kept.body).toEqual({ requireCancelReason: true, useLabelStatuses: true, carrierSilenceDays: 5 });
    expect(outside.status).toBe(422);
    expect(ofB.body).toMatchObject({ carrierSilenceDays: null });
  });

  it('answers the stable codes on GraphQL and refuses a writer-less member', async () => {
    // Arrange
    await kit.asOwner(fixtures.a);
    const taken = await failureOf(kit.gql(CREATE_STATUS, { input: { name: 'A status', color: 'red', kind: 'label' } }));
    const colour = await failureOf(kit.gql(CREATE_REASON, { input: { name: 'pink-ish', color: 'fuchsia' } }));
    await kit.asMember(fixtures.a, ['orders.view']);

    // Act
    const forbidden = await failureOf(kit.gql(SEED));
    const read = await kit.gql<{ orderSettings: unknown }>(SETTINGS);

    // Assert
    expect(taken.codes).toEqual(['order-ops.name-taken']);
    expect(colour.codes).toEqual(['order-ops.invalid-input']);
    expect(forbidden.codes).toEqual(['FORBIDDEN']);
    expect(read.orderSettings).toEqual({ requireCancelReason: true, useLabelStatuses: true });
  });

  it("never shows B the reasons, statuses or settings of A, and answers A's ids as unknown", async () => {
    // Arrange
    await kit.asOwner(fixtures.b);

    // Act
    const { cancelReasons } = await kit.gql<{ cancelReasons: ReasonResult[] }>(REASONS);
    const { customStatuses } = await kit.gql<{ customStatuses: StatusResult[] }>(STATUSES);
    const { orderSettings } = await kit.gql<{ orderSettings: unknown }>(SETTINGS);
    const update = await failureOf(kit.gql(UPDATE_REASON, { id: reasonOfA.id, input: { name: 'stolen' } }));
    const archive = await failureOf(kit.gql(ARCHIVE_REASON, { id: reasonOfA.id }));
    const status = await failureOf(kit.gql(UPDATE_STATUS, { id: statusOfA.id, input: { isActive: false } }));
    const rest = await Promise.all([
      kit.rest('PATCH', `/cancel-reasons/${reasonOfA.id}`, { name: 'stolen' }),
      kit.rest('DELETE', `/cancel-reasons/${reasonOfA.id}`),
      kit.rest('PATCH', `/custom-status/${statusOfA.id}`, { isActive: false }),
      kit.rest('DELETE', '/cancel-reasons/not-an-id'),
    ]);

    // Assert
    expect(cancelReasons).toEqual([]);
    expect(customStatuses).toEqual([]);
    expect(orderSettings).toEqual({ requireCancelReason: false, useLabelStatuses: false });
    expect(update.codes).toEqual(['order-ops.cancel-reason-unknown']);
    expect(archive.codes).toEqual(['order-ops.cancel-reason-unknown']);
    expect(status.codes).toEqual(['order-ops.custom-status-unknown']);
    expect(rest.map((answer) => [answer.status, fieldsOf(answer)['code']])).toEqual([
      [404, 'order-ops.cancel-reason-unknown'],
      [404, 'order-ops.cancel-reason-unknown'],
      [404, 'order-ops.custom-status-unknown'],
      [404, 'order-ops.cancel-reason-unknown'],
    ]);
  });

  it("leaves A's rows as they were after B's attempts, and seeds B's reasons apart", async () => {
    // Arrange
    await kit.asOwner(fixtures.b);

    // Act
    const { seedSuggestedCancelReasons } = await kit.gql<{ seedSuggestedCancelReasons: ReasonResult[] }>(SEED);
    await kit.asOwner(fixtures.a);
    const { cancelReasons } = await kit.gql<{ cancelReasons: ReasonResult[] }>(REASONS);
    const { customStatuses } = await kit.gql<{ customStatuses: (StatusResult & { isActive: boolean })[] }>(STATUSES);

    // Assert
    expect(seedSuggestedCancelReasons).toHaveLength(7);
    expect(cancelReasons.map((row) => row.name)).toEqual(['A renamed']);
    expect(customStatuses.map((row) => row.isActive)).toEqual([true]);
  });
});

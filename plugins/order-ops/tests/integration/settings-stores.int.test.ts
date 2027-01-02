import { PLUGIN_TEST_INITIAL_DATA } from '@cod/testing';
import { TransactionalConnection } from '@vendure/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DEFAULT_ORDER_SETTINGS, ORDER_OPS_ERROR_CODES } from '../../domain/constants';
import { TypeOrmCancelReasonStore } from '../../infrastructure/cancel-reason.repository';
import { TypeOrmCustomStatusStore } from '../../infrastructure/custom-status.repository';
import { TypeOrmOrderSettingsStore } from '../../infrastructure/order-settings.repository';
import { BUSINESS_A, BUSINESS_B, orderOpsTestEnvironment, sqlStateOf } from './order-ops-kit';

const BOOT_TIMEOUT_MS = 120_000;
/** What the stores answer for a name the unique index refuses (the driver error never leaves them). */
const NAME_TAKEN = ORDER_OPS_ERROR_CODES.NAME_TAKEN;
const CHECK_VIOLATION = '23514';

const reason = (name: string, sortOrder = 0) => ({ name, color: 'red' as const, askForNote: false, sortOrder });
const status = (name: string) => ({
  kind: 'order' as const,
  name,
  description: '',
  color: 'blue' as const,
  isActive: true,
});

/** The business-wide settings tables on a real Postgres: rows, constraints and two-business isolation (ADR 0002). */
describe('order-ops settings stores', () => {
  const { server } = orderOpsTestEnvironment(964);
  const reasons = (): TypeOrmCancelReasonStore => server.app.get(TypeOrmCancelReasonStore);
  const statuses = (): TypeOrmCustomStatusStore => server.app.get(TypeOrmCustomStatusStore);
  const settings = (): TypeOrmOrderSettingsStore => server.app.get(TypeOrmOrderSettingsStore);
  const sql = (statement: string): Promise<unknown> =>
    server.app.get(TransactionalConnection).rawConnection.query(statement);

  beforeAll(async () => {
    await server.init({ initialData: PLUGIN_TEST_INITIAL_DATA, customerCount: 0 });
  }, BOOT_TIMEOUT_MS);

  afterAll(async () => {
    await server.destroy();
  });

  it("lists a business's own reasons in sort order and never another's", async () => {
    // Arrange
    const second = await reasons().insert(BUSINESS_A, reason('second', 2));
    const first = await reasons().insert(BUSINESS_A, reason('first', 1));
    const foreign = await reasons().insert(BUSINESS_B, reason('first', 1));

    // Act
    const listed = await reasons().list(BUSINESS_A);
    const foreignFound = await reasons().find(BUSINESS_A, foreign);
    const foreignUpdated = await reasons().update(BUSINESS_A, foreign, { archived: true });

    // Assert
    expect(listed.map((row) => row.id)).toEqual([first, second]);
    expect(listed[0]).toMatchObject({ name: 'first', archived: false, askForNote: false, color: 'red' });
    expect(foreignFound).toBeNull();
    expect(foreignUpdated).toBe(false);
    expect(await reasons().find(BUSINESS_B, foreign)).toMatchObject({ archived: false });
  });

  it('refuses a second reason of one name in a business', async () => {
    // Arrange
    await reasons().insert(BUSINESS_A, reason('twice'));

    // Act
    const state = await sqlStateOf(reasons().insert(BUSINESS_A, reason('twice')));

    // Assert
    expect(state).toBe(NAME_TAKEN);
  });

  it('archives a reason through an update', async () => {
    // Arrange
    const id = await reasons().insert(BUSINESS_A, reason('to archive'));

    // Act
    const updated = await reasons().update(BUSINESS_A, id, { archived: true });

    // Assert
    expect(updated).toBe(true);
    expect(await reasons().find(BUSINESS_A, id)).toMatchObject({ archived: true });
  });

  it('refuses a reason, status or settings row that names a store', async () => {
    // Act
    const states = await Promise.all([
      sqlStateOf(
        sql(`INSERT INTO cancel_reason ("id","businessId","storeId","name","color") VALUES (1,7101,1,'x','red')`),
      ),
      sqlStateOf(
        sql(
          `INSERT INTO custom_status ("id","businessId","storeId","kind","name","color") VALUES (1,7101,1,'order','x','red')`,
        ),
      ),
      sqlStateOf(sql(`INSERT INTO order_settings ("id","businessId","storeId") VALUES (1,7101,1)`)),
    ]);

    // Assert
    expect(states).toEqual([CHECK_VIOLATION, CHECK_VIOLATION, CHECK_VIOLATION]);
  });

  it("keeps each business's custom statuses its own, one name per kind", async () => {
    // Arrange
    const own = await statuses().insert(BUSINESS_A, status('Waiting'));
    const label = await statuses().insert(BUSINESS_A, { ...status('Waiting'), kind: 'label' });
    const foreign = await statuses().insert(BUSINESS_B, status('Waiting'));

    // Act
    const listed = await statuses().list(BUSINESS_A);
    const duplicate = await sqlStateOf(statuses().insert(BUSINESS_A, status('Waiting')));
    const foreignUpdated = await statuses().update(BUSINESS_A, foreign, { isActive: false });

    // Assert
    expect(listed.map((row) => row.id)).toEqual([own, label]);
    expect(await statuses().find(BUSINESS_A, foreign)).toBeNull();
    expect(duplicate).toBe(NAME_TAKEN);
    expect(foreignUpdated).toBe(false);
    expect(await statuses().find(BUSINESS_B, foreign)).toMatchObject({ isActive: true, name: 'Waiting' });
  });

  it('answers the defaults until a business saves, then only that business sees its settings', async () => {
    // Arrange
    const before = await settings().get(BUSINESS_A);
    const seededAt = new Date('2026-12-01T10:00:00.000Z');

    // Act
    await settings().save(BUSINESS_A, { requireCancelReason: true });
    await settings().save(BUSINESS_A, { suggestedSeededAt: seededAt });

    // Assert
    expect(before).toEqual(DEFAULT_ORDER_SETTINGS);
    expect(await settings().get(BUSINESS_A)).toEqual({
      requireCancelReason: true,
      useLabelStatuses: false,
      carrierSilenceDays: null,
      suggestedSeededAt: seededAt,
    });
    expect(await settings().get(BUSINESS_B)).toEqual(DEFAULT_ORDER_SETTINGS);
  });
});

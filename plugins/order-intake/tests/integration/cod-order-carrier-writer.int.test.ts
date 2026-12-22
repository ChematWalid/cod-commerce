import { createTwoBusinesses, PLUGIN_TEST_INITIAL_DATA, type TwoBusinesses } from '@cod/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CodOrderCarrierWriter } from '../../index';
import { projectionKit, storesOf } from './cod-order-projection-kit';
import { orderIntakeTestEnvironment } from './order-intake-test-plugins';

const BOOT_TIMEOUT_MS = 120_000;
const DISPATCHED_AT = new Date('2026-12-22T10:00:00.000Z');

describe('CodOrderCarrierWriter (P5.S1, D5119)', () => {
  const { server, adminClient } = orderIntakeTestEnvironment(942, 'test-cod-order-carrier');
  let fixtures: TwoBusinesses;
  let kit: ReturnType<typeof projectionKit>;
  const writer = (): CodOrderCarrierWriter => server.app.get(CodOrderCarrierWriter);

  beforeAll(async () => {
    await server.init({ initialData: PLUGIN_TEST_INITIAL_DATA, customerCount: 0 });
    fixtures = await createTwoBusinesses(adminClient);
    kit = projectionKit(server.app, 942_000);
  }, BOOT_TIMEOUT_MS);

  afterAll(async () => {
    await server.destroy();
  });

  it('sets and clears the carrier and nothing else: not a staff touch', async () => {
    // Arrange
    const { a } = fixtures;
    const { id } = await kit.seedOrder(a, a.stores[0], { status: 'Confirmed' });
    const before = await kit.rowOf(id);
    const scope = await kit.scopeOf(a);

    // Act
    const set = await writer().setCarrier(scope, storesOf(a), id, '88');
    const withCarrier = await kit.rowOf(id);
    const cleared = await writer().setCarrier(scope, storesOf(a), id, null);

    // Assert
    expect([set, cleared]).toEqual([true, true]);
    expect(withCarrier).toEqual({ ...before, carrierAccountId: '88' });
    expect(await kit.rowOf(id)).toEqual(before);
  });

  it("writes nothing on another business's order, on a store out of reach, or with no store", async () => {
    // Arrange
    const { a, b } = fixtures;
    const { id } = await kit.seedOrder(a, a.stores[0]);
    const before = await kit.rowOf(id);

    // Act
    const answers = [
      await writer().setCarrier(await kit.scopeOf(b), storesOf(a, b), id, '88'),
      await writer().setCarrier(await kit.scopeOf(a), [a.stores[1].id], id, '88'),
      await writer().setCarrier(await kit.scopeOf(a), [], id, '88'),
      await writer().setCarrier(await kit.scopeOf(a), storesOf(a), 'x1', '88'),
    ];

    // Assert
    expect(answers).toEqual([false, false, false, false]);
    expect(await kit.rowOf(id)).toEqual(before);
  });

  it('copies the dispatch onto the order without a staff touch, and refuses an order of another business', async () => {
    // Arrange
    const { a, b } = fixtures;
    const { id } = await kit.seedOrder(a, a.stores[0], { status: 'Confirmed' });
    const before = await kit.rowOf(id);
    const copied = {
      carrierAccountId: '88',
      trackingNumber: 'TRK-1',
      trackingStatus: 'to-desk',
      dispatchedAt: DISPATCHED_AT,
    } as const;
    const dispatch = { ...copied, codOrderId: id };

    // Act
    const foreign = writer().markDispatched(await kit.scopeOf(b), dispatch);
    await expect(foreign).rejects.toThrow(id);
    const untouched = await kit.rowOf(id);
    await writer().markDispatched(await kit.scopeOf(a), dispatch);

    // Assert
    expect(untouched).toEqual(before);
    expect(await kit.rowOf(id)).toEqual({ ...before, ...copied });
  });
});

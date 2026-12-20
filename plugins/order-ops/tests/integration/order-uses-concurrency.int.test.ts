import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import { beforeAll, describe, expect, it } from 'vitest';
import { orderActionsSuite } from './order-actions-kit';
import { orderEditKit } from './order-edit-kit';
import { type LimitedStore, orderUsesKit, ROOMY } from './order-uses-kit';

const suite = orderActionsSuite(994, 'test-order-uses-concurrency', {
  plugins: [RbacPlugin],
  partitionedSchemas: [ACTIVITY_LOG_SCHEMA],
});
const kit = orderEditKit(suite);
const { limitedStoreOf, draftFor, submitDraft, placeFor, usesOf, cancel, merge } = orderUsesKit(suite, kit);

/** Enough rounds for a lock cycle to show up as a 40P01 on most runs, few enough for CI. */
const ROUNDS = 4;

/**
 * A merge or a cancel racing a placement on the same offer, code and stock variants (issue 529, D4905): both lock the
 * use counters before the stock, so neither waits on the other in a cycle and Postgres never aborts one (40P01).
 */
describe('offer uses under concurrent moves', () => {
  let a: LimitedStore;
  beforeAll(async () => {
    a = await limitedStoreOf(suite.fixtures.a);
  });

  /** The counts and allocated units every test compares before and after. */
  const factsOf = async () => ({
    uses: await usesOf(a, ROOMY),
    plain: (await kit.stockOf(a.plain)).allocated,
    coded: (await kit.stockOf(a.coded)).allocated,
  });

  it('runs a merge and a placement together without a deadlock and counts both', async () => {
    for (let round = 0; round < ROUNDS; round += 1) {
      // Arrange
      const phone = `05557200${String(round).padStart(2, '0')}`;
      const before = await factsOf();
      const older = await placeFor(a, phone);
      const newer = await placeFor(a, phone);
      const draft = await draftFor(a, `05557300${String(round).padStart(2, '0')}`);
      await kit.http().asOwner(a.business);

      // Act
      const [merged, placed] = await Promise.all([merge(newer.codOrderId), submitDraft(a, draft)]);

      // Assert
      expect(merged.status).toBe(200);
      expect(await kit.rowOf(placed.codOrderId)).toMatchObject({ status: 'Pending' });
      expect(await kit.rowOf(older.codOrderId)).toMatchObject({ status: 'Pending' });
      // The kept order and the new one each hold one use and two units of each variant across them.
      expect(await factsOf()).toEqual({
        uses: { offer: Number(before.uses.offer) + 2, code: Number(before.uses.code) + 2 },
        plain: before.plain + 3,
        coded: before.coded + 3,
      });
    }
  });

  it('runs a cancel and a placement together without a deadlock and counts both', async () => {
    for (let round = 0; round < ROUNDS; round += 1) {
      // Arrange
      const before = await factsOf();
      const placedFirst = await placeFor(a, `05557400${String(round).padStart(2, '0')}`);
      const draft = await draftFor(a, `05557500${String(round).padStart(2, '0')}`);
      await kit.http().asOwner(a.business);

      // Act
      const [cancelled, placed] = await Promise.all([cancel(placedFirst.codOrderId), submitDraft(a, draft)]);

      // Assert
      expect(cancelled.status).toBe(200);
      expect(await kit.rowOf(placed.codOrderId)).toMatchObject({ status: 'Pending' });
      expect(await factsOf()).toEqual({
        uses: { offer: Number(before.uses.offer) + 1, code: Number(before.uses.code) + 1 },
        plain: before.plain + 1,
        coded: before.coded + 1,
      });
    }
  });
});

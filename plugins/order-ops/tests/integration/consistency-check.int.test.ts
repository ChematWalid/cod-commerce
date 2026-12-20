import { ORDER_TRANSITIONS } from '@cod/shared';
import { ConfigService, Logger, type OrderState } from '@vendure/core';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { sql } from '../../../order-intake/tests/integration/order-intake-http-kit';
import { aVariant } from '../../../order-intake/tests/integration/order-mechanics-kit';
import { CONSISTENCY_CHECK_TASK_ID } from '../../domain/constants';
import { ConsistencyCheckReader } from '../../infrastructure/consistency-check.reader';
import { checkConsistency } from '../../infrastructure/consistency-check.task';
import { orderProcessKit, orderProcessSuite, type PlacedOrder } from './order-process-kit';

const suite = orderProcessSuite(958, 'test-order-consistency');
const kit = orderProcessKit(suite);
const store = () => suite.fixtures.a.stores[0];

const SEEDED_ORDERS = 10_000;
const PLACED_ORDERS = 20;
const RANDOM_MOVES = 200;
/** States a placed order moves between without stock or fulfilment side effects. */
const WALK_STATES: readonly OrderState[] = ['Pending', 'Scheduled', 'Confirmed', 'Cancelled'];
/** Ids of seeded `cod_order` rows start here, far above any snowflake a test run makes. */
const SEEDED_ID_BASE = '900000000000000000';

/** A small seeded PRNG (mulberry32), so a failing walk replays exactly. */
function prng(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const columnsOf = async (table: string, skip: readonly string[]): Promise<string[]> =>
  (
    await sql<{ column_name: string }>(
      suite.app,
      'SELECT column_name FROM information_schema.columns WHERE table_name = $1 ORDER BY ordinal_position',
      [table],
    )
  )
    .map((row) => row.column_name)
    .filter((name) => !skip.includes(name))
    .map((name) => `"${name}"`);

/** Clones one placed order into `count` consistent Vendure-order + `cod_order` row pairs, in two statements. */
async function seedConsistentOrders(template: PlacedOrder, count: number): Promise<void> {
  const orderColumnList = await columnsOf('order', ['id']);
  const orderColumns = orderColumnList.join(', ');
  // `order.code` is unique: every clone gets its own suffix.
  const orderValues = orderColumnList
    .map((column) => (column === '"code"' ? `o."code" || '-' || g` : `o.${column}`))
    .join(', ');
  const codColumnList = await columnsOf('cod_order', ['id', 'orderId', 'quoteHash', 'orderNumber', 'status']);
  const codColumns = codColumnList.join(', ');
  const copiedFrom = codColumnList.map((column) => `c.${column}`).join(', ');
  await sql(
    suite.app,
    `WITH made AS (
       INSERT INTO "order" (${orderColumns}) SELECT ${orderValues} FROM "order" o, generate_series(1, $2::int) g WHERE o."id" = $1
       RETURNING "id", "state"
     )
     INSERT INTO cod_order ("id", "orderId", "quoteHash", "orderNumber", "status", ${codColumns})
     SELECT ($3::bigint + row_number() OVER ()), made."id", NULL, NULL, made."state", ${copiedFrom}
       FROM made, cod_order c WHERE c."orderId" = $1`,
    [template.orderId, count, SEEDED_ID_BASE],
  );
}

describe('read model consistency check (ADR 0009 Consequences, P4.S1 Task 12)', () => {
  let placed: PlacedOrder[];

  beforeAll(async () => {
    const variantId = await aVariant(suite.app, store(), 'Drift kaftan', 2_500);
    placed = [];
    for (let i = 0; i < PLACED_ORDERS; i += 1) placed.push(await kit.place(store(), variantId));
    await seedConsistentOrders(placed[0] as PlacedOrder, SEEDED_ORDERS);
  }, 300_000);

  it('is registered as a nightly scheduled task', () => {
    // Act
    const ids = suite.app.get(ConfigService).schedulerOptions.tasks.map((task) => task.id);

    // Assert
    expect(ids).toContain(CONSISTENCY_CHECK_TASK_ID);
  });

  it('finds no drift after 200 random legal transitions through Vendure, then reports a corrupted row', async () => {
    // Arrange
    const random = prng(20261204);
    const known = new Map<string, OrderState>(placed.map((order) => [order.orderId, 'Pending']));
    const reader = suite.app.get(ConsistencyCheckReader);
    let moved = 0;

    // Act: every move goes through OrderService.transitionToState, so the process hooks project the row
    for (let i = 0; i < RANDOM_MOVES; i += 1) {
      const order = placed[Math.floor(random() * placed.length)] as PlacedOrder;
      const from = known.get(order.orderId) as OrderState;
      const options = WALK_STATES.filter((to) =>
        (ORDER_TRANSITIONS[from as 'Pending'] as readonly string[]).includes(to),
      );
      const to = options[Math.floor(random() * options.length)] as OrderState;
      const result = await kit.move(store(), order.orderId, to);
      if ('transitionError' in result) throw new Error(`${from} to ${to} refused: ${result.transitionError}`);
      known.set(order.orderId, to);
      moved += 1;
    }
    const clean = await checkConsistency(reader);

    // Assert
    expect(moved).toBe(RANDOM_MOVES);
    expect(clean.scanned).toBeGreaterThanOrEqual(SEEDED_ORDERS + PLACED_ORDERS);
    expect(clean.drifted).toBe(0);

    // Arrange: one read-model row slips away from its order
    const warn = vi.spyOn(Logger, 'warn').mockImplementation(() => undefined);
    const victim = placed[1] as PlacedOrder;
    const wrong = known.get(victim.orderId) === 'Cancelled' ? 'Pending' : 'Cancelled';
    await sql(suite.app, 'UPDATE cod_order SET status = $2 WHERE "orderId" = $1', [victim.orderId, wrong]);

    // Act
    const corrupted = await checkConsistency(reader);

    // Assert
    expect(corrupted.drifted).toBe(1);
    expect(warn).toHaveBeenCalledTimes(2);
    expect(String(warn.mock.calls[0]?.[0])).toContain(`order ${victim.orderId} `);
    expect(String(warn.mock.calls[1]?.[0])).toContain('1 orders');
    warn.mockRestore();
  }, 600_000);
});

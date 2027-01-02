import { randomUUID } from 'node:crypto';
import { stockMovementRecordedPayloadSchema } from '@cod/shared';
import type { INestApplication } from '@nestjs/common';
import { expect } from 'vitest';
import { CorrectEntryService } from '../../application/correct-entry.service';
import type { StockEntryKey } from '../../domain/ports/stock-entries.port';
import type { dispatchPlacesKit } from './dispatch-places-kit';
import type { orderStockKit } from './order-stock-kit';
import type { stockApiKit } from './stock-api-kit';
import type { stockKit } from './stock-kit';

export interface Bought {
  readonly variantId: string;
  readonly itemId: string;
  readonly entry: StockEntryKey;
}
interface Correction {
  readonly direction: string;
  readonly quantity: number;
  readonly unitCost: number | null;
  readonly locationId: string;
  readonly correctsMovementId: string;
  readonly correctedUnits: number;
}

interface Kits {
  readonly appOf: () => INestApplication;
  readonly kit: ReturnType<typeof orderStockKit>;
  readonly stock: ReturnType<typeof stockApiKit>;
  readonly inTransaction: ReturnType<typeof stockKit>['inTransaction'];
  readonly defaultId: ReturnType<typeof dispatchPlacesKit>['defaultId'];
}

export function correctEntryKit({ appOf, kit, stock, inTransaction, defaultId }: Kits) {
  const { a, b, storeOf, sql } = kit;

  const lastEntryOf = async (variantId: string): Promise<StockEntryKey> => {
    const [entry] = await sql<StockEntryKey>(
      `SELECT id::text AS id, "recordedAt" FROM inventory_movement WHERE "variantId" = $1 AND reason = 'received'
         ORDER BY "recordedAt" DESC, id DESC LIMIT 1`,
      [variantId],
    );
    if (entry === undefined) throw new Error('no stock entry');
    return entry;
  };
  const bought = async (title: string): Promise<Bought> => {
    const variantId = await kit.aProduct(title);
    const { id: itemId } = await stock.counted({ variantId, quantity: 100, price: 400 });
    return { variantId, itemId, entry: await lastEntryOf(variantId) };
  };
  const boughtAt = async (title: string, locationId: string): Promise<Bought> => {
    const variantId = await kit.aProduct(title);
    const { id: itemId } = await stock.counted({ variantId, quantity: 5, price: 400 });
    await done(stock.add(itemId, { quantity: 100, locationId }));
    return { variantId, itemId, entry: await lastEntryOf(variantId) };
  };

  const correct = (
    { entry }: Pick<Bought, 'entry'>,
    units: number,
    { key = randomUUID(), business = a(), store = storeOf(business) } = {},
  ) =>
    inTransaction(business, (scope) =>
      appOf()
        .get(CorrectEntryService)
        .correct({ scope, storeId: store.id, actorId: 1 }, entry, units, {
          ...{ key, target: `correct:${entry.id}`, body: { units } },
        }),
    );
  const done = async (asked: ReturnType<typeof stock.adjust>): Promise<void> => {
    const answer = await asked;
    expect(answer.status, answer.text).toBeLessThan(300);
  };
  const adjust = ({ itemId }: Bought, delta: number, reason: string, at: object = {}) =>
    done(stock.adjust(itemId, { delta, reason, ...at }));
  const sentFour = async ({ variantId }: Bought): Promise<void> => {
    const order = await kit.ordered(variantId, 4);
    await kit.handed(order);
    await kit.consume(order);
  };
  const moved = async ({ variantId }: Bought, fromLocationId: string, toLocationId: string, quantity: number) =>
    done(stock.transfer({ variantId, fromLocationId, toLocationId, quantity }));

  const correctionsOf = ({ variantId }: Bought) =>
    sql<Correction>(
      `SELECT direction, quantity, "unitCost", "locationId"::text AS "locationId",
           "correctsMovementId"::text AS "correctsMovementId", "correctedUnits"
         FROM inventory_movement WHERE "variantId" = $1 AND reason = 'entry_corrected' ORDER BY "recordedAt", id`,
      [variantId],
    );
  const toldOf = async ({ variantId }: Bought) =>
    (
      await sql<{ payload: Record<string, unknown> }>(
        `SELECT payload FROM outbox_event WHERE topic = 'stock.movement_recorded' AND "aggregateId" = $1
           AND payload->>'reason' = 'entry_corrected' ORDER BY "createdAt", id`,
        [variantId],
      )
    ).map(({ payload }) => stockMovementRecordedPayloadSchema.parse(payload));
  const onShelf = async ({ variantId }: Bought) => (await kit.levelOf(variantId)).onHand;

  const expectLastCorrection = async (
    goods: Bought,
    [direction, quantity, units]: readonly [string, number, number],
    at?: string,
  ): Promise<void> => {
    const locationId = at ?? (await defaultId());
    expect((await correctionsOf(goods)).at(-1)).toEqual({
      ...{ direction, quantity, unitCost: 400, locationId },
      ...{ correctsMovementId: goods.entry.id, correctedUnits: units },
    });
    const { id: movementId, recordedAt } = goods.entry;
    expect((await toldOf(goods)).at(-1)).toMatchObject({
      ...{ direction, quantity, unitCost: 400, locationId, isAlreadyPaid: false },
      corrects: { movementId, recordedAt: recordedAt.toISOString(), units, isAlreadyPaid: false },
    });
  };
  const expectRefusedWithoutAWrite = async (asked: () => Promise<unknown>, refusal: new () => Error): Promise<void> => {
    const before = [await stock.writtenIn(a()), await stock.writtenIn(b())];
    await expect(asked()).rejects.toBeInstanceOf(refusal);
    expect([await stock.writtenIn(a()), await stock.writtenIn(b())]).toEqual(before);
  };

  return {
    ...{ bought, boughtAt, correct, done, adjust, sentFour, moved },
    ...{ correctionsOf, onShelf, expectLastCorrection, expectRefusedWithoutAWrite },
  };
}

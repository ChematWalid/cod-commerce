import type { TenantScope } from '@cod/shared';
import { type GoodsMove, type GoodsOut, leftFrom } from '../domain/goods-out';
import { negated, netPerPlace, rowsOf, type UnitsAtPlace } from '../domain/locations/placed-units';
import { atMost, firstOf, type MovementAt, movementsAt } from '../domain/locations/shelf-parts';
import { type Loss, type LossPlaces, movementsOfLoss, NOTHING_LOST } from '../domain/lost-goods';
import type { Movement } from '../domain/movement-types';
import type { ItemRef, MovementDraft } from '../domain/ports/movement-recorder.port';
import type { LostPlaces, StockedOrder } from '../domain/ports/order-stock.port';
import type { ShelfPlacer } from './locations/shelf-placer.service';

export interface LossJournalPorts {
  readonly placer: Pick<ShelfPlacer, 'give' | 'take'>;
  readonly lost: Pick<LostPlaces, 'replace'>;
  readonly movements: { record(scope: TenantScope, draft: MovementDraft): Promise<void> };
}

export interface FollowedLoss {
  readonly item: ItemRef;
  readonly before: GoodsOut | undefined;
  readonly after: GoodsOut;
  readonly loss: Loss;
  readonly moves: readonly GoodsMove[];
}

interface ShelfLoss extends Pick<FollowedLoss, 'item'> {
  readonly movement: Movement;
  readonly places: LossPlaces;
}

export class LossJournal {
  constructor(private readonly ports: LossJournalPorts) {}

  async tell(scope: TenantScope, order: StockedOrder, followed: FollowedLoss): Promise<void> {
    const { item, before, after, loss, moves } = followed;
    const { unitCost, parcelId } = after;
    const endId = after.lostEndId ?? before?.lostEndId ?? null;
    for (const lost of movementsOfLoss(before ?? NOTHING_LOST, loss)) {
      const placed =
        lost.bucket === 'shelf'
          ? await this.offTheShelf(scope, order, { movement: lost, item, places: loss.places })
          : movementsAt(lost, firstOf(lost.quantity, leftFrom(moves)));
      for (const { movement, at } of placed) {
        const links = { codOrderId: order.codOrderId, parcelId, endId, ...at };
        await this.ports.movements.record(scope, { ...movement, item, unitCost, links, actorId: null });
      }
    }
  }

  private async offTheShelf(
    scope: TenantScope,
    order: StockedOrder,
    { movement, item: { variantId }, places }: ShelfLoss,
  ): Promise<readonly MovementAt[]> {
    const { quantity, direction } = movement;
    if (quantity === 0) return movementsAt(movement, []);
    const store = { scope, storeId: order.storeId };
    const { putBackAt, takenFrom, shelfCounts } = places;
    const keep = (rows: readonly UnitsAtPlace[]): Promise<void> => {
      const kept = rowsOf(netPerPlace(rows)).map((row) => ({ ...row, shelfCounts }));
      return this.ports.lost.replace(scope, order, variantId, kept);
    };
    if (direction === 'out') {
      const parts = await this.ports.placer.take(store, { variantId, units: quantity, from: putBackAt });
      await keep([...takenFrom, ...parts]);
      return movementsAt(movement, parts);
    }
    await keep([...takenFrom, ...negated(atMost(quantity, takenFrom))]);
    return movementsAt(movement, await this.ports.placer.give(store, atMost(quantity, takenFrom)));
  }
}

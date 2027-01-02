import { compareLockIds, type TenantScope } from '@cod/shared';
import {
  movementsBetween,
  type OrderStanding,
  type PackagingStage,
  stageOf,
} from '../../domain/packaging/packaging-stage';
import type { GoodsBook, StockedOrder } from '../../domain/ports/order-stock.port';
import type { Packagings, PackagingUse, PackagingUses } from '../../domain/ports/packaging.port';
import type { GoodsBackBook } from '../../domain/ports/return-stock.port';
import type { PackagingRecorder } from './packaging-recorder.service';

export interface PackagingFollowerPorts {
  readonly uses: Pick<PackagingUses, 'ofOrder' | 'journalled'>;
  readonly goods: Pick<GoodsBook, 'movesOf'>;
  readonly back: Pick<GoodsBackBook, 'ofOrder'>;
  readonly packagings: Pick<Packagings, 'lock'>;
  readonly recorder: Pick<PackagingRecorder, 'record'>;
}

const idsOf = (uses: readonly PackagingUse[]): string[] => [...new Set(uses.map(({ packagingId }) => packagingId))];

export class PackagingFollower {
  constructor(private readonly ports: PackagingFollowerPorts) {}

  async lockAll(scope: TenantScope, orders: readonly StockedOrder[]): Promise<void> {
    const ofStores = new Map<string, readonly PackagingUse[]>();
    for (const order of orders) {
      const uses = await this.ports.uses.ofOrder(scope, order);
      ofStores.set(order.storeId, [...(ofStores.get(order.storeId) ?? []), ...uses]);
    }
    for (const storeId of [...ofStores.keys()].sort(compareLockIds)) {
      await this.ports.packagings.lock({ scope, storeId }, idsOf(ofStores.get(storeId) ?? []));
    }
  }

  async follow(scope: TenantScope, order: StockedOrder, standing: OrderStanding): Promise<void> {
    const { uses, goods, back, packagings } = this.ports;
    const ofOrder = await uses.ofOrder(scope, order);
    if (ofOrder.length === 0) return;
    const stage = stageOf(standing, await goods.movesOf(scope, order), await back.ofOrder(scope, order));
    const stageNow = ({ isWanted }: PackagingUse): PackagingStage => (isWanted ? stage : 'unsent');
    const moved = ofOrder.filter((use) => use.journalledStage !== stageNow(use));
    if (moved.length === 0) return;
    const locked = await packagings.lock({ scope, storeId: order.storeId }, idsOf(ofOrder));
    for (const packaging of locked) {
      const use = moved.find(({ packagingId }) => packagingId === packaging.id);
      if (use === undefined) continue;
      let current = packaging;
      for (const movement of movementsBetween(use.journalledStage, stageNow(use))) {
        current = await this.ports.recorder.record({ scope, storeId: order.storeId }, current, {
          ...movement,
          ...{ unitCost: use.unitCost, links: { codOrderId: order.codOrderId }, actorId: null },
        });
      }
      await uses.journalled(scope, order, packaging.id, stageNow(use));
    }
  }
}

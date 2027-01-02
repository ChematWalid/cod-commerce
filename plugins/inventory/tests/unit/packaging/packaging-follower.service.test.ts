import type { GoodsPlace } from '@cod/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { PackagingChooser } from '../../../application/packaging/packaging-chooser.service';
import { PackagingFollower } from '../../../application/packaging/packaging-follower.service';
import type { PackagingStage } from '../../../domain/packaging/packaging-stage';
import type { GoodsMove } from '../../../domain/goods-out';
import type { PackagingUse } from '../../../domain/ports/packaging.port';
import type { GoodsBack } from '../../../domain/ports/return-stock.port';
import { left } from '../../fakes/order-world';
import { PackagingWorld } from '../../fakes/packaging-world';
import { back } from '../../fakes/return-world';
import { CALLER } from '../../fakes/stock-world';

const ORDER = { codOrderId: '900', storeId: '5' };

class FollowedWorld extends PackagingWorld {
  moves: GoodsMove[] = [left()];
  returned: GoodsBack[] = [];
  place: GoodsPlace = 'away';
  hasReachedBuyer = false;
  readonly uses = new Map<string, PackagingUse>();
  private readonly follower = new PackagingFollower({
    uses: {
      ofOrder: () => Promise.resolve([...this.uses.values()]),
      journalled: (_scope, _order, packagingId, journalledStage) => {
        this.uses.set(packagingId, { ...this.useOf(packagingId), journalledStage });
        return Promise.resolve();
      },
    },
    goods: { movesOf: () => Promise.resolve(this.moves) },
    back: { ofOrder: () => Promise.resolve(this.returned) },
    packagings: this.packagings,
    recorder: this.recorder,
  });

  async used(change: Partial<PackagingUse> = {}): Promise<string> {
    const packagingId = await this.added();
    this.uses.set(packagingId, {
      ...{ packagingId, isWanted: true, unitCost: 45, journalledStage: 'unsent' },
      ...change,
    });
    this.journal.length = 0;
    this.calls.length = 0;
    return packagingId;
  }
  stageNow = (packagingId: string): PackagingStage => this.useOf(packagingId).journalledStage;
  noLongerWanted = (packagingId: string): void => {
    this.uses.set(packagingId, { ...this.useOf(packagingId), isWanted: false });
  };
  follow = (): Promise<void> => {
    const { place, hasReachedBuyer } = this;
    return this.follower.follow(CALLER.scope, ORDER, { place, hasReachedBuyer });
  };
  lockAll = (): Promise<void> => this.follower.lockAll(CALLER.scope, [ORDER, ORDER]);

  private useOf(packagingId: string): PackagingUse {
    const use = this.uses.get(packagingId);
    if (use === undefined) throw new Error(`packaging ${packagingId} is not used`);
    return use;
  }
}

let world: FollowedWorld;
beforeEach(() => {
  world = new FollowedWorld();
});

describe('the packaging of an order', () => {
  it('leaves once at the price it was sold at, however often it is heard', async () => {
    const box = await world.used();

    await world.follow();
    await world.follow();

    expect(world.told()).toEqual([['order_dispatched', 'shelf', 'out', 1]]);
    expect(world.journal[0]).toMatchObject({ unitCost: 45, actorId: null, links: { codOrderId: '900' } });
    expect(world.countsOf(box)).toEqual([9, 0]);
  });

  it('takes no lock when nothing changed', async () => {
    await world.used({ journalledStage: 'away' });

    await world.follow();

    expect(world.calls).toEqual([]);
  });

  it('locks every packaging of the order at once, those that stay included', async () => {
    const [still, gone] = [await world.used({ journalledStage: 'away' }), await world.used()];

    await world.follow();

    expect(world.calls).toEqual([`lock ${still},${gone}`]);
    expect([world.countsOf(still), world.countsOf(gone)]).toEqual([
      [10, 0],
      [9, 0],
    ]);
  });

  it('locks the packaging of several orders once each', async () => {
    const box = await world.used();

    await world.lockAll();

    expect(world.calls).toEqual([`lock ${box}`]);
  });

  it('gives an old packaging back when a second parcel uses another', async () => {
    const old = await world.used({ journalledStage: 'away' });
    world.noLongerWanted(old);
    const other = await world.used();

    await world.follow();

    expect([world.countsOf(old), world.countsOf(other)]).toEqual([
      [11, 0],
      [9, 0],
    ]);
    expect([world.stageNow(old), world.stageNow(other)]).toEqual(['unsent', 'away']);
  });

  it('ends as the order stands, through a delivery, a correction and a damaged return', async () => {
    const box = await world.used();
    await world.follow();
    world.place = 'delivered';
    world.hasReachedBuyer = true;
    await world.follow();
    const delivered = world.countsOf(box);
    world.place = 'back';
    world.hasReachedBuyer = false;
    await world.follow();
    world.returned = [back('80')];
    await world.follow();
    const damaged = world.countsOf(box);
    world.returned = [];
    world.place = 'away';
    await world.follow();

    expect([delivered, damaged, world.countsOf(box)]).toEqual([
      [9, 0],
      [9, 1],
      [9, 0],
    ]);
  });

  it('never fails when staff already took the damaged box of a lost parcel away', async () => {
    const box = await world.used();
    world.place = 'lost';
    await world.follow();
    await world.adjust(box, { delta: 1, reason: 'damaged' });
    world.place = 'away';

    await world.follow();

    expect(world.countsOf(box)).toEqual([10, -1]);
  });

  it('leaves also when none is left, and tells once that it is low', async () => {
    const box = await world.used();
    world.rows.set(box, { ...world.of(box), availableQty: 0, lowQuantity: -1 });

    await world.follow();

    expect(world.countsOf(box)).toEqual([-1, 0]);
    expect(world.toldLow).toEqual([box]);
  });
});

describe('choosing the packaging of a sale', () => {
  const chosen = async (codOrderId: string | null) => {
    const wanted: unknown[] = [];
    const chooser = new PackagingChooser({
      uses: {
        orderSentBy: () => Promise.resolve(codOrderId),
        want: (_store, id, packagings) => Promise.resolve(void wanted.push([id, packagings])),
      },
      links: { forGoodsOf: () => Promise.resolve([{ packagingId: '11', unitPrice: null }]) },
    });
    await chooser.choose(CALLER, '31');
    return wanted;
  };

  it('keeps what is linked to the goods at that time, an unknown price as unknown', async () => {
    expect(await chosen('900')).toEqual([['900', [{ packagingId: '11', unitPrice: null }]]]);
  });

  it('changes nothing for a cancelled fulfilment', async () => {
    expect(await chosen(null)).toEqual([]);
  });
});

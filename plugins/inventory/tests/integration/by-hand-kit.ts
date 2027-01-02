import type { ParcelDoubtView } from '@cod/shared';
import { expect } from 'vitest';
import type { dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import type { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { type FoundCountKit, foundCountKit, type LostParcel } from './found-count-kit';
import type { orderStockSuite } from './order-stock-kit';
import { packStockKit } from './pack-stock-kit';

export const GONE = { answer: 'handledByHand', areGoodsBack: false } as const;
export const BACK = { answer: 'handledByHand', areGoodsBack: true } as const;
export const LOCK_ORDER_SQL = 'SELECT 1 FROM "order" WHERE id = $1 FOR UPDATE';

export type Counted = ParcelDoubtView['countedSince'];

export const said = (counted: Counted, ...wasBack: readonly boolean[]) => ({
  ...BACK,
  wereBackAtCount: wasBack.map((was, index) => ({
    variantId: counted[index]?.variantId,
    countedAt: counted[index]?.countedAt,
    wasBack: was,
  })),
});

type Product = Pick<LostParcel, 'variantId' | 'itemId'>;
type Answering = FoundCountKit['doubts']['settle'];

interface FoundParcel extends Pick<LostParcel, 'order' | 'parcelId'> {
  readonly accountId: string;
  readonly numberAtCarrier: string;
  readonly kept: readonly Product[];
  readonly gone: Product;
  readonly answer: (said: object) => ReturnType<Answering>;
  readonly expectShelves: (units: readonly number[]) => Promise<void>;
}

interface ByHandKit {
  readonly counting: FoundCountKit;
  readonly deleted: (variantId: string) => Promise<unknown>;
  readonly countedSince: (parcel: Pick<LostParcel, 'order'>) => Promise<Counted>;
  readonly foundWithADeletedProduct: (
    title: string,
    ...counts: readonly (number | undefined)[]
  ) => Promise<FoundParcel>;
}

export function byHandKit(
  suite: ReturnType<typeof orderStockSuite>,
  dispatching: ReturnType<typeof dispatchKit>,
  orders: ReturnType<typeof orderEditKit>,
): ByHandKit {
  const counting = foundCountKit(suite, dispatching, orders);
  const { kit, doubts, found, stock, unconfirmed, count, onShelf } = counting;
  const packs = packStockKit(suite, orders, kit);

  const deleted = (variantId: string) =>
    kit.sql('UPDATE product_variant SET "deletedAt" = now() WHERE id = $1', [variantId]);

  const countedSince = async ({ order }: Pick<LostParcel, 'order'>): Promise<Counted> =>
    ((await found.doubtsOf(order)) as unknown as readonly ParcelDoubtView[])[0]?.countedSince ?? [];

  async function tenOf(title: string): Promise<Product> {
    const variantId = await kit.aProduct(title);
    const { id: itemId } = await stock.counted({ variantId, quantity: 10, price: 900 });
    return { variantId, itemId };
  }

  async function foundWithADeletedProduct(
    title: string,
    ...counts: readonly (number | undefined)[]
  ): Promise<FoundParcel> {
    const kept: Product[] = [];
    for (const index of (counts.length === 0 ? [undefined] : counts).keys()) {
      kept.push(await tenOf(`${title}, kept ${String(index)}`));
    }
    const gone = await tenOf(`${title}, deleted`);
    const sent = await packs.ordered([
      ...kept.map(({ variantId }) => ({ variantId, quantity: 2 })),
      { variantId: gone.variantId, quantity: 1 },
    ]);
    const { order, parcelId, accountId, numberAtCarrier } = await unconfirmed(true, sent);
    await doubts.settle(order, { parcelId, answer: 'neverSent' });
    await kit.cancelOrder(order);
    for (const [index, counted] of counts.entries()) {
      if (counted !== undefined) await count(kept[index]?.itemId ?? '', counted - 10);
    }
    await deleted(gone.variantId);
    await doubts.takeOver();
    const variantIds = [...kept, gone].map(({ variantId }) => variantId);
    const expectShelves = async (units: readonly number[]): Promise<void> => {
      const shelves = [];
      for (const variantId of variantIds) shelves.push(await onShelf(variantId));
      expect(shelves).toEqual(units);
      for (const variantId of variantIds) await kit.expectBooksToAgree(variantId);
    };
    expect(await found.doubtsOf(order)).toMatchObject([{ blockedBy: 'productDeleted', answers: ['handledByHand'] }]);
    const answer = (said: object) => doubts.settle(order, { parcelId, ...said });
    return { order, parcelId, accountId, numberAtCarrier, kept, gone, answer, expectShelves };
  }

  return { counting, deleted, countedSince, foundWithADeletedProduct };
}

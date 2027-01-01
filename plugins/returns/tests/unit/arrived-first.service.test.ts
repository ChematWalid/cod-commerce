import { type ArrivedFirst, RETURN_ERROR_CODES as C } from '@cod/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { ArrivedFirstService } from '../../application/arrived-first.service';
import type { ArrivedChoice, ReturnRecord } from '../../domain/ports/returns-store.port';
import { anOrder, aReturn, ITEM, NOW, TX } from './corrected-returns-world';

const CTX = {};

function choosingWorld() {
  const state = {
    record: aReturn('after-delivery', 'processed', { items: [{ ...ITEM, refusedQuantity: 1 }] }),
    line: { productId: '3', variantId: '7', restockQty: 1, damagedQty: 0, missingQty: 1, isPaidFirst: false },
    found: new Map<string, number>(),
    whileWaiting: (): void => undefined,
  };
  const order = anOrder('5', { status: 'Delivered', deliveredAt: NOW, acceptanceId: '71' });
  const told: unknown[] = [];
  const ended: unknown[] = [];
  const service = new ArrivedFirstService<object>({
    orders: {
      run: (_ctx, _permission, work) => work({ scope: TX, storeIds: ['2'] }),
      find: () => {
        state.whileWaiting();
        return Promise.resolve(order);
      },
      actorOf: () => Promise.resolve(11),
    },
    returns: {
      find: (_tx, id) => Promise.resolve(id === state.record.id ? state.record : null),
      linesOf: () => Promise.resolve([state.line]),
      choose: (_tx, { isPaidFirst }: ArrivedChoice) => {
        state.line = { ...state.line, isPaidFirst };
        return Promise.resolve();
      },
    },
    stock: { foundOf: () => Promise.resolve(state.found) },
    journal: {
      chosen: (_tx, { id }, choice) => Promise.resolve(void told.push({ id, ...choice })),
    },
    events: {
      accepted: (_tx, { changeId, standing: { acceptanceId } }) =>
        Promise.resolve(void told.push({ changeId, acceptanceId })),
    },
    signals: { arrivedFirstEnded: (_ctx, _id, first, { outcome }) => void ended.push([first, outcome]) },
    nextId: () => '90',
    now: () => NOW,
  });
  const choose = (first: ArrivedFirst, returnId = '1', variantId = '7') =>
    service.choose(CTX, returnId, { variantId, first });
  return { state, told, ended, choose };
}

describe('saying which unit arrived (issue 838)', () => {
  let world: ReturnType<typeof choosingWorld>;
  beforeEach(() => {
    world = choosingWorld();
  });
  const nothingToChoose = { code: C.NOTHING_TO_CHOOSE };

  it('writes the choice, who made it, and that the refund must be worked out again', async () => {
    const answer = await world.choose('paid');

    expect(answer).toEqual({ id: '1', variantId: '7', first: 'paid' });
    expect(world.state.line.isPaidFirst).toBe(true);
    expect(world.told).toEqual([
      { id: '1', variantId: '7', first: 'paid', actorId: 11 },
      { changeId: '90', acceptanceId: '71' },
    ]);
  });

  it('counts a missing unit that was found later as arrived', async () => {
    world.state.line = { ...world.state.line, restockQty: 0, missingQty: 2 };
    await expect(world.choose('paid')).rejects.toMatchObject(nothingToChoose);

    world.state.found = new Map([['7', 1]]);
    await world.choose('paid');
    expect(world.state.line.isPaidFirst).toBe(true);

    world.state.found = new Map([['7', 2]]);
    await expect(world.choose('refused')).rejects.toMatchObject(nothingToChoose);
  });

  it('writes nothing for the choice that stands, and takes one back', async () => {
    await world.choose('refused');
    expect(world.told).toEqual([]);

    await world.choose('paid');
    await world.choose('paid');
    await world.choose('refused');

    expect(world.told).toHaveLength(4);
    expect(world.state.line.isPaidFirst).toBe(false);
    expect(world.ended).toEqual([
      ['refused', 'unchanged'],
      ['paid', 'ok'],
      ['paid', 'unchanged'],
      ['refused', 'ok'],
    ]);
  });

  it.each<[string, () => void]>([
    ['every unit arrived', () => (world.state.line = { ...world.state.line, restockQty: 2, missingQty: 0 })],
    ['the return is still open', () => (world.state.record = { ...world.state.record, state: 'open' })],
    ['the return was undone', () => (world.state.record = { ...world.state.record, state: 'reversed' })],
  ])('is refused when %s', async (_case, change) => {
    change();

    await expect(world.choose('paid')).rejects.toMatchObject(nothingToChoose);
    expect(world.told).toEqual([]);
    expect(world.ended).toEqual([['paid', 'refused']]);
  });

  it('reads the return again once the order is its own, so a change made meanwhile counts', async () => {
    const undone: ReturnRecord = { ...world.state.record, items: [ITEM] };
    world.state.whileWaiting = () => {
      world.state.record = undone;
    };

    await expect(world.choose('paid')).rejects.toMatchObject(nothingToChoose);
    expect(world.told).toEqual([]);
  });

  it('does not know a product the return never expected, nor a return that is not there', async () => {
    await expect(world.choose('paid', '1', '8')).rejects.toMatchObject(nothingToChoose);
    await expect(world.choose('paid', '2')).rejects.toMatchObject({ code: C.NOT_FOUND });
  });
});

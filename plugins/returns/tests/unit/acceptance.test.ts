import type { ReturnKind, ReturnState } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { type AcceptancePlan, acceptancePlanOf } from '../../domain/acceptance';
import type { ReturnRecord } from '../../domain/ports/returns-store.port';
import { unitsLeftOf } from '../../domain/units';
import { aReturn } from './corrected-returns-world';

const unitOf = (id: string, quantity: number, componentId: string | null = null) => ({
  ...{ id, itemId: componentId === null ? id : '900', componentId, productId: '3', variantId: '7', quantity },
});
type Held = readonly [unitId: string, quantity: number, refusedQuantity?: number];
const returnOf = (id: string, kind: ReturnKind, state: ReturnState, ...held: Held[]): ReturnRecord =>
  aReturn(kind, state, {
    id,
    items: held.map(([itemId, quantity, refusedQuantity = 0]) => ({
      ...{ itemId, componentId: null, productId: '3', variantId: '7', quantity, refusedQuantity },
    })),
  });

const THREE = [unitOf('1', 3)];
const DELIVERED = '10';
const planOf = (kept: number, ...returns: ReturnRecord[]) =>
  acceptancePlanOf(THREE, new Map([['1', kept]]), returns, DELIVERED);
const summaryOf = ({ contradicted, marks, comingBack }: AcceptancePlan) => ({
  contradicted,
  marks: marks.map(({ returnId, refusedQuantity }) => [returnId, refusedQuantity]),
  comingBack: comingBack.reduce((sum, { quantity }) => sum + quantity, 0),
});

describe('which units the buyer refused (D6610)', () => {
  it.each<[string, number, ReturnRecord[], ReturnType<typeof summaryOf>]>([
    ['nothing came back yet', 2, [], { contradicted: [], marks: [], comingBack: 1 }],
    [
      'one was handed back before the cash was typed',
      2,
      [returnOf('11', 'after-delivery', 'processed', ['1', 1])],
      { contradicted: [], marks: [['11', 1]], comingBack: 0 },
    ],
    [
      'two were handed back at once, one of them refused',
      2,
      [returnOf('11', 'after-delivery', 'processed', ['1', 2])],
      { contradicted: [], marks: [['11', 1]], comingBack: 0 },
    ],
    [
      'two were handed back one by one',
      1,
      [
        returnOf('11', 'after-delivery', 'processed', ['1', 1]),
        returnOf('12', 'after-delivery', 'processed', ['1', 1]),
      ],
      {
        contradicted: [],
        marks: [
          ['11', 1],
          ['12', 1],
        ],
        comingBack: 0,
      },
    ],
    [
      'one refused unit is back and one more was refused',
      1,
      [returnOf('11', 'refused', 'processed', ['1', 1])],
      { contradicted: [], marks: [], comingBack: 1 },
    ],
    [
      'a refused unit is back, but everything was kept',
      3,
      [returnOf('11', 'refused', 'processed', ['1', 1])],
      { contradicted: ['11'], marks: [], comingBack: 0 },
    ],
    [
      'the newer of two refused returns is one too many',
      2,
      [returnOf('11', 'refused', 'processed', ['1', 1]), returnOf('12', 'refused', 'processed', ['1', 1])],
      { contradicted: ['12'], marks: [], comingBack: 0 },
    ],
    [
      'a kept unit came back after the refused one',
      2,
      [returnOf('11', 'refused', 'processed', ['1', 1]), returnOf('12', 'after-delivery', 'processed', ['1', 1])],
      { contradicted: [], marks: [['12', 0]], comingBack: 0 },
    ],
    [
      'the refused unit still travels and a kept one was handed back',
      2,
      [returnOf('11', 'refused', 'open', ['1', 1]), returnOf('12', 'after-delivery', 'processed', ['1', 1])],
      { contradicted: [], marks: [['12', 0]], comingBack: 1 },
    ],
    [
      'the refused unit still travels, both kept ones were handed back, and one of them was refused too',
      1,
      [returnOf('11', 'refused', 'open', ['1', 1]), returnOf('12', 'after-delivery', 'processed', ['1', 2])],
      { contradicted: [], marks: [['12', 1]], comingBack: 1 },
    ],
    [
      'everything was kept for a while in between',
      2,
      [returnOf('11', 'refused', 'void', ['1', 1]), returnOf('12', 'after-delivery', 'processed', ['1', 1])],
      { contradicted: [], marks: [['12', 0]], comingBack: 1 },
    ],
    [
      'an earlier delivery of the order was partly refused',
      2,
      [returnOf('9', 'refused', 'void', ['1', 1]), returnOf('12', 'after-delivery', 'processed', ['1', 1])],
      { contradicted: [], marks: [['12', 1]], comingBack: 0 },
    ],
    [
      'a return was undone or cancelled',
      2,
      [returnOf('11', 'after-delivery', 'reversed', ['1', 2]), returnOf('12', 'after-delivery', 'void', ['1', 2])],
      { contradicted: [], marks: [], comingBack: 1 },
    ],
  ])('when %s', (_case, kept, returns, expected) => {
    expect(summaryOf(planOf(kept, ...returns))).toEqual(expected);
  });

  it('never mixes the same product sold alone and inside a pack', () => {
    const units = [unitOf('1', 1), unitOf('501', 1, '501')];
    const kept = new Map([
      ['1', 1],
      ['501', 0],
    ]);

    expect(acceptancePlanOf(units, kept, [], null).comingBack).toEqual([
      { itemId: '900', componentId: '501', productId: '3', variantId: '7', quantity: 1 },
    ]);
  });

  it('counts a unit nobody spoke of as kept', () => {
    expect(acceptancePlanOf([unitOf('1', 1), unitOf('2', 2)], new Map([['1', 0]]), [], null).comingBack).toMatchObject([
      { itemId: '1', quantity: 1 },
    ]);
  });
});

const pseudoRandom = (seed: number) => {
  let state = seed + 1;
  return (below: number): number => {
    state = (state * 48_271) % 2_147_483_647;
    return state % below;
  };
};

class History {
  readonly returns: ReturnRecord[] = [];
  refused = 0;
  private clock = 10;

  constructor(
    readonly ordered: number,
    private readonly random: (below: number) => number,
  ) {}

  step(): void {
    const [handBack, process, accept, undo] = [0, 1, 2, 3];
    const move = this.random(4);
    this.clock += 1;
    if (move === handBack) this.handBack();
    if (move === process) this.process();
    if (move === accept) this.accept(this.random(this.ordered + 1));
    if (move === undo) this.changeAndUndo(this.random(this.ordered + 1));
  }

  left(): number {
    return unitsLeftOf([unitOf('1', this.ordered)], this.returns).get('1') ?? 0;
  }

  heldAsRefused(): number {
    return this.returns
      .filter(({ state }) => state === 'open' || state === 'processed')
      .flatMap(({ kind, items }) => items.map((item) => (kind === 'refused' ? item.quantity : item.refusedQuantity)))
      .reduce((sum, quantity) => sum + quantity, 0);
  }

  private handBack(): void {
    const left = this.left();
    if (left === 0) return;
    const quantity = 1 + this.random(left);
    this.returns.push(returnOf(String(this.clock), 'after-delivery', 'processed', ['1', quantity]));
  }

  private process(): void {
    this.replace(({ state }) => state === 'open', { state: 'processed' });
  }

  private changeAndUndo(refused: number): void {
    const before = { refused: this.refused, seen: this.seen() };
    if (this.accept(refused) && this.accept(before.refused)) expect(this.seen()).toEqual(before.seen);
  }

  private accept(refused: number): boolean {
    const units = [unitOf('1', this.ordered)];
    const kept = new Map([['1', this.ordered - refused]]);
    const plan = acceptancePlanOf(units, kept, this.returns, DELIVERED);
    if (plan.contradicted.length > 0) return false;
    this.write(plan);
    this.refused = refused;
    expect(acceptancePlanOf(units, kept, this.returns, DELIVERED)).toEqual(plan);
    return true;
  }

  private write({ marks, comingBack }: AcceptancePlan): void {
    for (const { returnId, refusedQuantity } of marks) {
      const items = this.returns.find(({ id }) => id === returnId)?.items.map((item) => ({ ...item, refusedQuantity }));
      this.replace(({ id }) => id === returnId, { items: items ?? [] });
    }
    const isOpen = ({ kind, state }: ReturnRecord): boolean => kind === 'refused' && state === 'open';
    const [back] = comingBack;
    if (back === undefined) this.replace(isOpen, { state: 'void' });
    else if (this.returns.some(isOpen)) this.replace(isOpen, { items: [{ ...back, refusedQuantity: 0 }] });
    else this.returns.push(returnOf(String(this.clock), 'refused', 'open', ['1', back.quantity]));
  }

  private replace(which: (record: ReturnRecord) => boolean, patch: Partial<ReturnRecord>): void {
    this.returns.forEach((record, at) => {
      if (which(record)) this.returns[at] = { ...record, ...patch };
    });
  }

  private seen() {
    const marks = this.returns.flatMap(({ kind, items }) => (kind === 'refused' ? [] : items));
    return { marks: marks.map(({ refusedQuantity }) => refusedQuantity), left: this.left() };
  }
}

it('holds every refused unit in one return, whatever staff type, process and take back', () => {
  for (let seed = 0; seed < 3_000; seed += 1) {
    const random = pseudoRandom(seed);
    const history = new History(1 + random(5), random);
    for (let step = 0; step < 12; step += 1) {
      history.step();
      expect(history.heldAsRefused()).toBe(history.refused);
      expect(history.left()).toBeGreaterThanOrEqual(0);
    }
  }
});

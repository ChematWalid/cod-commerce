import { expect } from 'vitest';
import type { CompensationStanding } from '../../domain/dues/compensation';

export interface CompensationWorld {
  heardLost(end: string): Promise<unknown>;
  heardNotLost(end: string): Promise<unknown>;
  standings(): Promise<readonly CompensationStanding[]>;
}

type Step = (world: CompensationWorld) => unknown;
export type CompensationCase = readonly [name: string, steps: readonly Step[]];

const lost =
  (end: string): Step =>
  (world) =>
    world.heardLost(end);
const notLost =
  (end: string): Step =>
  (world) =>
    world.heardNotLost(end);
const stands =
  (...expected: readonly Partial<CompensationStanding>[]): Step =>
  async (world) => {
    const standings = await world.standings();
    expect(standings).toHaveLength(expected.length);
    expect(standings).toMatchObject(expected);
  };

const EXPECTED = { state: 'owed', isReversed: false, amount: null, left: null } as const;
const CLOSED = { state: 'settled', isReversed: true, left: 0 } as const;

export const ARRIVAL_CASES: readonly CompensationCase[] = [
  ['lost: one compensation with no amount, told twice', [lost('l1'), lost('l1'), stands(EXPECTED)]],
  [
    'lost, then not lost with nothing received: closed, each told twice',
    [lost('l1'), notLost('l1'), notLost('l1'), stands(CLOSED), lost('l1'), stands(CLOSED)],
  ],
  [
    'the correction comes before the loss: one closed compensation',
    [notLost('l1'), stands(CLOSED), lost('l1'), notLost('l1'), stands(CLOSED)],
  ],
  [
    'lost, not lost, lost again: two, the second open',
    [lost('l1'), notLost('l1'), lost('l2'), stands(CLOSED, EXPECTED)],
  ],
  [
    'lost again before the first loss is heard to be wrong: the second stays open',
    [lost('l1'), lost('l2'), notLost('l1'), stands(CLOSED, EXPECTED)],
  ],
];

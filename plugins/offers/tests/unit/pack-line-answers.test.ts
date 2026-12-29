import type { LineProblem, SentCartLine } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { packLineAnswersOf } from '../../application/pack-line-answers';
import type { PackPosition } from '../../domain/ports/pack-options.port';

const PACK = '90';
const contents = [{ variantId: '31', quantity: 1 }];
const packs = new Map<string, readonly PackPosition[]>([[PACK, []]]);
const aPack: SentCartLine = { variantId: PACK, quantity: 1, contents };
const answersOf = (problems: readonly LineProblem[], lines: readonly SentCartLine[] = [aPack]) =>
  packLineAnswersOf({ lines, packs, problems }).map(({ outcome }) => outcome);

describe('what each pack line was answered', () => {
  it('names no line of a plain product', () => {
    const lines = [
      { variantId: '11', quantity: 1 },
      { variantId: PACK, quantity: 2, contents },
    ];

    expect(packLineAnswersOf({ lines, packs, problems: [] })).toEqual([{ variantId: PACK, outcome: 'ok' }]);
  });

  it.each([
    ['choice-needed', 'choice_needed'],
    ['pack-changed', 'pack_changed'],
    ['not-available', 'not_available'],
    ['sold-out', 'sold_out'],
  ] as const)('reads %s as %s', (reason, outcome) => {
    expect(answersOf([{ variantId: PACK, reason }])).toEqual([outcome]);
  });

  it('gives each line of one pack its own answer', () => {
    expect(answersOf([{ variantId: PACK, reason: 'pack-changed', line: 1 }], [aPack, aPack])).toEqual([
      'ok',
      'pack_changed',
    ]);
  });

  it.each([
    ['too-many-units', 'too_many_units'],
    ['too-many-products', 'too_many_products'],
  ] as const)('gives every pack of a cart refused for %s that answer, whichever line it names', (reason, outcome) => {
    const lines = [aPack, { variantId: '11', quantity: 5_000 }, aPack];

    expect(answersOf([{ variantId: '11', reason, line: 1 }], lines)).toEqual([outcome, outcome]);
  });
});

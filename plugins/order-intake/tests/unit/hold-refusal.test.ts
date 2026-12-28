import type { PackProblem } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { holdRefusalOf } from '../../domain/hold-refusal';
import { aQuote } from '../support/intake-fixtures';

const problem = <Reason extends PackProblem['reason']>(reason: Reason) => ({ variantId: '90', reason });

describe('why a held order cannot be released', () => {
  it.each([
    [
      'a line is gone',
      { lineProblems: [problem('not-available')], packProblems: [problem('pack-changed')] },
      'cart_unavailable',
    ],
    ['a pack changed', { packProblems: [problem('pack-changed')] }, 'pack_changed'],
    ['a pack now has a choice to make', { packProblems: [problem('choice-needed')] }, 'pack_changed'],
    ['nothing can be packed', { packProblems: [problem('not-available')] }, 'cart_unavailable'],
    ['it holds too many units', { packProblems: [problem('too-many-units')] }, 'too_many_units'],
    ['its packs hold too many products', { packProblems: [problem('too-many-products')] }, 'too_many_products'],
    [
      'a pack changed and it holds too many units',
      { packProblems: [problem('pack-changed'), problem('too-many-units')] },
      'pack_changed',
    ],
  ])('says so when %s', (_name, refused, reason) => {
    expect(holdRefusalOf(aQuote(refused))).toBe(reason);
  });
});

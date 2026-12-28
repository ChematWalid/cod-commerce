import type { LineProblemReason } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { holdRefusalOf } from '../../domain/hold-refusal';

describe('why a held order cannot be released', () => {
  it.each<[string, LineProblemReason[], string]>([
    ['a line is gone, whatever else is wrong', ['pack-changed', 'not-available'], 'cart_unavailable'],
    ['a pack changed', ['pack-changed'], 'pack_changed'],
    ['a pack now has a choice to make', ['choice-needed'], 'pack_changed'],
    ['nothing can be packed', ['not-available'], 'cart_unavailable'],
    ['it holds too many units', ['too-many-units'], 'too_many_units'],
    ['its packs hold too many products', ['too-many-products'], 'too_many_products'],
    ['a pack changed and it holds too many units', ['too-many-units', 'pack-changed'], 'pack_changed'],
    ['nothing says why', [], 'cart_unavailable'],
  ])('says so when %s', (_name, reasons, refusal) => {
    expect(holdRefusalOf(reasons.map((reason) => ({ variantId: '90', reason })))).toBe(refusal);
  });
});

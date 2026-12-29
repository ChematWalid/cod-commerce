import type { RequestContext } from '@vendure/core';
import { describe, expect, it, vi } from 'vitest';
import { PackActions } from '../../api/pack-actions';
import type { PackThrottle } from '../../api/pack-throttle';
import type { PackUseCases } from '../../api/pack-use-cases';
import { aPackRecord } from '../support/builders';
import { SCOPE_A } from '../fakes/pack-world';

vi.mock('../../api/store-scope-of', () => ({ scopeOf: () => SCOPE_A }));

const INPUT = {
  packPricingMode: 'components_sum',
  packDiscountType: 'percent',
  packDiscountValue: 10,
  packVariantMode: 'per_component',
  packWeightMode: 'components_sum',
  components: [
    { productId: '11', quantity: 1 },
    { productId: '12', quantity: 1 },
  ],
};

describe('what a saved pack tells', () => {
  it.each([
    [true, ['20']],
    [false, []],
  ])('off sale by this save: %s', async (wentOffSale, told) => {
    const wentOff: string[] = [];
    const signals = { saved: vi.fn(), unavailable: (_scope: unknown, id: string) => void wentOff.push(id) };
    const view = { pack: aPackRecord('20'), price: 3150, weightGrams: 0, wentOffSale };
    const useCases = { saving: { save: () => Promise.resolve(view) } } as unknown as PackUseCases;

    const answer = await new PackActions(useCases, {} as PackThrottle, signals).save({} as RequestContext, '20', INPUT);

    expect(wentOff).toEqual(told);
    expect(signals.saved.mock.calls).toEqual([['saved']]);
    expect(answer).not.toHaveProperty('wentOffSale');
  });
});

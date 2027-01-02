import { describe, expect, it } from 'vitest';
import { ProfitPlugin } from '../../index';

describe('the profit plugin', () => {
  it('stores nothing: every figure is worked out from what its owners recorded', () => {
    expect(Reflect.getMetadata('entities', ProfitPlugin) ?? []).toEqual([]);
  });
});

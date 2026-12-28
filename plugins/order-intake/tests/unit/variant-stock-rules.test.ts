import type { GlobalSettingsService, ProductVariant, RequestContext } from '@vendure/core';
import { describe, expect, it } from 'vitest';
import { VariantStockRules } from '../../infrastructure/vendure/variant-stock-rules';

const ctx = {} as RequestContext;
const rulesWith = (settings: { trackInventory: boolean; outOfStockThreshold: number }) =>
  new VariantStockRules({ getSettings: () => Promise.resolve(settings) } as unknown as GlobalSettingsService);
const variantOf = (fields: object) => fields as ProductVariant;

describe('VariantStockRules', () => {
  it.each([
    ['TRUE', false, true],
    ['FALSE', true, false],
    ['INHERIT', true, true],
    ['INHERIT', false, false],
  ])('for tracking %s with the shop-wide setting %s, answers counted %s', async (trackInventory, shopWide, counted) => {
    const rules = rulesWith({ trackInventory: shopWide, outOfStockThreshold: 0 });

    expect(await rules.isCounted(ctx, variantOf({ trackInventory }))).toBe(counted);
  });

  it.each([
    { by: 'its own threshold below zero', useGlobal: false, own: -1, shopWide: 0, takes: true },
    { by: 'its own threshold at zero', useGlobal: false, own: 0, shopWide: -5, takes: false },
    { by: 'the shop-wide threshold below zero', useGlobal: true, own: 0, shopWide: -5, takes: true },
    { by: 'the shop-wide threshold at zero', useGlobal: true, own: -1, shopWide: 0, takes: false },
  ])('by $by decides whether orders are taken when out', async ({ useGlobal, own, shopWide, takes }) => {
    const rules = rulesWith({ trackInventory: true, outOfStockThreshold: shopWide });
    const variant = variantOf({ useGlobalOutOfStockThreshold: useGlobal, outOfStockThreshold: own });

    expect(await rules.takesOrdersWhenOut(ctx, variant)).toBe(takes);
  });
});

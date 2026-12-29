import { MAX_ORDER_UNITS } from '@cod/shared';
import { defaultConfig, mergeConfig } from '@vendure/core';
import { describe, expect, it } from 'vitest';
import { configureOrderMechanics } from '../../infrastructure/vendure/configure-order-mechanics';

describe('the units one Vendure order takes', () => {
  it('are as many as the engine lets a cart hold', () => {
    const { orderOptions } = configureOrderMechanics(mergeConfig(defaultConfig, {}));

    expect([orderOptions.orderItemsLimit, orderOptions.orderLineItemsLimit]).toEqual([
      MAX_ORDER_UNITS,
      MAX_ORDER_UNITS,
    ]);
  });
});

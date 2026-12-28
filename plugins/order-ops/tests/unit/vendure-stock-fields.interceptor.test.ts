import type { ExecutionContext } from '@nestjs/common';
import { type GlobalSettingsService, internal_setRequestContext, RequestContext } from '@vendure/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { VendureStockFieldsInterceptor } from '../../api/vendure-stock-fields.interceptor';
import { ORDER_OPS_ERROR_CODES } from '../../domain/constants';

const STORED = { trackInventory: true, outOfStockThreshold: 0, availableLanguages: ['ar'] };
const REFUSED = { extensions: { code: ORDER_OPS_ERROR_CODES.VENDURE_STOCK_REFUSED } };
const handle = vi.fn();

const calling = (fieldName: string, input: unknown): Promise<unknown> => {
  const req = {} as Parameters<typeof internal_setRequestContext>[0];
  const call = [undefined, { input }, { req }, { fieldName, parentType: { name: 'Mutation' } }] as const;
  const execution = {
    getType: () => 'graphql',
    getClass: () => Object,
    getHandler: () => handle,
    getArgs: () => call,
    getArgByIndex: (index: number) => call[index],
  } as unknown as ExecutionContext;
  internal_setRequestContext(req, RequestContext.empty(), execution);
  const settings = { getSettings: () => Promise.resolve(STORED) } as unknown as GlobalSettingsService;
  return new VendureStockFieldsInterceptor(settings).intercept(execution, { handle });
};

describe('the stock fields of mutations of Vendure that are otherwise allowed', () => {
  beforeEach(() => {
    handle.mockClear();
  });

  it.each([
    [
      'updateProductVariants',
      [
        { id: 1, price: 900 },
        { id: 2, trackInventory: 'TRUE' },
      ],
    ],
    ['updateProductVariants', [{ id: 1, stockOnHand: 0 }]],
    ['updateProductVariant', { id: 1, stockLevels: [{ stockLocationId: 1, stockOnHand: 9 }] }],
    ['updateProductVariant', { id: 1, useGlobalOutOfStockThreshold: false }],
    ['updateProductVariant', { id: 1, outOfStockThreshold: -5 }],
    ['createProductVariants', [{ sku: 'A', trackInventory: 'TRUE' }]],
    ['createProductVariants', [{ sku: 'A', stockOnHand: 3 }]],
    ['createChannel', { code: 'x', trackInventory: true }],
    ['updateChannel', { id: 1, outOfStockThreshold: 0 }],
    ['updateGlobalSettings', { trackInventory: false }],
    ['updateGlobalSettings', { outOfStockThreshold: -1 }],
  ])('refuses %s with %j', async (mutation, input) => {
    await expect(calling(mutation, input)).rejects.toMatchObject(REFUSED);

    expect(handle).not.toHaveBeenCalled();
  });

  it.each([
    ['updateProductVariants', [{ id: 1, price: 900 }]],
    ['updateProductVariant', { id: 1, trackInventory: undefined }],
    ['createProductVariants', [{ sku: 'A', stockOnHand: 0, stockLevels: [], trackInventory: 'INHERIT' }]],
    ['createProductVariants', [{ sku: 'A', trackInventory: 'FALSE' }]],
    ['createProductVariants', [{ sku: 'A' }]],
    ['createChannel', { code: 'x', trackInventory: false, outOfStockThreshold: 0 }],
    ['updateChannel', { id: 1, code: 'x' }],
    ['updateGlobalSettings', { ...STORED, availableLanguages: ['ar', 'fr'] }],
    ['updateProduct', { id: 1, trackInventory: 'TRUE' }],
  ])('lets %s through with %j', async (mutation, input) => {
    await calling(mutation, input);

    expect(handle).toHaveBeenCalledOnce();
  });
});

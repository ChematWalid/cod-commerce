import type { PermissionKey } from '@cod/shared';
import { SEE_STOCK_KEY } from '../domain/constants';

export const INVENTORY_KEYS = {
  add: 'inventory.stock.add',
  adjust: 'inventory.stock.adjust',
  view: SEE_STOCK_KEY,
  export: 'inventory.stock.export',
  import: 'inventory.stock.import',
  stopCounting: 'inventory.stock.stop-counting',
  editLowStock: 'inventory.low-stock.edit',
  viewPrices: 'inventory.buy-prices',
  editPrices: 'inventory.buy-prices.edit',
  viewLocations: 'inventory.locations.view',
  manageLocations: 'inventory.locations.manage',
  transfer: 'inventory.stock.transfer',
  viewPackaging: 'inventory.packaging.view',
  editPackaging: 'inventory.packaging.edit',
  adjustPackaging: 'inventory.packaging.adjust',
  viewMissing: 'inventory.missing.view',
  settleMissing: 'inventory.missing.settle',
} as const satisfies Record<string, PermissionKey>;

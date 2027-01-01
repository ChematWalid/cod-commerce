import type { PermissionKey } from '@cod/shared';

export const INVENTORY_KEYS = {
  add: 'inventory.stock.add',
  adjust: 'inventory.stock.adjust',
  view: 'inventory.stock.view',
  export: 'inventory.stock.export',
  import: 'inventory.stock.import',
  stopCounting: 'inventory.stock.stop-counting',
  editLowStock: 'inventory.low-stock.edit',
  viewPrices: 'inventory.buy-prices',
  editPrices: 'inventory.buy-prices.edit',
  viewLocations: 'inventory.locations.view',
  manageLocations: 'inventory.locations.manage',
  transfer: 'inventory.stock.transfer',
  viewMissing: 'inventory.missing.view',
  settleMissing: 'inventory.missing.settle',
} as const satisfies Record<string, PermissionKey>;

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
} as const satisfies Record<string, PermissionKey>;

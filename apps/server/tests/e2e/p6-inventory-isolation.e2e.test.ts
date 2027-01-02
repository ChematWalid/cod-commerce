import { INVENTORY_ROUTES, LOCATION_ROUTES, PACKAGING_ROUTES } from '@cod/shared';
import { expect } from 'vitest';
import { asOwner } from '../isolation/carriers-world';
import { seedInventory } from '../isolation/cases/inventory';
import { INVENTORY_SWEEP } from '../isolation/inventory-operations';
import { type InventoryRows, UNKNOWN_INVENTORY_ROWS } from '../isolation/inventory-rows';
import { describeP5Sweep } from './support/p5-sweep-suite';
import { E2E_PORTS } from './support/ports';

const of = (table: string): string => `SELECT * FROM ${table} WHERE "businessId" = ANY($1::bigint[]) ORDER BY 1, 2, 3`;

describeP5Sweep<InventoryRows>('P6 isolation: stock stays inside its business and store', {
  suite: 'p6-inventory-isolation',
  port: E2E_PORTS.p6InventoryIsolation,
  sweep: INVENTORY_SWEEP,
  grants: [
    'inventory.stock.view',
    'inventory.stock.export',
    'inventory.stock.import',
    'inventory.buy-prices',
    'inventory.stock.add',
    'inventory.stock.adjust',
    'inventory.stock.stop-counting',
    'inventory.low-stock.edit',
    'inventory.buy-prices.edit',
    'inventory.locations.view',
    'inventory.locations.manage',
    'inventory.stock.transfer',
    'inventory.packaging.view',
    'inventory.packaging.edit',
    'inventory.packaging.adjust',
    'inventory.missing.view',
    'inventory.missing.settle',
  ],
  unknownRows: { ...UNKNOWN_INVENTORY_ROWS, accountName: 'no such account' } as InventoryRows,
  statements: {
    items: of('inventory_item'),
    movements: of('inventory_movement'),
    keys: of('inventory_event_key'),
    movementEvents: `SELECT id, "storeId", payload FROM outbox_event
      WHERE "businessId" = ANY($1::bigint[]) AND topic = 'stock.movement_recorded' ORDER BY id`,
    locations: of('inventory_location'),
    elsewhere: of('inventory_elsewhere'),
    placed: of('movement_place'),
    origins: of('parcel_origin'),
    orderCosts: `SELECT "movementId", "unitCost", "costFilledAt" FROM goods_move
      WHERE "businessId" = ANY($1::bigint[]) ORDER BY "movementId"`,
    goodsOut: of('goods_out'),
    goodsBack: of('goods_back'),
    settlements: of('missing_settlement'),
    packagings: of('packaging'),
    packagedProducts: of('packaging_product'),
    packagingUses: of('packaging_use'),
    levels: `SELECT level.* FROM stock_level level JOIN inventory_item item ON item."variantId" = level."productVariantId"
      WHERE item."businessId" = ANY($1::bigint[]) ORDER BY level.id`,
  },
  seed: seedInventory,
  ownReads: async ({ http, business, own }) => {
    const shows = async (path: string, list: string, id: string): Promise<void> => {
      const answer = await asOwner(http, business, 'GET', { path });
      expect(answer[list]).toEqual(expect.arrayContaining([expect.objectContaining({ id })]));
    };
    const products = await asOwner(http, business, 'GET', {
      path: `${INVENTORY_ROUTES.list}?productId=${own.productId}`,
    });
    expect(products['items']).toMatchObject([{ variants: [{ id: own.itemId }] }]);
    await shows(LOCATION_ROUTES.all, 'locations', own.locationId);
    await shows(PACKAGING_ROUTES.all, 'packages', own.packagingId);
    await shows(INVENTORY_ROUTES.missing, 'items', own.missingId);
  },
});

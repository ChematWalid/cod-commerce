import { getMetadataArgsStorage } from 'typeorm';
import { describe, expect, it } from 'vitest';
import { InventoryPlugin } from '../../index';
import { inventoryMovementPartitionPolicy } from '../../infrastructure/inventory-movement-schema';

type EntityClass = abstract new (...args: never[]) => object;
const { tables, indices } = getMetadataArgsStorage();
const registered = Reflect.getMetadata('entities', InventoryPlugin) as EntityClass[];
const nameOf = (entity: unknown) => tables.find(({ target }) => target === entity)?.name;

describe('the inventory tables', () => {
  it('are the seventeen the plugin registers', () => {
    expect(registered.map(nameOf)).toEqual([
      'inventory_item',
      'goods_out',
      'goods_back',
      'goods_move',
      'inventory_event_key',
      'inventory_movement',
      'inventory_location',
      'inventory_elsewhere',
      'movement_place',
      'parcel_origin',
      'goods_back_place',
      'goods_lost_place',
      'shelf_count',
      'missing_settlement',
      'packaging',
      'packaging_product',
      'packaging_use',
    ]);
  });

  it('hold one item per variant, one row per order and variant, one per return and variant, and an event once', () => {
    const unique = indices.filter((index) => index.unique && registered.includes(index.target as EntityClass));

    expect(unique.map(({ target, columns }) => [nameOf(target), columns])).toEqual(
      expect.arrayContaining([
        ['inventory_item', ['variantId']],
        ['goods_out', ['businessId', 'codOrderId', 'variantId']],
        ['goods_back', ['businessId', 'returnId', 'variantId']],
        ['inventory_event_key', ['businessId', 'eventKey']],
        ['goods_lost_place', ['businessId', 'storeId', 'codOrderId', 'variantId', 'locationId']],
        ['shelf_count', ['businessId', 'storeId', 'variantId', 'locationId']],
        ['goods_back_place', ['businessId', 'storeId', 'returnId', 'variantId', 'locationId']],
        ['parcel_origin', ['businessId', 'storeId', 'parcelId']],
        ['packaging_product', ['businessId', 'storeId', 'packagingId', 'productId']],
        ['packaging_use', ['businessId', 'storeId', 'codOrderId', 'packagingId']],
      ]),
    );
  });

  it('keep 24 months of the journal, then until an archive exists', async () => {
    const { interval, retain, keepIf } = inventoryMovementPartitionPolicy;

    expect([interval, retain]).toEqual(['month', 24]);
    expect(await keepIf?.({} as never)).toMatch(/no archive/);
  });
});

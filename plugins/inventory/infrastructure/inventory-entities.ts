import { GoodsMoveEntity } from './goods-move.entity';
import { GoodsBackEntity } from './goods-back.entity';
import { GoodsOutEntity } from './goods-out.entity';
import { InventoryEventKeyEntity } from './inventory-event-key.entity';
import { InventoryItemEntity } from './inventory-item.entity';
import { InventoryMovementEntity } from './inventory-movement.entity';
import { InventoryElsewhereEntity } from './locations/inventory-elsewhere.entity';
import { InventoryLocationEntity } from './locations/inventory-location.entity';

export const INVENTORY_ENTITIES = [
  InventoryItemEntity,
  GoodsOutEntity,
  GoodsBackEntity,
  GoodsMoveEntity,
  InventoryEventKeyEntity,
  InventoryMovementEntity,
  InventoryLocationEntity,
  InventoryElsewhereEntity,
];

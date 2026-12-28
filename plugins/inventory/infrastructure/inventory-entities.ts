import { GoodsMoveEntity } from './goods-move.entity';
import { GoodsBackEntity } from './goods-back.entity';
import { GoodsOutEntity } from './goods-out.entity';
import { InventoryEventKeyEntity } from './inventory-event-key.entity';
import { InventoryItemEntity } from './inventory-item.entity';
import { InventoryMovementEntity } from './inventory-movement.entity';

export const INVENTORY_ENTITIES = [
  InventoryItemEntity,
  GoodsOutEntity,
  GoodsBackEntity,
  GoodsMoveEntity,
  InventoryEventKeyEntity,
  InventoryMovementEntity,
];

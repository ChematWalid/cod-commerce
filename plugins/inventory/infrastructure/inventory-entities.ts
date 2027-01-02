import { GoodsMoveEntity } from './goods-move.entity';
import { GoodsBackEntity } from './goods-back.entity';
import { GoodsOutEntity } from './goods-out.entity';
import { InventoryEventKeyEntity } from './inventory-event-key.entity';
import { InventoryItemEntity } from './inventory-item.entity';
import { InventoryMovementEntity } from './inventory-movement.entity';
import { GoodsBackPlaceEntity } from './locations/goods-back-place.entity';
import { GoodsLostPlaceEntity } from './locations/goods-lost-place.entity';
import { InventoryElsewhereEntity } from './locations/inventory-elsewhere.entity';
import { InventoryLocationEntity } from './locations/inventory-location.entity';
import { MovementPlaceEntity } from './locations/movement-place.entity';
import { ParcelOriginEntity } from './locations/parcel-origin.entity';
import { ShelfCountEntity } from './locations/shelf-count.entity';
import { MissingSettlementEntity } from './missing-settlement.entity';
import { PackagingEntity } from './packaging/packaging.entity';
import { PackagingProductEntity } from './packaging/packaging-product.entity';
import { PackagingUseEntity } from './packaging/packaging-use.entity';

export const INVENTORY_ENTITIES = [
  InventoryItemEntity,
  GoodsOutEntity,
  GoodsBackEntity,
  GoodsMoveEntity,
  InventoryEventKeyEntity,
  InventoryMovementEntity,
  InventoryLocationEntity,
  InventoryElsewhereEntity,
  MovementPlaceEntity,
  ParcelOriginEntity,
  GoodsBackPlaceEntity,
  GoodsLostPlaceEntity,
  ShelfCountEntity,
  MissingSettlementEntity,
  PackagingEntity,
  PackagingProductEntity,
  PackagingUseEntity,
];

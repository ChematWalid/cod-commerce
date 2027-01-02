import { BY_BUSINESS } from './by-business';

export const INVENTORY_TABLE_COUNTS = {
  inventory_item: BY_BUSINESS('inventory_item'),
  goods_out: BY_BUSINESS('goods_out'),
  goods_back: BY_BUSINESS('goods_back'),
  goods_back_place: BY_BUSINESS('goods_back_place'),
  goods_lost_place: BY_BUSINESS('goods_lost_place'),
  goods_move: BY_BUSINESS('goods_move'),
  inventory_event_key: BY_BUSINESS('inventory_event_key'),
  inventory_movement: BY_BUSINESS('inventory_movement'),
  inventory_location: BY_BUSINESS('inventory_location'),
  inventory_elsewhere: BY_BUSINESS('inventory_elsewhere'),
  missing_settlement: BY_BUSINESS('missing_settlement'),
  shelf_count: BY_BUSINESS('shelf_count'),
  movement_place: BY_BUSINESS('movement_place'),
  packaging: BY_BUSINESS('packaging'),
  packaging_product: BY_BUSINESS('packaging_product'),
  packaging_use: BY_BUSINESS('packaging_use'),
  parcel_origin: BY_BUSINESS('parcel_origin'),
} as const;

export const INVENTORY_ERROR_CODES = {
  INVALID_INPUT: 'inventory.invalid-input',
  ITEM_NOT_FOUND: 'inventory.item-not-found',
  PACK_NOT_COUNTED: 'inventory.pack-not-counted',
  NOT_ENOUGH_ON_SHELF: 'inventory.not-enough-on-shelf',
  NOT_ENOUGH_DAMAGED: 'inventory.not-enough-damaged',
  IDEMPOTENCY_KEY_REQUIRED: 'inventory.idempotency-key-required',
  IDEMPOTENCY_KEY_REUSED: 'inventory.idempotency-key-reused',
  ORDER_BEING_SENT: 'inventory.order-being-sent',
  SHIPMENT_UNFINISHED: 'inventory.shipment-unfinished',
  TOTAL_TOO_LARGE: 'inventory.total-too-large',
  CONFLICT: 'inventory.conflict',
} as const;

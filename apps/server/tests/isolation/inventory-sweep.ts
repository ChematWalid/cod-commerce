import { randomUUID } from 'node:crypto';
import { IDEMPOTENCY_KEY_HEADER, INVENTORY_ERROR_CODES as C } from '@cod/shared';
import type { Refusal, SweptCarrierRoute } from './carriers-sweep';
import type { InventoryRows } from './inventory-rows';

export type Route = SweptCarrierRoute<InventoryRows>;

export const NOT_THEIR_STORE: Refusal = { status: 403, code: C.STORE_STOCK_FORBIDDEN };
export const NOTHING: Refusal = { status: 200, empty: true };
export const NO_SHEET: Refusal = { status: 404, code: C.SHEET_NOT_FOUND };
export const NO_ITEM: Refusal = { status: 404, code: C.ITEM_NOT_FOUND };
export const NO_ENTRY: Refusal = { status: 404, code: C.ENTRY_NOT_FOUND };
export const NO_MISSING_UNITS: Refusal = { status: 404, code: C.MISSING_NOT_FOUND };
export const NO_SOLD_GOODS: Refusal = { status: 404, code: C.ORDER_COSTS_NOT_FOUND };
export const NO_LOCATION: Refusal = { status: 404, code: C.LOCATION_NOT_FOUND };
export const NO_PACKAGING: Refusal = { status: 404, code: C.PACKAGING_NOT_FOUND };
export const NO_PACKAGED_PRODUCT: Refusal = { status: 404, code: C.PACKAGING_PRODUCT_NOT_FOUND };
export const NOT_A_FIELD: Refusal = { status: 422, code: C.INVALID_INPUT };

export const keyed = () => ({ headers: { [IDEMPOTENCY_KEY_HEADER]: randomUUID() } });

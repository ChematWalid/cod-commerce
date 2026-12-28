import type { ProductListTab } from '@cod/shared';
import { EDIT_PRODUCTS_KEY } from '../constants';
import type { EditorForm } from './editor-form';

/** The catalogue ids of the marks a sold-out product carries in the list. */
export const SOLD_OUT_LABEL_ID = 'catalog.sold-out';
export const ORDERS_STOPPED_LABEL_ID = 'catalog.orders-stopped';

/** What the list knows of a product's sold-out state. */
export interface SoldOutMarks {
  readonly soldOut: boolean;
  readonly allowOutOfStockOrders: boolean;
}

/**
 * The marks of a row: "Sold out" for a sold-out product, plus "Orders stopped" once its orders are stopped (D2108). A
 * product in stock carries none, whatever its stopped flag says: the flag only matters while it is sold out.
 */
export function soldOutBadgesOf({ soldOut, allowOutOfStockOrders }: SoldOutMarks): readonly string[] {
  if (!soldOut) return [];
  return allowOutOfStockOrders ? [SOLD_OUT_LABEL_ID] : [SOLD_OUT_LABEL_ID, ORDERS_STOPPED_LABEL_ID];
}

export const soldOutSwitchOf = ({ stock, settings }: Pick<EditorForm, 'stock' | 'settings'>) => ({
  checked: stock.isCounted ? stock.soldOut : settings.soldOut,
  locked: stock.isCounted,
});

export type SoldOutOrdersCommand = 'stop' | 'resume';

export interface SoldOutOrdersResult {
  readonly changed: readonly { readonly productId: string }[];
  readonly notSoldOut: readonly string[];
}

export interface SoldOutOrdersMessage {
  readonly tone: 'success' | 'info';
  readonly id: string;
  readonly values: { readonly count: number; readonly skipped: number };
}

const DONE_MESSAGE_IDS: Readonly<Record<SoldOutOrdersCommand, string>> = {
  stop: 'catalog.orders-stopped-done',
  resume: 'catalog.orders-resumed-done',
};

export function soldOutOrdersMessageOf(
  command: SoldOutOrdersCommand,
  { changed, notSoldOut }: SoldOutOrdersResult,
): SoldOutOrdersMessage {
  const values = { count: changed.length, skipped: notSoldOut.length };
  if (values.count === 0) return { tone: 'info', id: 'catalog.orders-nothing-changed', values };
  return { tone: 'success', id: DONE_MESSAGE_IDS[command], values };
}

/** Whether the list offers "Stop orders" and "Resume orders": on the sold-out tab, to a caller who may edit. */
export const soldOutOrdersOffered = (tab: ProductListTab, held: ReadonlySet<string>): boolean =>
  tab === 'sold-out' && held.has(EDIT_PRODUCTS_KEY);

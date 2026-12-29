import type { ProductListTab } from '@cod/shared';
import { EDIT_PRODUCTS_KEY } from '../constants';
import type { CatalogProductRowDto } from '../dto';
import type { EditorForm } from './editor-form';
import { isPackForm } from './editor-pack';

const COUNTED_HINT_ID = 'catalog.editor-counted-from-stock';
const SHORT_PACK_HINT_ID = 'catalog.editor-pack-short';

/** The catalogue ids of the marks a sold-out product carries in the list. */
export const SOLD_OUT_LABEL_ID = 'catalog.sold-out';
export const ORDERS_STOPPED_LABEL_ID = 'catalog.orders-stopped';
export const FOLLOWS_PRODUCTS_LABEL_ID = 'catalog.follows-its-products';

export function soldOutBadgesOf({
  type,
  soldOut,
  settings,
}: Pick<CatalogProductRowDto, 'type' | 'soldOut' | 'settings'>): readonly string[] {
  if (!soldOut) return [];
  if (isPackForm({ type })) {
    return [SOLD_OUT_LABEL_ID, settings.soldOut ? ORDERS_STOPPED_LABEL_ID : FOLLOWS_PRODUCTS_LABEL_ID];
  }
  return settings.allowOutOfStockOrders ? [SOLD_OUT_LABEL_ID] : [SOLD_OUT_LABEL_ID, ORDERS_STOPPED_LABEL_ID];
}

export interface SwitchState {
  readonly checked: boolean;
  readonly locked: boolean;
  readonly hintId: string | null;
}

export function soldOutSwitchOf({ stock, settings }: Pick<EditorForm, 'stock' | 'settings'>): SwitchState {
  if (stock.isCounted) return { checked: stock.soldOut, locked: true, hintId: COUNTED_HINT_ID };
  return { checked: settings.soldOut, locked: false, hintId: stock.isShortPack ? SHORT_PACK_HINT_ID : null };
}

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

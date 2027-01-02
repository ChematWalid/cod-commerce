import { CATALOG_ERROR_CODES, type ProductListTab, type ProductStatus } from '@cod/shared';
import { DELETE_PRODUCTS_KEY, EDIT_PRODUCTS_KEY } from '../constants';
import { isStoreSwitched } from './store-bound-fetch';

/** The catalogue ids of the statuses and tabs; `dynamic-ids.ts` registers every one of them. */
export const STATUS_LABEL_IDS: Readonly<Record<ProductStatus, string>> = {
  active: 'catalog.status-active',
  hidden: 'catalog.status-hidden',
  draft: 'catalog.status-draft',
};

export const TAB_LABEL_IDS: Readonly<Record<ProductListTab, string>> = {
  all: 'catalog.tab-all',
  draft: 'catalog.tab-draft',
  'sold-out': 'catalog.tab-sold-out',
};

/** A row's actions, in menu order. Preview stays disabled until the storefront exists (P3.S2). */
export type ProductRowAction = 'edit' | 'set-draft' | 'preview' | 'delete';

export const ROW_ACTION_LABEL_IDS: Readonly<Record<ProductRowAction, string>> = {
  edit: 'catalog.action-edit',
  'set-draft': 'catalog.action-set-draft',
  preview: 'catalog.action-preview',
  delete: 'catalog.action-delete',
};

/**
 * The actions a row offers, by what the server says the caller holds; the server checks each again. Edit opens the
 * editor, which needs only the view key to read the product.
 */
export function rowActionsOf(
  product: { readonly status: ProductStatus },
  held: ReadonlySet<string>,
): readonly ProductRowAction[] {
  const canSetDraft = held.has(EDIT_PRODUCTS_KEY) && product.status !== 'draft';
  return [
    'edit',
    ...(canSetDraft ? (['set-draft'] as const) : []),
    'preview',
    ...(held.has(DELETE_PRODUCTS_KEY) ? (['delete'] as const) : []),
  ];
}

export const GENERIC_ERROR_MESSAGE_ID = 'catalog.error-generic';
export const FORBIDDEN_MESSAGE_ID = 'catalog.error-forbidden';
/** A write refused because the page's store is no longer the one requests go to. */
export const STORE_SWITCHED_MESSAGE_ID = 'catalog.error-store-switched';

const FORBIDDEN_CODE = 'FORBIDDEN';
const CATALOG_CODES: ReadonlySet<string> = new Set(Object.values(CATALOG_ERROR_CODES));

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === 'object' && value !== null;

export const graphQlExtensionsOf = (error: unknown): Readonly<Record<string, unknown>> =>
  isRecord(error) && isRecord(error['extensions']) ? error['extensions'] : {};

function graphQlCodeOf(error: unknown): string | undefined {
  const { code } = graphQlExtensionsOf(error);
  return typeof code === 'string' ? code : undefined;
}

/** The catalogue id for an API error: the catalog code's own message, forbidden, a switched store, or a generic one. */
export function listErrorMessageId(error: unknown): string {
  if (isStoreSwitched(error)) return STORE_SWITCHED_MESSAGE_ID;
  const code = graphQlCodeOf(error);
  if (code === FORBIDDEN_CODE) return FORBIDDEN_MESSAGE_ID;
  return code !== undefined && CATALOG_CODES.has(code) ? code : GENERIC_ERROR_MESSAGE_ID;
}

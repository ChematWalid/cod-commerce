import type { Snowflake } from '@cod/shared';
import type { CoreId } from '../domain/core-id';
import type { OperationContext } from '../domain/ports/operation-context';
import { priceWarningsOf } from '../domain/price-warnings';
import type { ProductRecord, VariantRecord } from '../domain/product';
import {
  defaultSettingsOf,
  type ProductSettingsChange,
  type ProductSettingsValues,
  settingsValuesOf,
} from '../domain/product-settings';
import { isVariantOrderable, isVariantSoldOut, type ProductSaleState } from '../domain/sold-out';
import type { StoreScope } from '../domain/store-scope';
import type { ProductPorts } from './catalog-ports';
import type { CheckedReferences } from './product-references';
import { type ProductTarget, saveProductSettings } from './product-settings.service';

export interface VariantView extends VariantRecord {
  readonly soldOut: boolean;
  readonly orderable: boolean;
}

export interface ProductView extends ProductRecord {
  readonly variants: readonly VariantView[];
  readonly soldOut: boolean;
  readonly countedFromStock: boolean;
  readonly tagIds: readonly Snowflake[];
  readonly highlightIds: readonly Snowflake[];
  readonly collectionIds: readonly CoreId[];
  readonly settings: ProductSettingsValues;
}

/** A saved product and the warnings that did not stop the save (AC3: old price below price). */
export interface ProductSaveResult {
  readonly product: ProductView;
  readonly warnings: readonly string[];
}

export type ProductSaleView = Pick<ProductView, 'id' | 'title' | 'variants'>;

export async function saleViewsOf(
  ports: ProductPorts,
  ctx: OperationContext,
  scope: StoreScope,
  records: readonly ProductRecord[],
): Promise<ProductSaleView[]> {
  const ids = records.map(({ id }) => id);
  const states = await ports.saleStates.of(ctx, scope, ids);
  return Promise.all(
    records.map(async (record) => {
      const settings = await settingsOf({ ports, ctx, scope }, record);
      const variants = variantViewsOf(record, stateOf(states, record.id), settings);
      return { id: record.id, title: record.title, variants };
    }),
  );
}

export async function viewOf(
  ports: ProductPorts,
  ctx: OperationContext,
  scope: StoreScope,
  record: ProductRecord,
): Promise<ProductView> {
  const states = await ports.saleStates.of(ctx, scope, [record.id]);
  return viewWith({ ports, ctx, scope }, record, states);
}

export async function viewsOf(
  ports: ProductPorts,
  ctx: OperationContext,
  scope: StoreScope,
  records: readonly ProductRecord[],
): Promise<ProductView[]> {
  const ids = records.map(({ id }) => id);
  const states = await ports.saleStates.of(ctx, scope, ids);
  return Promise.all(records.map((record) => viewWith({ ports, ctx, scope }, record, states)));
}

interface ViewSource {
  readonly ports: ProductPorts;
  readonly ctx: OperationContext;
  readonly scope: StoreScope;
}

function stateOf(states: ReadonlyMap<CoreId, ProductSaleState>, id: CoreId): ProductSaleState {
  const state = states.get(id);
  if (state === undefined) throw new Error(`Product ${id} has no sale state in its store`);
  return state;
}

const variantViewsOf = (
  record: ProductRecord,
  state: ProductSaleState,
  { allowOutOfStockOrders }: ProductSettingsValues,
): VariantView[] =>
  record.variants.map((variant) => ({
    ...variant,
    soldOut: isVariantSoldOut(state, variant.id),
    orderable: isVariantOrderable(state, variant.id, allowOutOfStockOrders),
  }));

async function settingsOf(
  { ports, ctx, scope }: ViewSource,
  { id, type }: ProductRecord,
): Promise<ProductSettingsValues> {
  const settings = await ports.settings.findByProduct(ctx, scope, id);
  return settings === undefined ? defaultSettingsOf(type) : settingsValuesOf(settings);
}

async function viewWith(
  source: ViewSource,
  record: ProductRecord,
  states: ReadonlyMap<CoreId, ProductSaleState>,
): Promise<ProductView> {
  const { ports, ctx, scope } = source;
  const state = stateOf(states, record.id);
  const tagIds = await ports.tags.tagIdsOf(ctx, scope, record.id);
  const highlightIds = await ports.highlights.highlightIdsOf(ctx, scope, record.id);
  const collectionIds = await ports.collections.collectionIdsOf(ctx, scope, record.id);
  const settings = await settingsOf(source, record);
  return {
    ...record,
    variants: variantViewsOf(record, state, settings),
    soldOut: state.soldOut,
    countedFromStock: state.countedFromStock,
    tagIds,
    highlightIds,
    collectionIds,
    settings,
  };
}

/** The distinct warning codes of a product's prices: its own and every variant's. */
export function warningsOf(record: ProductRecord): readonly string[] {
  const prices = [{ price: record.price, oldPrice: record.oldPrice }, ...record.variants];
  return [...new Set(priceWarningsOf(prices).map((warning) => warning.code))];
}

/** What a save writes beside the product: links (each only when sent) and a settings change. */
export interface ProductLinks {
  readonly refs: CheckedReferences;
  readonly settings: ProductSettingsChange | undefined;
}

/**
 * Writes the tag, highlight and collection links that were sent, and the settings when sent or when the product has
 * none yet (their order managers checked by team's check, D2114).
 */
export async function saveLinks(
  ports: ProductPorts,
  ctx: OperationContext,
  target: ProductTarget,
  links: ProductLinks,
): Promise<void> {
  const { scope, productId } = target;
  const { tagIds, highlightIds, collectionIds } = links.refs;
  if (tagIds !== undefined) await ports.tags.replaceProductTags(ctx, scope, productId, tagIds);
  if (highlightIds !== undefined) await ports.highlights.replaceProductHighlights(ctx, scope, productId, highlightIds);
  if (collectionIds !== undefined) {
    await ports.collections.replaceProductCollections(ctx, scope, productId, collectionIds);
  }
  await saveProductSettings(ports, ctx, target, links.settings);
}

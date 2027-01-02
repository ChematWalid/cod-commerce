import {
  CATALOG_IMPORT_OBJECT_STORAGE,
  type CatalogImportObjectStorage,
  stockSheetKey,
} from '@cod/plugin-catalog-import';
import {
  IMPORT_CONTENT_TYPE_OF_FORMAT,
  INVENTORY_ROUTES,
  LOCATION_ROUTES,
  PACKAGING_ROUTES,
  RETURN_ROUTES,
  type StockItemView,
  toBusinessId,
  toStoreId,
} from '@cod/shared';
import { RequestContextService } from '@vendure/core';
import { asOwner } from '../carriers-world';
import { aVariant } from '../intake-world';
import { NEW_LOCATION } from '../inventory-operations';
import type { InventoryRows } from '../inventory-rows';
import { keyed } from '../inventory-sweep';
import { packagingFor } from '../packaging-operations';
import type { BusinessWorld } from '../world';
import { seedReturns } from './returns';
import type { TrackingSeed } from './tracking';

const SHEET_ID_BASE = 7_000_000_000_000_000n;

async function seedMissingUnits(seed: TrackingSeed, business: BusinessWorld) {
  const { returnId, variantId, ...carriers } = await seedReturns(seed, business);
  await asOwner(seed.http, business, 'POST', {
    path: RETURN_ROUTES.process.replace(':id', returnId),
    body: { products: [{ variantId, totalQuantity: 0, damageQuantity: 0 }] },
  });
  const [missing] = await seed.sql<{ id: string }[]>('SELECT id::text AS id FROM goods_back WHERE "returnId" = $1', [
    returnId,
  ]);
  if (missing === undefined) throw new Error('the processed return misses no units');
  return { ...carriers, missingId: missing.id, soldVariantId: variantId };
}

async function productIdOf({ sql }: TrackingSeed, variantId: string): Promise<string> {
  const [variant] = await sql<{ productId: string }[]>(
    'SELECT "productId"::text AS "productId" FROM product_variant WHERE id = $1',
    [variantId],
  );
  if (variant === undefined) throw new Error(`no product has variant ${variantId}`);
  return variant.productId;
}

async function seedUsedPackaging(seed: TrackingSeed, business: BusinessWorld) {
  let packagingId = '';
  const beforeDispatch = async (variantId: string): Promise<void> => {
    const packaging = await asOwner(seed.http, business, 'POST', {
      path: PACKAGING_ROUTES.all,
      body: packagingFor(await productIdOf(seed, variantId)),
      ...keyed(),
    });
    packagingId = String(packaging['id']);
  };
  const carriers = await seedMissingUnits({ ...seed, beforeDispatch }, business);
  const used = await seed.sql<unknown[]>('SELECT 1 FROM packaging_use WHERE "packagingId" = $1', [packagingId]);
  if (used.length === 0) throw new Error('the dispatched order uses no packaging');
  return { ...carriers, packagingId };
}

async function entryOf({ sql }: TrackingSeed, variantId: string) {
  const [entry] = await sql<{ id: string; recordedAt: Date }[]>(
    `SELECT id::text AS id, "recordedAt" FROM inventory_movement WHERE "variantId" = $1 AND reason = 'received'`,
    [variantId],
  );
  if (entry === undefined) throw new Error(`variant ${variantId} has no stock entry`);
  return { entryId: entry.id, entryRecordedAt: entry.recordedAt.toISOString() };
}

async function seedOptions(seed: TrackingSeed, business: BusinessWorld) {
  const created = await asOwner(seed.http, business, 'POST', {
    path: '/catalog/products',
    body: {
      ...{ title: `Options ${business.label}`, status: 'active', price: 2500 },
      optionGroups: [{ name: 'Size', values: ['S', 'M'] }],
    },
    ...keyed(),
  });
  const { variants } = created['product'] as { readonly variants: readonly { readonly id: string }[] };
  const answer = await asOwner(seed.http, business, 'POST', {
    path: INVENTORY_ROUTES.batch,
    body: { inventories: variants.map(({ id: variantId }) => ({ variantId, quantity: 5, price: 900 })) },
    ...keyed(),
  });
  const [from, to] = answer['items'] as StockItemView[];
  if (from === undefined || to === undefined) throw new Error('the count answered no options');
  return { optionItemId: from.id, otherVariantId: to.variantId };
}

export async function seedInventory(seed: TrackingSeed, business: BusinessWorld): Promise<InventoryRows> {
  const carriers = await seedUsedPackaging(seed, business);
  const { channelToken, id: storeId } = business.stores[0];
  const ctx = await seed.app.get(RequestContextService).create({ apiType: 'admin', channelOrToken: channelToken });
  const variantId = await aVariant(seed.app, Number(ctx.channelId), `Counted${business.label}`, 3000);
  const answer = await asOwner(seed.http, business, 'POST', {
    path: INVENTORY_ROUTES.batch,
    body: { inventories: [{ variantId, quantity: 5, price: 900 }] },
    ...keyed(),
  });
  const [item] = answer['items'] as StockItemView[];
  if (item === undefined) throw new Error('the count answered no item');
  const location = await asOwner(seed.http, business, 'POST', {
    path: LOCATION_ROUTES.all,
    body: NEW_LOCATION,
    ...keyed(),
  });
  const productId = await productIdOf(seed, variantId);
  const options = await seedOptions(seed, business);
  const sheetId = String(SHEET_ID_BASE + BigInt(variantId));
  const sheet = new TextEncoder().encode(`variant_id,quantity\n${variantId},9`);
  await seed.app
    .get<CatalogImportObjectStorage>(CATALOG_IMPORT_OBJECT_STORAGE)
    .write(
      stockSheetKey({ businessId: toBusinessId(business.businessId), storeId: toStoreId(storeId) }, sheetId),
      sheet,
      IMPORT_CONTENT_TYPE_OF_FORMAT.csv,
    );
  const locationId = String(location['id']);
  const entry = await entryOf(seed, variantId);
  return { ...carriers, ...entry, ...options, itemId: item.id, variantId, productId, storeId, sheetId, locationId };
}

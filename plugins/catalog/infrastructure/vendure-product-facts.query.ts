import type { ProductStatus, ProductType, Snowflake } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { Product, type RequestContext, TransactionalConnection } from '@vendure/core';
import type { CatalogVariantOption, FactsProductRow, FactsVariantRow } from '../application/product-facts';
import { type CoreId, toCoreId } from '../domain/core-id';
import { DEFAULT_PRODUCT_STATUS } from '../domain/constants';

/** A page of the store channel's product ids, newest first, after a keyset position (D2308). */
export interface FactsPageQuery {
  readonly after: CoreId | null;
  /** How many ids to read: the page size plus one, which tells whether another page follows. */
  readonly limit: number;
  readonly search: string | null;
  readonly withoutDrafts: boolean;
}

/** A name in the context's language, else the first translation written (D2112), as `nameIn` picks it. */
const nameOf = (table: string, baseId: string): string =>
  `(SELECT t."name" FROM "${table}" t WHERE t."baseId" = ${baseId} ORDER BY (t."languageCode" = $2) DESC, t."id" LIMIT 1)`;

const nameHolds = (pattern: string): string =>
  `(${pattern}::text IS NULL OR EXISTS (SELECT 1 FROM "product_translation" t
    WHERE t."baseId" = p."id" AND t."name" ILIKE ${pattern}::text ESCAPE '\\'))`;

/** The live products of the channel `$1` among the ids `$3`. */
const PRODUCTS_SQL = `
SELECT p."id"::text AS "productId", COALESCE(${nameOf('product_translation', 'p."id"')}, '') AS "title",
  p."customFieldsStatus" AS "status", p."customFieldsBrandid" AS "brandId",
  p."customFieldsDefaultprice" AS "defaultPrice",
  (SELECT count(*) FROM "product_option_groups_product_option_group" pg
     JOIN "product_option_group" g ON g."id" = pg."productOptionGroupId" AND g."deletedAt" IS NULL
   WHERE pg."productId" = p."id")::int AS "optionGroupCount"
FROM "product" p
JOIN "product_channels_channel" pc ON pc."productId" = p."id" AND pc."channelId" = $1
WHERE p."id" = ANY($3::int[]) AND p."deletedAt" IS NULL
ORDER BY p."id" DESC`;

const NAMES_SQL = `
SELECT p."id"::text AS "productId", COALESCE(${nameOf('product_translation', 'p."id"')}, '') AS "name"
FROM "product" p
WHERE p."id" = ANY($3::int[]) AND EXISTS (SELECT 1 FROM "product_channels_channel" pc
  WHERE pc."productId" = p."id" AND pc."channelId" = ANY($1::int[]))`;

/** The weight in grams (`null` when unset) of the live products of the channel `$1` among the ids `$2` (D3119). */
const WEIGHTS_SQL = `
SELECT p."id"::text AS "productId", p."customFieldsWeight" AS "weight"
FROM "product" p
JOIN "product_channels_channel" pc ON pc."productId" = p."id" AND pc."channelId" = $1
WHERE p."id" = ANY($2::int[]) AND p."deletedAt" IS NULL`;

/** The dimensions in cm (`null` when unset) of the live products of the channel `$1` among the ids `$2`. */
const DIMENSIONS_SQL = `
SELECT p."id"::text AS "productId", p."customFieldsWidth" AS "width", p."customFieldsHeight" AS "height",
  p."customFieldsLength" AS "length"
FROM "product" p
JOIN "product_channels_channel" pc ON pc."productId" = p."id" AND pc."channelId" = $1
WHERE p."id" = ANY($2::int[]) AND p."deletedAt" IS NULL`;

/** A live product's dimensions in whole cm, each `null` when it is not set. */
export interface ProductDimensionsRow {
  readonly productId: CoreId;
  readonly width: number | null;
  readonly height: number | null;
  readonly length: number | null;
}

export interface ProductNameRow {
  readonly productId: string;
  readonly name: string;
}

export interface StoreProductRow extends ProductNameRow {
  readonly channelId: number;
}

export interface StoreProductsQuery {
  readonly channelIds: readonly number[];
  readonly after: { readonly productId: CoreId; readonly channelId: number } | null;
  readonly limit: number;
  readonly search: string | null;
}

/** A live product's weight in grams, `null` when none is set. */
export interface ProductWeightRow {
  readonly productId: CoreId;
  readonly weight: number | null;
}

/**
 * The live options of the variant `v` whose option and option group are live and the product's own, in order. An
 * option or group without any translation is left out, as `OPTIONS_SQL` leaves it out of the picker: no rule names it.
 */
const VARIANT_OPTIONS_SQL = `
COALESCE((SELECT json_agg(json_build_object('name', n."name", 'value', n."value")
    ORDER BY g."customFieldsPosition", g."id")
  FROM "product_variant_options_product_option" vo
  JOIN "product_option" o ON o."id" = vo."productOptionId" AND o."deletedAt" IS NULL
  JOIN "product_option_group" g ON g."id" = o."groupId" AND g."deletedAt" IS NULL
  JOIN "product_option_groups_product_option_group" pg
    ON pg."productOptionGroupId" = g."id" AND pg."productId" = v."productId"
  CROSS JOIN LATERAL (SELECT ${nameOf('product_option_group_translation', 'g."id"')} AS "name",
    ${nameOf('product_option_translation', 'o."id"')} AS "value") n
  WHERE vo."productVariantId" = v."id" AND n."name" IS NOT NULL AND n."value" IS NOT NULL), '[]'::json)`;

/** The live variants, hidden ones included, of the products `$3`, with their price in channel `$1`, currency `$4`. */
const VARIANTS_SQL = `
SELECT v."productId"::text AS "productId", v."customFieldsIshidden" AS "hidden", pr."price" AS "price",
  v."customFieldsOldprice" AS "oldPrice", ${VARIANT_OPTIONS_SQL} AS "options"
FROM "product_variant" v
JOIN "product_variant_price" pr ON pr."variantId" = v."id" AND pr."channelId" = $1 AND pr."currencyCode" = $4
WHERE v."productId" = ANY($3::int[]) AND v."deletedAt" IS NULL
ORDER BY v."productId", v."id"`;

/**
 * One keyset page of the channel's live product ids, newest first (`id < $2`), never skip/take: a product deleted or
 * added between pages moves no other one. `$3` is a `LIKE` pattern on any translation of the title, or null.
 */
const PAGE_SQL = `
SELECT p."id"::text AS "id"
FROM "product" p
JOIN "product_channels_channel" pc ON pc."productId" = p."id" AND pc."channelId" = $1
WHERE p."deletedAt" IS NULL AND ($2::int IS NULL OR p."id" < $2::int)
  AND ${nameHolds('$3')}
  AND NOT ($5::boolean AND COALESCE(p."customFieldsStatus", '${DEFAULT_PRODUCT_STATUS}') = 'draft')
ORDER BY p."id" DESC
LIMIT $4`;

const STORE_PRODUCTS_SQL = `
SELECT p."id"::text AS "productId", pc."channelId" AS "channelId",
  COALESCE(${nameOf('product_translation', 'p."id"')}, '') AS "name"
FROM "product" p
JOIN "product_channels_channel" pc ON pc."productId" = p."id" AND pc."channelId" = ANY($1::int[])
WHERE p."deletedAt" IS NULL AND ($3::int IS NULL OR (p."id", pc."channelId") < ($3::int, $4::int))
  AND ${nameHolds('$5')}
ORDER BY p."id" DESC, pc."channelId" DESC
LIMIT $6`;

/** Every distinct option name and value of the channel's live products, in the order first created. */
const OPTIONS_SQL = `
SELECT n."name", n."value"
FROM "product" p
JOIN "product_channels_channel" pc ON pc."productId" = p."id" AND pc."channelId" = $1
JOIN "product_option_groups_product_option_group" pg ON pg."productId" = p."id"
JOIN "product_option_group" g ON g."id" = pg."productOptionGroupId" AND g."deletedAt" IS NULL
JOIN "product_option" o ON o."groupId" = g."id" AND o."deletedAt" IS NULL
CROSS JOIN LATERAL (SELECT ${nameOf('product_option_group_translation', 'g."id"')} AS "name",
  ${nameOf('product_option_translation', 'o."id"')} AS "value") n
WHERE p."deletedAt" IS NULL AND n."name" IS NOT NULL AND n."value" IS NOT NULL
GROUP BY n."name", n."value"
ORDER BY min(g."id"), min(o."id")`;

const KEPT_VARIANTS_SQL = `
SELECT v."id"::text AS "variantId", v."productId"::text AS "productId", p."customFieldsType" AS "productType",
  v."sku" AS "sku", COALESCE(${nameOf('product_variant_translation', 'v."id"')}, '') AS "name",
  (v."deletedAt" IS NOT NULL OR p."deletedAt" IS NOT NULL) AS "isRemoved"
FROM "product_variant" v
JOIN "product_variant_channels_channel" vc ON vc."productVariantId" = v."id" AND vc."channelId" = $1
JOIN "product" p ON p."id" = v."productId"
WHERE v."id" = ANY($3::int[])`;

const STOCK_VARIANTS_SQL = `${KEPT_VARIANTS_SQL} AND v."deletedAt" IS NULL AND p."deletedAt" IS NULL`;

export interface StockVariantRow {
  readonly variantId: string;
  readonly productId: string;
  readonly productType: ProductType;
  readonly sku: string;
  readonly name: string;
  readonly isRemoved: boolean;
}

interface ProductRow {
  readonly productId: string;
  readonly title: string;
  readonly status: ProductStatus | null;
  readonly brandId: Snowflake | null;
  readonly defaultPrice: number | null;
  readonly optionGroupCount: number;
}

interface VariantRow {
  readonly productId: string;
  readonly hidden: boolean | null;
  readonly price: number;
  readonly oldPrice: number | null;
  readonly options: readonly CatalogVariantOption[];
}

/** `%`, `_` and the escape itself match only themselves in a `LIKE` pattern. */
const likePattern = (text: string): string => `%${text.replace(/[\\%_]/g, (character) => `\\${character}`)}%`;
const patternOf = (search: string | null): string | null => (search === null ? null : likePattern(search));

/**
 * The batched, read-only product facts reads (reviewed `RAW_DATA_ACCESS_FILES` entry, P2.S3 D2308): Vendure's product,
 * variant, price and option tables, which hold no tenant column, joined to the context's channel and without deleted
 * rows; only `names` and `inStores` read the channels they are given, and `names` deleted products too. Vendure's services read one product at a time with every relation (N+1) and have no keyset page or
 * store-wide option list. Each method is one statement in the transaction `ctx` carries; the caller has checked that
 * the channel is its store's, and passes only parsed ids, so no input reaches Postgres unchecked.
 */
@Injectable()
export class VendureProductFactsQuery {
  constructor(private readonly connection: TransactionalConnection) {}

  /** The live products of the context's channel among `ids`, newest first. */
  async products(ctx: RequestContext, ids: readonly CoreId[]): Promise<readonly FactsProductRow[]> {
    const rows = await this.run<ProductRow>(ctx, PRODUCTS_SQL, [this.language(ctx), [...ids]]);
    return rows.map((row) => ({
      ...row,
      productId: toCoreId(row.productId),
      status: row.status ?? DEFAULT_PRODUCT_STATUS,
    }));
  }

  /** Every live variant of `ids`, hidden ones included, with its price in the context's channel. */
  async variants(ctx: RequestContext, ids: readonly CoreId[]): Promise<readonly FactsVariantRow[]> {
    const parameters = [this.language(ctx), [...ids], ctx.channel.defaultCurrencyCode];
    const rows = await this.run<VariantRow>(ctx, VARIANTS_SQL, parameters);
    return rows.map((row) => ({ ...row, productId: toCoreId(row.productId), hidden: row.hidden ?? false }));
  }

  /** At most `limit` live product ids of the context's channel below `after`, newest first. */
  async pageIds(
    ctx: RequestContext,
    { after, limit, search, withoutDrafts }: FactsPageQuery,
  ): Promise<readonly CoreId[]> {
    const pattern = patternOf(search);
    const rows = await this.run<{ id: string }>(ctx, PAGE_SQL, [after, pattern, limit, withoutDrafts]);
    return rows.map((row) => toCoreId(row.id));
  }

  /** The weight of each live product of the context's channel among `ids` (D3119, the shipping quote). */
  async weights(ctx: RequestContext, ids: readonly CoreId[]): Promise<readonly ProductWeightRow[]> {
    const rows = await this.run<{ productId: string; weight: number | null }>(ctx, WEIGHTS_SQL, [[...ids]]);
    return rows.map((row) => ({ productId: toCoreId(row.productId), weight: row.weight }));
  }

  /** The dimensions of each live product of the context's channel among `ids` (a carrier that bills volume). */
  async dimensions(ctx: RequestContext, ids: readonly CoreId[]): Promise<readonly ProductDimensionsRow[]> {
    const rows = await this.run<Omit<ProductDimensionsRow, 'productId'> & { productId: string }>(ctx, DIMENSIONS_SQL, [
      [...ids],
    ]);
    return rows.map((row) => ({ ...row, productId: toCoreId(row.productId) }));
  }

  stockVariants(ctx: RequestContext, ids: readonly CoreId[]): Promise<readonly StockVariantRow[]> {
    return this.run<StockVariantRow>(ctx, STOCK_VARIANTS_SQL, [this.language(ctx), [...ids]]);
  }

  keptVariants(ctx: RequestContext, ids: readonly CoreId[]): Promise<readonly StockVariantRow[]> {
    return this.run<StockVariantRow>(ctx, KEPT_VARIANTS_SQL, [this.language(ctx), [...ids]]);
  }

  names(
    ctx: RequestContext,
    channelIds: readonly number[],
    ids: readonly CoreId[],
  ): Promise<readonly ProductNameRow[]> {
    const repository = this.connection.getRepository(ctx, Product);
    return repository.query<ProductNameRow[]>(NAMES_SQL, [[...channelIds], this.language(ctx), [...ids]]);
  }

  inStores(
    ctx: RequestContext,
    { channelIds, after, limit, search }: StoreProductsQuery,
  ): Promise<readonly StoreProductRow[]> {
    const position = [after?.productId ?? null, after?.channelId ?? null];
    const parameters = [[...channelIds], this.language(ctx), ...position, patternOf(search), limit];
    return this.connection.getRepository(ctx, Product).query<StoreProductRow[]>(STORE_PRODUCTS_SQL, parameters);
  }

  /** Every distinct option name and value of the context's channel. */
  options(ctx: RequestContext): Promise<readonly CatalogVariantOption[]> {
    return this.run<CatalogVariantOption>(ctx, OPTIONS_SQL, [this.language(ctx)]);
  }

  private language(ctx: RequestContext): string {
    return ctx.channel.defaultLanguageCode;
  }

  private run<T>(ctx: RequestContext, sql: string, parameters: readonly unknown[]): Promise<T[]> {
    const repository = this.connection.getRepository(ctx, Product);
    return repository.query<T[]>(sql, [ctx.channelId, ...parameters]);
  }
}

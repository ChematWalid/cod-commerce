import { z } from 'zod';
import { pageFields } from './fields';
import { isReportRange, type PerDelivered, rangeFields } from './profit-report';
import type { Rate } from './rates';

/** How products and wilayas are listed: what was collected or earned, the most first, or the lowest delivery rate first. */
export const PROFIT_SORTS = ['collected', 'profit', 'lowest-rate'] as const;
export type ProfitSort = (typeof PROFIT_SORTS)[number];

const sortFields = { sort: z.enum(PROFIT_SORTS).default('collected') };

export const productProfitsQuerySchema = z
  .strictObject({
    ...rangeFields,
    ...pageFields,
    ...sortFields,
    view: z.enum(['all', 'losing']).default('all'),
    spread: z
      .enum(['true', 'false'])
      .default('false')
      .transform((text) => text === 'true'),
  })
  .refine(isReportRange);

export const wilayaProfitsQuerySchema = z.strictObject({ ...rangeFields, ...sortFields }).refine(isReportRange);

export type ProductProfitsQuery = z.output<typeof productProfitsQuerySchema>;
export type WilayaProfitsQuery = z.output<typeof wilayaProfitsQuerySchema>;

/** Where a page of rows ranked by `sort` ended: the rank of its last row, null for one without, and what that row is about. */
export const rankPositionSchemaOf = (sort: ProfitSort) =>
  z
    .tuple([z.literal(sort), z.number().nullable(), z.string().nullable()])
    .transform(([, rank, key]) => ({ rank, key }));

interface Sold {
  readonly delivered: number;
  readonly deliveryRate: Rate | null;
  /** What buyers paid for the goods, with the credit that moved to or from them. */
  readonly collected: number;
}

/** What one product earned; `profit`, `perDelivered` and `incomplete` only for who may see buy prices. */
export interface ProductProfitView extends Sold {
  /** Null, like `name`, for what was sold before an order kept its product. */
  readonly productId: string | null;
  readonly name: string | null;
  readonly profit?: number;
  readonly perDelivered?: PerDelivered;
  readonly incomplete?: boolean;
}

/** What no product of a range carries; it collected what the credit of exchanges paid for delivery. `profit` and `incomplete` only for who may see buy prices. */
export interface TiedToNoProductView {
  readonly collected: number;
  readonly profit?: number;
  readonly incomplete?: boolean;
}

/** Products of a range; all of them and `tiedToNoProduct` add up to what the report collected and to its net profit. */
export interface ProductProfitsView {
  readonly rows: readonly ProductProfitView[];
  readonly nextCursor: string | null;
  readonly tiedToNoProduct: TiedToNoProductView;
}

/** What one product earned in one wilaya, before ads. */
export interface WilayaProfitView extends Sold {
  readonly wilayaCode: string;
  readonly profitBeforeAds?: number;
  readonly perDelivered?: PerDelivered;
  readonly incomplete?: boolean;
}

/** What no order of a product earned or cost, before ads for its wilayas. */
export interface WithoutOrderView {
  readonly profit: number;
  readonly incomplete: boolean;
}

/** The wilayas of a product; `withoutOrder`, what no order of it earned or cost, and their profit are all it made before ads. */
export interface WilayaProfitsView {
  readonly productName: string;
  readonly rows: readonly WilayaProfitView[];
  readonly withoutOrder?: WithoutOrderView;
}

/** What one product earned with one ad; `adId` is null for the orders no ad brought, `adCost` for an ad without recorded spend. */
export interface AdProfitView extends Sold {
  readonly adId: string | null;
  readonly campaign: string | null;
  readonly orders: number;
  readonly adCost?: number | null;
  readonly costPerOrder?: number | null;
  readonly profitAfterAds?: number;
  readonly incomplete?: boolean;
}

/** The ads of a product; `breakEven` is the most an order may cost in ads, null while none was placed. */
export interface AdProfitsView {
  readonly productName: string;
  readonly rows: readonly AdProfitView[];
  /** How many ads are not in `rows`, which hold those with the most orders. */
  readonly unlisted: number;
  readonly breakEven?: number | null;
  readonly withoutOrder?: WithoutOrderView;
}

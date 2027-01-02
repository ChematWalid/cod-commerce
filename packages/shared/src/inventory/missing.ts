import { z } from 'zod';
import { idSchema } from '../ids/id-schema';
import { stockNoteSchema } from './api';
import { STOCK_QUANTITY_MAX } from './limits';
import { stockHistoryCursorSchema } from './stock-history';
import {
  asksOneWay,
  type RowStoreView,
  type StockPageInfo,
  stockPageSizeSchema,
  stockStoresSchema,
  type StockTotalView,
} from './stock-list';

export const MISSING_KINDS = ['missing', 'written-off'] as const;
export type MissingKind = (typeof MISSING_KINDS)[number];

export const SETTLEMENT_OUTCOMES = ['restock', 'damaged', 'written-off'] as const;
export type SettlementOutcome = (typeof SETTLEMENT_OUTCOMES)[number];

/** Asks for the missing units no parcel brought. */
export const NO_CARRIER_ACCOUNT = 'none';

export const missingUnitsQuerySchema = z
  .strictObject({
    kind: z.enum(MISSING_KINDS).default('missing'),
    storeIds: stockStoresSchema,
    carrierAccountId: z.union([z.literal(NO_CARRIER_ACCOUNT), idSchema]).optional(),
    after: stockHistoryCursorSchema.optional(),
    before: stockHistoryCursorSchema.optional(),
    limit: stockPageSizeSchema,
  })
  .refine(asksOneWay);

const settledUnitsSchema = z.int().min(1).max(STOCK_QUANTITY_MAX);

/** `seen` is the open count of `from` the member saw; `locationId` is where found units are put, else where the parcel left from; the open store when none is named. */
export const settleMissingBodySchema = z
  .strictObject({
    from: z.enum(MISSING_KINDS),
    outcome: z.enum(SETTLEMENT_OUTCOMES),
    quantity: settledUnitsSchema,
    seen: settledUnitsSchema,
    note: stockNoteSchema.optional(),
    locationId: idSchema.optional(),
    storeId: idSchema.optional(),
  })
  .refine(({ from, outcome }) => from !== outcome)
  .refine(({ quantity, seen }) => quantity <= seen)
  .refine(({ outcome, locationId }) => outcome === 'restock' || locationId === undefined);
export type SettleMissingBody = z.output<typeof settleMissingBodySchema>;

export interface MissingCarrierAccount {
  readonly id: string;
  readonly name: string;
}

export interface MissingUnitsOrder {
  readonly id: string;
  readonly orderNumber: string | null;
  readonly returnId: string;
  readonly parcelId: string | null;
  readonly trackingNumber: string | null;
}

/** `order` is null for one the member may not see, `carrierAccount` when no parcel brought the return. `value` is whole DZD as text, null without a price; it needs `inventory.buy-prices`. */
export interface MissingUnitsView extends RowStoreView {
  readonly id: string;
  readonly productId: string;
  readonly variantId: string;
  readonly title: string;
  readonly name: string;
  readonly sku: string;
  readonly units: number;
  readonly since: string;
  readonly carrierAccount: MissingCarrierAccount | null;
  readonly order: MissingUnitsOrder | null;
  readonly value?: string | null;
  readonly maySettle: boolean;
}

export interface MissingTotalView extends StockTotalView {
  readonly carrierAccount: MissingCarrierAccount | null;
}

/** `totals` are of every carrier account in the stores asked for, whichever one the rows are of; `storeCount` is how many stores the member may ask for, archived ones too. */
export interface MissingUnitsPage {
  readonly storeCount: number;
  readonly totals: readonly MissingTotalView[];
  readonly items: readonly MissingUnitsView[];
  readonly pageInfo: StockPageInfo;
}

/** What is still open after a settlement. */
export interface OpenMissingView {
  readonly id: string;
  readonly missing: number;
  readonly writtenOff: number;
}

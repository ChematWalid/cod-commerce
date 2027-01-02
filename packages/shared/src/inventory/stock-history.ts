import { z } from 'zod';
import type { StockMovementRecordedPayload } from '../events/stock-movement-recorded';
import { coreIdSchema, idSchema } from '../ids/id-schema';
import { commaListOf } from '../text/comma-list';
import { STOCK_REASONS, type StockReason } from './reasons';
import { asksOneWay, type StockPageInfo, stockPageSizeSchema, stockStoresSchema } from './stock-list';

const CURSOR_SEPARATOR = '_';

export const stockHistoryCursorSchema = z
  .string()
  .transform((text): unknown => text.split(CURSOR_SEPARATOR))
  .pipe(z.tuple([z.iso.datetime({ precision: 3 }), idSchema]))
  .transform(([recordedAt, id]) => ({ recordedAt: new Date(recordedAt), id }));

export const stockHistoryCursorOf = ({ recordedAt, id }: { readonly recordedAt: Date; readonly id: string }): string =>
  `${recordedAt.toISOString()}${CURSOR_SEPARATOR}${id}`;

/** `from` and `to` are whole days in the business's time zone. */
export const stockHistoryQuerySchema = z
  .strictObject({
    storeIds: stockStoresSchema,
    productId: coreIdSchema.optional(),
    variantId: coreIdSchema.optional(),
    locationId: idSchema.optional(),
    reasons: commaListOf(z.enum(STOCK_REASONS), STOCK_REASONS.length).optional(),
    direction: z.enum(['in', 'out']).optional(),
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
    after: stockHistoryCursorSchema.optional(),
    before: stockHistoryCursorSchema.optional(),
    limit: stockPageSizeSchema,
  })
  .refine(asksOneWay)
  .refine(({ from, to }) => from === undefined || to === undefined || from <= to);

/** `counted-none`: counting began at 0. `counted`: any later count or start that booked no unit. `counted-since`: a correction left a later count as it was. `shelf-unchanged`: a corrected stock entry moved no unit. */
export type StockEntryKind = 'units' | 'price' | 'counted-none' | 'counted' | 'counted-since' | 'shelf-unchanged';

export interface StockEntryOrder {
  readonly id: string;
  readonly orderNumber: string | null;
  readonly parcelId: string | null;
  readonly returnId: string | null;
}

export interface StockEntryLocation {
  readonly name: string;
  readonly transfer: { readonly from: string; readonly to: string } | null;
  readonly closed: string | null;
}

/** Units in doubt that a count was told of; `order` is null for one the member may not see. */
export interface StockEntryShipment {
  readonly order: { readonly id: string; readonly orderNumber: string | null } | null;
  readonly units: number;
  readonly isCounted: boolean;
}

/** An entry is of a variant or, with `inventory.packaging.view`, of a packaging. `location` needs `inventory.locations.view` and a store with two locations. `quantity` is null unless `kind` is `units`, `order` for one the member may not see; prices and `isAlreadyPaid` need `inventory.buy-prices`. `arrivedUnits` is what stands of a stock entry that can be corrected, `correctedUnits` what a correction changed in it, `otherOption` the option units moved to or came from. */
export interface StockEntryView {
  readonly id: string;
  readonly recordedAt: string;
  readonly storeId: string;
  readonly productId: string | null;
  readonly variantId: string | null;
  readonly packagingId: string | null;
  readonly itemName: string;
  readonly itemSku: string | null;
  readonly kind: StockEntryKind;
  readonly reason: StockReason;
  readonly bucket: StockMovementRecordedPayload['bucket'];
  readonly direction: StockMovementRecordedPayload['direction'];
  readonly quantity: number | null;
  readonly note: string | null;
  readonly member: { readonly id: string; readonly name: string | null } | null;
  readonly order: StockEntryOrder | null;
  readonly location?: StockEntryLocation;
  readonly countedShipments?: readonly StockEntryShipment[];
  readonly price?: number | null;
  readonly previousPrice?: number | null;
  readonly isAlreadyPaid?: boolean;
  readonly arrivedUnits?: number;
  readonly correctedUnits?: number;
  readonly otherOption?: string;
}

export interface StockHistoryPage {
  readonly items: readonly StockEntryView[];
  readonly pageInfo: StockPageInfo;
}

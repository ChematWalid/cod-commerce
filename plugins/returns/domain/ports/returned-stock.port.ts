import type { ReturnLine, TenantScope } from '@cod/shared';

export interface StockedReturn {
  readonly returnId: string;
  readonly codOrderId: string;
  readonly storeId: string;
  readonly at: Date;
}

export interface ArrivedGoods extends StockedReturn {
  readonly parcelId: string | null;
  readonly lines: readonly ReturnLine[];
  /** Where staff put the good units; null: where the parcel left from. */
  readonly locationId: string | null;
}

export interface UndoneGoods extends StockedReturn {
  /** Null when it was undone because what the buyer kept was corrected. */
  readonly endId: string | null;
}

export interface AwaitedGoods {
  readonly returnId: string;
  readonly storeId: string;
  readonly lines: readonly Pick<ReturnLine, 'variantId' | 'missingQty'>[];
}

export type ReturnPlaceRefusal = 'unknownLocation' | 'locationClosed';

/** What moves the stock of returns, in the transaction that processes or reverses them; the order rows are held. */
export interface ReturnedStock {
  processed(tx: TenantScope, goods: ArrivedGoods): Promise<void>;
  reversed(tx: TenantScope, goods: readonly UndoneGoods[]): Promise<void>;
  /** Why goods cannot be put at a location staff named, or null. */
  refusalOf(scope: TenantScope, storeId: string, locationId: string): Promise<ReturnPlaceRefusal | null>;
  /** How many units missing from a return turned up since, by variant; a variant left out has none. */
  foundOf(scope: TenantScope, goods: AwaitedGoods): Promise<ReadonlyMap<string, number>>;
}

export type StockMove = Exclude<keyof ReturnedStock, 'refusalOf' | 'foundOf'>;

export interface ReturnedStockSignals {
  stockFailed(tx: TenantScope, move: StockMove, goods: readonly StockedReturn[], error: unknown): void;
}

/** Where inventory says how the stock follows a return. */
export interface ReturnedStockRegistrar {
  register(stock: ReturnedStock): void;
}
export const RETURNED_STOCK_REGISTRAR: unique symbol = Symbol('ReturnedStockRegistrar');

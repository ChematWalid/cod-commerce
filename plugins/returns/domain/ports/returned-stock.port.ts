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
}

export interface UndoneGoods extends StockedReturn {
  /** Null when it was undone because what the buyer kept was corrected. */
  readonly endId: string | null;
}

/** What moves the stock of returns, in the transaction that processes or reverses them; the order rows are held. */
export interface ReturnedStock {
  processed(tx: TenantScope, goods: ArrivedGoods): Promise<void>;
  reversed(tx: TenantScope, goods: readonly UndoneGoods[]): Promise<void>;
}

export type StockMove = keyof ReturnedStock;

export interface ReturnedStockSignals {
  stockFailed(tx: TenantScope, move: StockMove, goods: readonly StockedReturn[], error: unknown): void;
}

/** Where inventory says how the stock follows a return. */
export interface ReturnedStockRegistrar {
  register(stock: ReturnedStock): void;
}
export const RETURNED_STOCK_REGISTRAR: unique symbol = Symbol('ReturnedStockRegistrar');

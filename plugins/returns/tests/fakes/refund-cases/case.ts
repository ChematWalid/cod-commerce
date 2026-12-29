import type { ReturnKind, ReturnState } from '@cod/shared';

export type Goods = Readonly<Record<string, number>>;
export type OrderEnd = 'delivered' | 'away' | 'lost' | 'returned' | 'cancelled';

export interface SoldUnit {
  readonly quantity: number;
  readonly total: number;
  readonly pack?: string;
}

export interface CaseOrder {
  readonly units: Readonly<Record<string, SoldUnit>>;
  readonly delivery: number;
  readonly discount?: number;
  readonly end: OrderEnd;
  readonly acceptedTotal?: number;
  readonly accepted?: Goods;
  readonly exchangeOf?: string;
  readonly credit?: number;
  readonly placedOn: number;
}

export interface CaseReturn {
  readonly of: string;
  readonly kind: ReturnKind;
  readonly state: ReturnState;
  readonly units: Goods;
  readonly refused?: Goods;
  readonly damaged?: Goods;
  readonly missing?: Goods;
  readonly found?: Goods;
  readonly exchange?: string;
  readonly processedOn?: number;
}

export interface RefundStep {
  readonly orders: Readonly<Record<string, CaseOrder>>;
  readonly returns: Readonly<Record<string, CaseReturn>>;
  /** By the return or the exchange that opened the refund; what is not named is owed nothing. */
  readonly owed: Readonly<Record<string, number>>;
}

export type RefundCase = readonly [name: string, steps: readonly RefundStep[]];

export const caseDay = (day: number): Date => new Date(Date.UTC(2026, 10, day, 10));

export const one = (total: number): SoldUnit => ({ quantity: 1, total });
export const sold = (units: CaseOrder['units'], change: Partial<CaseOrder> = {}): CaseOrder => ({
  ...{ units, delivery: 500, end: 'delivered', placedOn: 1 },
  ...change,
});
export const exchangeOf = (
  exchanged: string,
  credit: number,
  total: number,
  change: Partial<CaseOrder> = {},
): CaseOrder => sold({ N: one(total - 500) }, { exchangeOf: exchanged, credit, placedOn: 5, ...change });
export const back = (units: Goods, processedOn: number, change: Partial<CaseReturn> = {}): CaseReturn => ({
  ...{ of: 'order', kind: 'after-delivery', state: 'processed', units, processedOn },
  ...change,
});
export const swapped = (state: ReturnState, units: Goods, change: Partial<CaseReturn> = {}): CaseReturn => ({
  ...{ of: 'order', kind: 'exchange', state, units, exchange: 'exchange' },
  ...(state === 'processed' ? { processedOn: 12 } : {}),
  ...change,
});

export const AB = sold({ A: one(2_000), B: one(1_000) });
export const FIVE_THOUSAND = sold({ A: one(2_000), B: one(2_500) });
export const FULL = exchangeOf('order', 3_000, 2_500);
export const BOTH = { A: 1, B: 1 };
export const LOST = { end: 'lost' } as const;
export const TAKES_A = exchangeOf('order', 2_000, 1_500);

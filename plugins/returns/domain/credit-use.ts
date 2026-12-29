import { type CashFacts, exchangeOutcomeOf, type ReturnState } from '@cod/shared';
import type { ReturnRecord } from './ports/returns-store.port';
import { areLeft, type ChosenUnits, type OrderedUnit, unitsLeftOf } from './units';

export type CreditUse = 'standing' | 'spent-elsewhere' | 'none';

interface Holding {
  readonly state: ReturnState;
  readonly items: readonly ChosenUnits[];
}

interface ExchangedGoods {
  readonly record: ReturnRecord;
  readonly exchange: CashFacts;
}

interface PaidOrder {
  readonly items: readonly OrderedUnit[];
  readonly isCreditPaid: boolean;
}

function creditUseOf({ record, exchange }: ExchangedGoods, { items, isCreditPaid }: PaidOrder, holding: Holding[]) {
  const outcome = exchangeOutcomeOf(exchange);
  if (outcome === 'void') return 'none';
  const isHeld = record.state !== 'void' || areLeft(record.items, unitsLeftOf(items, holding));
  if (isCreditPaid && isHeld) return 'standing';
  return outcome === 'delivered' ? 'spent-elsewhere' : 'none';
}

export function creditUsesOf<T extends ExchangedGoods>(
  order: PaidOrder,
  returns: readonly Holding[],
  oldestFirst: readonly T[],
): readonly (T & { readonly use: CreditUse })[] {
  const holding = [...returns];
  return oldestFirst.map((exchanged) => {
    const use = creditUseOf(exchanged, order, holding);
    const { state, items } = exchanged.record;
    if (use === 'standing' && state === 'void') holding.push({ state: 'open', items });
    return { ...exchanged, use };
  });
}

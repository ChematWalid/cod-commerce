import type { ExchangeAmounts, SettlementState } from '@cod/shared';

/** The server's money of an exchange: a quote's amounts are `pending`. */
export interface ExchangeMoneyView extends ExchangeAmounts {
  readonly state: SettlementState;
}

/** The lines the money of an exchange is told in: amounts worded by state, or one sentence when it did not happen. */
export interface ExchangeMoneyLines {
  readonly rows: readonly { readonly labelId: string; readonly amount: number }[];
  readonly noteId: string | null;
}

/** What the cash of an exchange is called, on the order page and in the list; a void one has no cash. */
export const COLLECT_LABEL_IDS = {
  pending: 'order-ops.exchange-collect',
  due: 'order-ops.exchange-collected',
} as const;

const OWED_LABEL_IDS = {
  pending: 'order-ops.exchange-owed-pending',
  due: 'order-ops.exchange-owed-due',
} as const;

/** Words the server's amounts; it works nothing out. "To give back" shows only when something is owed. */
export function exchangeMoneyLinesOf({ state, credit, collect, owed }: ExchangeMoneyView): ExchangeMoneyLines {
  if (state === 'void') return { rows: [], noteId: 'order-ops.exchange-void' };
  const rows = [
    { labelId: 'order-ops.exchange-credit', amount: credit },
    { labelId: COLLECT_LABEL_IDS[state], amount: collect },
  ];
  if (owed > 0) rows.push({ labelId: OWED_LABEL_IDS[state], amount: owed });
  return { rows, noteId: null };
}
